// Ember vault core: every read and write of the Obsidian vault goes through here.
// Shared by the Electron app and the MCP server (stdio and HTTP), so both behave the same.
import { promises as fs, existsSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { NoteHistory } from "./history.js";
import { searchAttachmentText } from "./textIndex.js";
import { cardStarter, BoardPreset } from "./templates.js";

export interface NoteMeta {
  path: string; // vault-relative, forward slashes, e.g. "Projects/Idea.md"
  title: string; // file name without .md
  folder: string; // "" for vault root
  mtime: number;
  size: number;
}

export interface TrashItem {
  name: string; // file name inside .trash
  title: string;
  from: string; // original vault path
  deletedAt: number;
  preview: string;
}

export interface Note extends NoteMeta {
  content: string; // full file text, frontmatter included
  frontmatter: Record<string, unknown>;
  body: string; // text without frontmatter
}

export interface SearchHit {
  path: string;
  title: string;
  snippet: string;
  score: number;
  /** set when the text was found inside an image or PDF rather than a note */
  kind?: "image" | "pdf";
  /** for image/PDF hits: a note that shows the file, if any */
  notePath?: string;
}

export interface AttachmentMeta {
  path: string;
  name: string;
  kind: "image" | "video" | "audio" | "pdf" | "file";
  size: number;
  mtime: number;
  tags: string[];
  description: string;
}

export interface MediaInfo {
  tags: string[];
  description: string;
  updated: number;
}

export interface BoardCard {
  path: string;
  title: string;
  order: number;
  preview: string;
  tags: string[];
  /** first image in the note, shown as a Trello-style cover */
  cover?: string;
  /** checklist progress, when the note has tasks */
  tasks?: { done: number; total: number };
  due?: string;
  priority?: string;
  type?: string;
  place?: string;
}

// ---------- whiteboards (JSON Canvas, the format Obsidian Canvas uses) ----------
export type CanvasSide = "top" | "right" | "bottom" | "left";
export interface CanvasNode {
  id: string;
  type: "text" | "file" | "link" | "group";
  x: number;
  y: number;
  width: number;
  height: number;
  /** "1".."6" (Obsidian presets) or a hex color */
  color?: string;
  text?: string;
  file?: string;
  url?: string;
  label?: string;
}
export interface CanvasEdge {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: CanvasSide;
  toSide?: CanvasSide;
  fromEnd?: "none" | "arrow";
  toEnd?: "none" | "arrow";
  color?: string;
  label?: string;
}
export interface Canvas {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}
export interface Whiteboard {
  board: string;
  path: string;
  canvas: Canvas;
  /** card notes on the board, keyed by path, with their column */
  cards: Record<string, BoardCard & { status: string }>;
}
export const CARD_W = 260;
export const CARD_H = 140;
const COL_GAP = 60;
const randomId = () => Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10);

export interface Board {
  name: string;
  path: string;
  columns: string[];
  cards: Record<string, BoardCard[]>;
}

export interface VaultState {
  pinned: string[];
  recent: string[];
}

export const ATTACHMENTS_DIR = "attachments";
export const BOARDS_DIR = "Boards";
export const EMBER_DIR = ".ember";
const TRASH_DIR = ".trash";

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".avif"]);
const VIDEO_EXT = new Set([".mp4", ".webm", ".mov", ".mkv", ".ogv"]);
const AUDIO_EXT = new Set([".mp3", ".wav", ".ogg", ".m4a", ".flac", ".webm"]);

export function attachmentKind(p: string): AttachmentMeta["kind"] {
  const ext = path.extname(p).toLowerCase();
  if (IMAGE_EXT.has(ext)) return "image";
  if (ext === ".pdf") return "pdf";
  if (VIDEO_EXT.has(ext)) return "video";
  if (AUDIO_EXT.has(ext)) return "audio";
  return "file";
}

export function mimeFor(p: string): string {
  const ext = path.extname(p).toLowerCase();
  const map: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".bmp": "image/bmp",
    ".avif": "image/avif",
    ".pdf": "application/pdf",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".mkv": "video/x-matroska",
    ".ogv": "video/ogg",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".m4a": "audio/mp4",
    ".flac": "audio/flac",
    ".md": "text/markdown",
    ".json": "application/json",
    ".txt": "text/plain",
  };
  return map[ext] ?? "application/octet-stream";
}

/** Turn any user/agent supplied name into a safe file-name fragment. */
export function sanitizeName(name: string): string {
  return (
    name
      .replace(/[\\/:*?"<>|#^[\]]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || "Untitled"
  );
}

function slugForAttachment(name: string): string {
  const ext = path.extname(name).toLowerCase();
  const base = path
    .basename(name, path.extname(name))
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return (base || "file") + ext;
}

const toPosix = (p: string) => p.split(path.sep).join("/");

export class Vault {
  readonly root: string;
  private mediaCache: Record<string, MediaInfo> | null = null;
  readonly history: NoteHistory;

  constructor(root: string) {
    this.root = path.resolve(root);
    this.history = new NoteHistory(this);
  }

  // ---------- paths ----------

  /** Resolve a vault-relative path, refusing anything that escapes the vault. */
  abs(rel: string): string {
    const clean = rel.replace(/\\/g, "/").replace(/^\/+/, "");
    const full = path.resolve(this.root, clean);
    if (full !== this.root && !full.startsWith(this.root + path.sep)) {
      throw new Error(`Path escapes the vault: ${rel}`);
    }
    return full;
  }

  rel(abs: string): string {
    return toPosix(path.relative(this.root, abs));
  }

  /** Accepts "Note", "Note.md", "Folder/Note" or a full path; returns a vault path ending in .md. */
  normalizeNotePath(p: string): string {
    let clean = p.replace(/\\/g, "/").replace(/^\/+/, "").trim();
    if (!clean.toLowerCase().endsWith(".md")) clean += ".md";
    return clean;
  }

  async init(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
    await fs.mkdir(this.abs(EMBER_DIR), { recursive: true });
    await fs.mkdir(this.abs(ATTACHMENTS_DIR), { recursive: true });
  }

  // ---------- listing ----------

  private async walk(dir: string, out: string[]): Promise<void> {
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await this.walk(full, out);
      else out.push(full);
    }
  }

  private async allFiles(): Promise<string[]> {
    const out: string[] = [];
    await this.walk(this.root, out);
    return out;
  }

  async listNotes(folder?: string): Promise<NoteMeta[]> {
    const files = (await this.allFiles()).filter((f) => f.toLowerCase().endsWith(".md"));
    const metas: NoteMeta[] = [];
    for (const f of files) {
      const rel = this.rel(f);
      if (folder && !(rel.startsWith(folder.replace(/\/$/, "") + "/"))) continue;
      try {
        const st = await fs.stat(f);
        metas.push({
          path: rel,
          title: path.basename(f, ".md"),
          folder: toPosix(path.dirname(rel)) === "." ? "" : toPosix(path.dirname(rel)),
          mtime: st.mtimeMs,
          size: st.size,
        });
      } catch {
        /* removed while listing */
      }
    }
    return metas.sort((a, b) => b.mtime - a.mtime);
  }

  async listFolders(): Promise<string[]> {
    const out: string[] = [];
    const visit = async (dir: string) => {
      let entries: import("node:fs").Dirent[];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (!e.isDirectory() || e.name.startsWith(".") || e.name === "node_modules") continue;
        const full = path.join(dir, e.name);
        out.push(this.rel(full));
        await visit(full);
      }
    };
    await visit(this.root);
    return out.sort((a, b) => a.localeCompare(b));
  }

  // ---------- notes ----------

  async exists(rel: string): Promise<boolean> {
    return existsSync(this.abs(rel));
  }

  async readNote(rel: string): Promise<Note> {
    const p = this.normalizeNotePath(rel);
    let full = this.abs(p);
    if (!existsSync(full)) {
      // Allow lookup by bare title, like an Obsidian [[link]].
      const resolved = await this.resolveLink(rel);
      if (!resolved) throw new Error(`Note not found: ${rel}`);
      full = this.abs(resolved);
    }
    const content = await fs.readFile(full, "utf8");
    const st = await fs.stat(full);
    const parsed = safeMatter(content);
    const relPath = this.rel(full);
    return {
      path: relPath,
      title: path.basename(full, ".md"),
      folder: toPosix(path.dirname(relPath)) === "." ? "" : toPosix(path.dirname(relPath)),
      mtime: st.mtimeMs,
      size: st.size,
      content,
      frontmatter: parsed.data,
      body: parsed.content,
    };
  }

  /** Writes a note. The previous text is kept in version history (at most one snapshot every few
   *  minutes while typing; `snapshot: "always"` for agent edits and restores). */
  async writeNote(rel: string, content: string, opts: { snapshot?: "auto" | "always" | "never" } = {}): Promise<NoteMeta> {
    const p = this.normalizeNotePath(rel);
    const full = this.abs(p);
    await fs.mkdir(path.dirname(full), { recursive: true });
    if (opts.snapshot !== "never" && existsSync(full)) {
      const prev = await fs.readFile(full, "utf8").catch(() => null);
      if (prev !== null && prev !== content && prev.trim()) await this.history.snapshot(p, prev, opts.snapshot === "always").catch(() => {});
    }
    const tmp = full + ".ember-tmp";
    await fs.writeFile(tmp, content, "utf8");
    await fs.rename(tmp, full);
    const st = await fs.stat(full);
    return {
      path: p,
      title: path.basename(full, ".md"),
      folder: toPosix(path.dirname(p)) === "." ? "" : toPosix(path.dirname(p)),
      mtime: st.mtimeMs,
      size: st.size,
    };
  }

  /** Creates a note with a unique name. `title` may include folders ("Projects/Idea"). */
  async createNote(title: string, content = "", folder = ""): Promise<NoteMeta> {
    const parts = title.replace(/\\/g, "/").split("/");
    const name = sanitizeName(parts.pop()!.replace(/\.md$/i, ""));
    const dir = [folder, ...parts].filter(Boolean).join("/");
    let candidate = (dir ? dir + "/" : "") + name + ".md";
    let n = 2;
    while (existsSync(this.abs(candidate))) {
      candidate = (dir ? dir + "/" : "") + `${name} ${n++}.md`;
    }
    return this.writeNote(candidate, content);
  }

  async appendToNote(rel: string, text: string, opts: { snapshot?: "auto" | "always" } = {}): Promise<NoteMeta> {
    const note = await this.readNote(rel);
    const sep = note.content.endsWith("\n") || note.content === "" ? "" : "\n";
    return this.writeNote(note.path, note.content + sep + text + (text.endsWith("\n") ? "" : "\n"), opts);
  }

  /** Exact find/replace inside one note. Fails unless `find` occurs exactly once (or all=true). */
  async editNote(rel: string, find: string, replace: string, all = false, opts: { snapshot?: "auto" | "always" } = {}): Promise<NoteMeta> {
    const note = await this.readNote(rel);
    const count = note.content.split(find).length - 1;
    if (count === 0) throw new Error("Text to replace was not found in the note.");
    if (count > 1 && !all) throw new Error(`Text occurs ${count} times; pass all=true or include more context.`);
    const next = all ? note.content.split(find).join(replace) : note.content.replace(find, () => replace);
    return this.writeNote(note.path, next, opts);
  }

  /** Moves to the vault's .trash folder, the same place Obsidian's "local trash" uses. */
  async deleteNote(rel: string): Promise<void> {
    const note = await this.readNote(rel);
    const trash = this.abs(TRASH_DIR);
    await fs.mkdir(trash, { recursive: true });
    let dest = path.join(trash, path.basename(note.path));
    let n = 2;
    while (existsSync(dest)) dest = path.join(trash, `${note.title} ${n++}.md`);
    await fs.rename(this.abs(note.path), dest);
    const log = await this.readTrashLog();
    log[path.basename(dest)] = { from: note.path, at: Date.now() };
    await this.writeTrashLog(log);
    await this.updateState((s) => ({
      pinned: s.pinned.filter((p) => p !== note.path),
      recent: s.recent.filter((p) => p !== note.path),
    }));
  }

  // ---------- trash ----------

  private trashLogPath() {
    return this.abs(`${EMBER_DIR}/trash.json`);
  }
  private async readTrashLog(): Promise<Record<string, { from: string; at: number }>> {
    try {
      return JSON.parse(await fs.readFile(this.trashLogPath(), "utf8"));
    } catch {
      return {};
    }
  }
  private async writeTrashLog(log: Record<string, { from: string; at: number }>) {
    await fs.mkdir(path.dirname(this.trashLogPath()), { recursive: true });
    await fs.writeFile(this.trashLogPath(), JSON.stringify(log, null, 2), "utf8");
  }

  /** Notes in .trash, newest first, with where they came from when Ember moved them there. */
  async listTrash(): Promise<TrashItem[]> {
    const dir = this.abs(TRASH_DIR);
    let names: string[] = [];
    try {
      names = (await fs.readdir(dir)).filter((n) => n.toLowerCase().endsWith(".md"));
    } catch {
      return [];
    }
    const log = await this.readTrashLog();
    const out: TrashItem[] = [];
    for (const name of names) {
      try {
        const st = await fs.stat(path.join(dir, name));
        const text = await fs.readFile(path.join(dir, name), "utf8");
        const body = safeMatter(text).content.replace(/<!--[\s\S]*?-->/g, "").replace(/\s+/g, " ").trim();
        out.push({ name, title: path.basename(name, ".md"), from: log[name]?.from ?? name, deletedAt: log[name]?.at ?? st.mtimeMs, preview: body.slice(0, 140) });
      } catch {
        /* gone */
      }
    }
    return out.sort((a, b) => b.deletedAt - a.deletedAt);
  }

  /** Puts a trashed note back where it was (or at the vault root), never overwriting. */
  async restoreFromTrash(name: string): Promise<NoteMeta> {
    const src = path.join(this.abs(TRASH_DIR), path.basename(name));
    if (!existsSync(src)) throw new Error(`Not in the trash: ${name}`);
    const log = await this.readTrashLog();
    let target = this.normalizeNotePath(log[path.basename(name)]?.from ?? path.basename(name));
    const base = target.slice(0, -3);
    for (let n = 2; existsSync(this.abs(target)); n++) target = `${base} ${n}.md`;
    await fs.mkdir(path.dirname(this.abs(target)), { recursive: true });
    await fs.rename(src, this.abs(target));
    delete log[path.basename(name)];
    await this.writeTrashLog(log);
    this.invalidate();
    const st = await fs.stat(this.abs(target));
    const folder = target.includes("/") ? target.slice(0, target.lastIndexOf("/")) : "";
    return { path: target, title: path.basename(target, ".md"), folder, mtime: st.mtimeMs, size: st.size };
  }

  /** Deletes trashed notes for good: one by name, or all of them. */
  async purgeTrash(name?: string): Promise<number> {
    const items = name ? [path.basename(name)] : (await this.listTrash()).map((t) => t.name);
    const log = await this.readTrashLog();
    for (const n of items) {
      await fs.rm(path.join(this.abs(TRASH_DIR), n), { force: true });
      delete log[n];
    }
    await this.writeTrashLog(log);
    return items.length;
  }

  /** Moves/renames a note and rewrites [[links]] to it when its title changes. */
  async moveNote(from: string, to: string): Promise<NoteMeta> {
    const src = await this.readNote(from);
    const dest = this.normalizeNotePath(to);
    if (dest === src.path) return src;
    if (existsSync(this.abs(dest)) && dest.toLowerCase() !== src.path.toLowerCase()) {
      throw new Error(`A note already exists at ${dest}`);
    }
    await fs.mkdir(path.dirname(this.abs(dest)), { recursive: true });
    await fs.rename(this.abs(src.path), this.abs(dest));
    const newTitle = path.basename(dest, ".md");
    if (newTitle !== src.title) {
      const re = new RegExp(`\\[\\[${escapeRe(src.title)}(\\|[^\\]]*)?\\]\\]`, "g");
      for (const meta of await this.listNotes()) {
        const text = await fs.readFile(this.abs(meta.path), "utf8");
        if (!re.test(text)) continue;
        re.lastIndex = 0;
        await this.writeNote(meta.path, text.replace(re, (_m, alias) => `[[${newTitle}${alias ?? ""}]]`));
      }
    }
    await this.rewriteCanvasRefs(src.path, dest);
    await this.history.move(src.path, dest).catch(() => {});
    await this.updateState((s) => ({
      pinned: s.pinned.map((p) => (p === src.path ? dest : p)),
      recent: s.recent.map((p) => (p === src.path ? dest : p)),
    }));
    return (await this.readNote(dest)) as NoteMeta;
  }

  async setFrontmatter(rel: string, patch: Record<string, unknown>): Promise<NoteMeta> {
    const note = await this.readNote(rel);
    const data = { ...note.frontmatter };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined) delete data[k];
      else data[k] = v;
    }
    const out = Object.keys(data).length ? matter.stringify(note.body, data) : note.body.replace(/^\n+/, "");
    return this.writeNote(note.path, out);
  }

  // ---------- links & search ----------

  /** Resolves an Obsidian-style link target ("Note", "Folder/Note", "Note#Heading") to a path. */
  async resolveLink(target: string): Promise<string | null> {
    const clean = target.split("#")[0].split("|")[0].trim();
    if (!clean) return null;
    const direct = this.normalizeNotePath(clean);
    if (existsSync(this.abs(direct))) return direct;
    const lower = clean.toLowerCase().replace(/\.md$/, "");
    const notes = await this.listNotes();
    const hit =
      notes.find((n) => n.title.toLowerCase() === lower) ??
      notes.find((n) => n.path.toLowerCase().replace(/\.md$/, "").endsWith("/" + lower));
    return hit?.path ?? null;
  }

  async backlinks(rel: string): Promise<{ path: string; title: string; context: string }[]> {
    const note = await this.readNote(rel);
    const re = new RegExp(`\\[\\[(${escapeRe(note.title)}|${escapeRe(note.path.replace(/\.md$/, ""))})([#|][^\\]]*)?\\]\\]`, "i");
    const out: { path: string; title: string; context: string }[] = [];
    for (const meta of await this.listNotes()) {
      if (meta.path === note.path) continue;
      const text = await fs.readFile(this.abs(meta.path), "utf8");
      const line = text.split("\n").find((l) => re.test(l));
      if (line) out.push({ path: meta.path, title: meta.title, context: line.trim().slice(0, 200) });
    }
    return out;
  }

  async search(query: string, limit = 20): Promise<SearchHit[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const terms = q.split(/\s+/).filter(Boolean);
    const hits: SearchHit[] = [];
    for (const meta of await this.listNotes()) {
      const text = await fs.readFile(this.abs(meta.path), "utf8");
      const lower = text.toLowerCase();
      const title = meta.title.toLowerCase();
      let score = 0;
      let allFound = true;
      for (const t of terms) {
        const inTitle = title.includes(t);
        const count = lower.split(t).length - 1;
        if (!inTitle && count === 0) {
          allFound = false;
          break;
        }
        score += (inTitle ? 10 : 0) + Math.min(count, 10);
      }
      if (!allFound) continue;
      if (title === q) score += 50;
      const idx = lower.indexOf(terms[0]);
      const start = Math.max(0, idx - 60);
      const snippet =
        idx >= 0
          ? (start > 0 ? "…" : "") + text.slice(start, idx + 140).replace(/\s+/g, " ").trim() + "…"
          : text.slice(0, 140).replace(/\s+/g, " ");
      hits.push({ path: meta.path, title: meta.title, snippet, score });
    }
    for (const h of await searchAttachmentText(this, terms)) hits.push(h);
    return hits.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  async listTags(): Promise<{ tag: string; count: number }[]> {
    return (await this.tagIndex()).map(({ tag, notes }) => ({ tag, count: notes.length }));
  }

  /** Every tag with the notes that use it (front-matter tags and inline #tags), most used first. */
  async tagIndex(): Promise<{ tag: string; notes: { path: string; title: string }[] }[]> {
    const byTag = new Map<string, { path: string; title: string }[]>();
    for (const meta of await this.listNotes()) {
      const text = await fs.readFile(this.abs(meta.path), "utf8");
      const parsed = safeMatter(text);
      const fmTags = parsed.data.tags;
      const tags = new Set<string>();
      if (Array.isArray(fmTags)) fmTags.forEach((t) => tags.add(String(t)));
      else if (typeof fmTags === "string") fmTags.split(/[,\s]+/).filter(Boolean).forEach((t) => tags.add(t));
      for (const m of parsed.content.matchAll(/(?:^|\s)#([\p{L}\p{N}_\-/]+)/gu)) tags.add(m[1]);
      tags.forEach((t) => {
        const list = byTag.get(t) ?? [];
        list.push({ path: meta.path, title: meta.title });
        byTag.set(t, list);
      });
    }
    return [...byTag.entries()].map(([tag, notes]) => ({ tag, notes })).sort((a, b) => b.notes.length - a.notes.length || a.tag.localeCompare(b.tag));
  }

  // ---------- attachments & media ----------

  /** Saves bytes into attachments/ with a unique, link-safe name. Returns the vault path. */
  async saveAttachment(fileName: string, data: Uint8Array): Promise<string> {
    const dir = this.abs(ATTACHMENTS_DIR);
    await fs.mkdir(dir, { recursive: true });
    const slug = slugForAttachment(fileName);
    const ext = path.extname(slug);
    const base = slug.slice(0, slug.length - ext.length);
    let name = slug;
    let n = 2;
    while (existsSync(path.join(dir, name))) name = `${base}-${n++}${ext}`;
    await fs.writeFile(path.join(dir, name), data);
    return `${ATTACHMENTS_DIR}/${name}`;
  }

  async overwriteAttachment(rel: string, data: Uint8Array): Promise<void> {
    const full = this.abs(rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
  }

  async readFileBytes(rel: string): Promise<Buffer> {
    return fs.readFile(this.abs(rel));
  }

  private mediaPath() {
    return this.abs(`${EMBER_DIR}/media.json`);
  }

  async getMediaIndex(): Promise<Record<string, MediaInfo>> {
    if (this.mediaCache) return this.mediaCache;
    try {
      this.mediaCache = JSON.parse(await fs.readFile(this.mediaPath(), "utf8"));
    } catch {
      this.mediaCache = {};
    }
    return this.mediaCache!;
  }

  private async saveMediaIndex(idx: Record<string, MediaInfo>) {
    this.mediaCache = idx;
    await fs.mkdir(path.dirname(this.mediaPath()), { recursive: true });
    await fs.writeFile(this.mediaPath(), JSON.stringify(idx, null, 2), "utf8");
  }

  /** Forget cached media data (another process may have changed it). */
  invalidate() {
    this.mediaCache = null;
  }

  async listAttachments(kind?: AttachmentMeta["kind"]): Promise<AttachmentMeta[]> {
    this.invalidate();
    const idx = await this.getMediaIndex();
    const files = (await this.allFiles()).filter((f) => !f.toLowerCase().endsWith(".md"));
    const out: AttachmentMeta[] = [];
    for (const f of files) {
      const rel = this.rel(f);
      const k = attachmentKind(rel);
      if (kind && k !== kind) continue;
      if (rel.endsWith(".ember-tmp")) continue;
      const st = await fs.stat(f);
      out.push({
        path: rel,
        name: path.basename(rel),
        kind: k,
        size: st.size,
        mtime: st.mtimeMs,
        tags: idx[rel]?.tags ?? [],
        description: idx[rel]?.description ?? "",
      });
    }
    return out.sort((a, b) => b.mtime - a.mtime);
  }

  async tagMedia(rel: string, tags: string[] | undefined, description?: string, mode: "replace" | "add" = "replace"): Promise<MediaInfo> {
    if (!existsSync(this.abs(rel))) throw new Error(`Attachment not found: ${rel}`);
    this.invalidate();
    const idx = { ...(await this.getMediaIndex()) };
    const cur = idx[rel] ?? { tags: [], description: "", updated: 0 };
    const clean = (tags ?? []).map((t) => t.trim().toLowerCase().replace(/^#/, "")).filter(Boolean);
    const nextTags = tags === undefined ? cur.tags : mode === "add" ? [...new Set([...cur.tags, ...clean])] : [...new Set(clean)];
    idx[rel] = { tags: nextTags, description: description ?? cur.description, updated: Date.now() };
    await this.saveMediaIndex(idx);
    return idx[rel];
  }

  async findMedia(query: string): Promise<AttachmentMeta[]> {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    const all = await this.listAttachments();
    if (!q) return all;
    return all.filter(
      (a) =>
        a.tags.some((t) => t.includes(q)) ||
        a.description.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q),
    );
  }

  /** Notes that embed or link to a given attachment. */
  async attachmentUsage(rel: string): Promise<string[]> {
    const name = path.basename(rel);
    const out: string[] = [];
    for (const meta of await this.listNotes()) {
      const text = await fs.readFile(this.abs(meta.path), "utf8");
      if (text.includes(name)) out.push(meta.path);
    }
    return out;
  }

  // ---------- pinned / recent ----------

  private statePath() {
    return this.abs(`${EMBER_DIR}/state.json`);
  }

  async getState(): Promise<VaultState> {
    try {
      const s = JSON.parse(await fs.readFile(this.statePath(), "utf8"));
      return { pinned: s.pinned ?? [], recent: s.recent ?? [] };
    } catch {
      return { pinned: [], recent: [] };
    }
  }

  async updateState(fn: (s: VaultState) => VaultState): Promise<VaultState> {
    const next = fn(await this.getState());
    await fs.mkdir(path.dirname(this.statePath()), { recursive: true });
    await fs.writeFile(this.statePath(), JSON.stringify(next, null, 2), "utf8");
    return next;
  }

  async setPinned(rel: string, pinned: boolean): Promise<VaultState> {
    const p = this.normalizeNotePath(rel);
    return this.updateState((s) => ({
      ...s,
      pinned: pinned ? [...s.pinned.filter((x) => x !== p), p] : s.pinned.filter((x) => x !== p),
    }));
  }

  async touchRecent(rel: string): Promise<VaultState> {
    const p = this.normalizeNotePath(rel);
    return this.updateState((s) => ({ ...s, recent: [p, ...s.recent.filter((x) => x !== p)].slice(0, 15) }));
  }

  // ---------- boards ----------
  // A board is a note in Boards/ with frontmatter `ember-board: true` and `columns: [...]`.
  // A card is any note with frontmatter `board: <board name>`, `status: <column>`, `order: <n>`.
  // The board note's body is regenerated as a plain list of [[links]] so Obsidian shows it readably.

  async listBoards(): Promise<{ name: string; path: string; columns: string[] }[]> {
    const out: { name: string; path: string; columns: string[] }[] = [];
    for (const meta of await this.listNotes(BOARDS_DIR)) {
      if (meta.folder !== BOARDS_DIR) continue;
      const note = await this.readNote(meta.path);
      if (note.frontmatter["ember-board"]) {
        out.push({ name: meta.title, path: meta.path, columns: asColumns(note.frontmatter.columns) });
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  async createBoard(name: string, columns: string[] = ["Ideas", "Doing", "Done"], cards?: string): Promise<Board> {
    const clean = sanitizeName(name);
    const p = `${BOARDS_DIR}/${clean}.md`;
    if (existsSync(this.abs(p))) throw new Error(`A board named "${clean}" already exists.`);
    await this.writeNote(p, matter.stringify("", { "ember-board": true, columns, ...(cards ? { "ember-cards": cards } : {}) }));
    await this.renderBoardNote(clean);
    return this.getBoard(clean);
  }

  private async boardNote(name: string) {
    const boards = await this.listBoards();
    const b = boards.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!b) throw new Error(`Board not found: ${name}`);
    return b;
  }

  async getBoard(name: string): Promise<Board> {
    const b = await this.boardNote(name);
    const cards: Record<string, BoardCard[]> = {};
    b.columns.forEach((c) => (cards[c] = []));
    for (const meta of await this.listNotes()) {
      if (meta.path === b.path) continue;
      const text = await fs.readFile(this.abs(meta.path), "utf8");
      if (!/^---[\s\S]*?\bboard:/m.test(text)) continue;
      const parsed = safeMatter(text);
      if (String(parsed.data.board ?? "").toLowerCase() !== b.name.toLowerCase()) continue;
      let status = String(parsed.data.status ?? b.columns[0] ?? "");
      if (!cards[status]) status = b.columns[0];
      if (!cards[status]) continue;
      const tags = Array.isArray(parsed.data.tags) ? parsed.data.tags.map(String) : [];
      const preview =
        parsed.content
          .split("\n")
          .map((l) => l.replace(/<!--.*?-->/g, "").replace(/[#>*_`[\]!-]/g, "").trim())
          .find((l) => l.length > 0) ?? "";
      const img = parsed.content.match(/!\[[^\]]*\]\(([^)\s#]+)[^)]*\)|!\[\[([^\]|#]+\.(?:png|jpe?g|gif|webp|svg|avif))/i);
      let cover = img ? decodeURI(img[1] ?? img[2]) : undefined;
      if (cover && !/^(https?:|data:)/.test(cover) && !cover.includes("/")) cover = `${ATTACHMENTS_DIR}/${cover}`;
      const done = (parsed.content.match(/^\s*[-*] \[[xX]\]/gm) ?? []).length;
      const open = (parsed.content.match(/^\s*[-*] \[ \]/gm) ?? []).length;
      cards[status].push({
        path: meta.path,
        title: meta.title,
        order: Number(parsed.data.order ?? 0),
        preview: preview.slice(0, 120),
        tags,
        ...(cover ? { cover } : {}),
        ...(done + open ? { tasks: { done, total: done + open } } : {}),
        ...cardProps(parsed.data),
      });
    }
    for (const c of Object.keys(cards)) cards[c].sort((x, y) => x.order - y.order || x.title.localeCompare(y.title));
    return { name: b.name, path: b.path, columns: b.columns, cards };
  }

  async setBoardColumns(name: string, columns: string[]): Promise<Board> {
    const b = await this.boardNote(name);
    const removed = b.columns.filter((c) => !columns.includes(c));
    await this.setFrontmatter(b.path, { columns });
    if (removed.length && columns.length) {
      // Cards in a removed column move to the first column rather than vanishing.
      for (const meta of await this.listNotes()) {
        const note = await this.readNote(meta.path);
        if (String(note.frontmatter.board ?? "").toLowerCase() === b.name.toLowerCase() && removed.includes(String(note.frontmatter.status))) {
          await this.setFrontmatter(meta.path, { status: columns[0] });
        }
      }
    }
    await this.renderBoardNote(b.name);
    return this.getBoard(b.name);
  }

  async addCard(boardName: string, title: string, column?: string, body = ""): Promise<NoteMeta> {
    const b = await this.getBoard(boardName);
    const col = column && b.columns.includes(column) ? column : b.columns[0];
    const order = (b.cards[col]?.length ?? 0) * 10;
    const kind = (await this.readNote(b.path)).frontmatter["ember-cards"] as BoardPreset["cards"];
    const starter = cardStarter(kind);
    const text = body || starter.body;
    const meta = await this.createNote(title, matter.stringify(text ? text.replace(/\n*$/, "\n") : "", { board: b.name, status: col, order, ...starter.props }), `${BOARDS_DIR}/${b.name}`);
    await this.renderBoardNote(b.name);
    return meta;
  }

  /** Moves a card (any note) onto a board column at a position (0 = top). */
  async moveCard(notePath: string, boardName: string, column: string, index?: number): Promise<Board> {
    const b = await this.getBoard(boardName);
    if (!b.columns.includes(column)) throw new Error(`Column "${column}" is not on board "${b.name}". Columns: ${b.columns.join(", ")}`);
    const note = await this.readNote(notePath);
    const list = (b.cards[column] ?? []).filter((c) => c.path !== note.path);
    const at = index === undefined ? list.length : Math.max(0, Math.min(index, list.length));
    list.splice(at, 0, { path: note.path, title: note.title, order: 0, preview: "", tags: [] });
    for (let i = 0; i < list.length; i++) {
      const isMoved = list[i].path === note.path;
      await this.setFrontmatter(list[i].path, isMoved ? { board: b.name, status: column, order: i * 10 } : { order: i * 10 });
    }
    await this.renderBoardNote(b.name);
    return this.getBoard(b.name);
  }

  async removeCard(notePath: string): Promise<void> {
    const note = await this.readNote(notePath);
    const board = note.frontmatter.board ? String(note.frontmatter.board) : null;
    await this.setFrontmatter(note.path, { board: null, status: null, order: null });
    if (board) await this.renderBoardNote(board).catch(() => {});
  }

  async renderBoardNote(name: string): Promise<void> {
    const b = await this.getBoard(name);
    const lines = [`> [!info] Kanban board managed by Ember. Cards are notes with \`board: ${b.name}\` in their properties.`, ""];
    for (const col of b.columns) {
      lines.push(`## ${col}`, "");
      const cards = b.cards[col] ?? [];
      if (!cards.length) lines.push("_empty_");
      for (const c of cards) lines.push(`- [[${c.title}]]`);
      lines.push("");
    }
    const note = await this.readNote(b.path);
    await this.writeNote(b.path, matter.stringify(lines.join("\n"), note.frontmatter));
  }

  /** Every board can also be laid out freely as a whiteboard, saved as `Boards/<name>.canvas`.
   *  Cards appear on it automatically; everything else (stickies, text, images, links, arrows) is free-form. */
  async getWhiteboard(name: string): Promise<Whiteboard> {
    const b = await this.getBoard(name);
    const p = b.path.replace(/\.md$/, ".canvas");
    let canvas: Canvas = { nodes: [], edges: [] };
    let dirty = false;
    try {
      const raw = JSON.parse(await fs.readFile(this.abs(p), "utf8"));
      canvas = { nodes: Array.isArray(raw.nodes) ? raw.nodes : [], edges: Array.isArray(raw.edges) ? raw.edges : [] };
    } catch {
      dirty = true; // first time: lay the columns out as sections
    }
    const cards: Whiteboard["cards"] = {};
    for (const col of b.columns) for (const c of b.cards[col] ?? []) cards[c.path] = { ...c, status: col };

    // Drop card nodes for notes that are gone, or that left this board.
    const cardFolder = `${BOARDS_DIR}/${b.name}/`.toLowerCase();
    const keep = canvas.nodes.filter((n) => {
      if (n.type !== "file" || !n.file?.toLowerCase().endsWith(".md")) return true;
      if (!existsSync(this.abs(n.file))) return false;
      return !(n.file.toLowerCase().startsWith(cardFolder) && !cards[n.file]);
    });
    if (keep.length !== canvas.nodes.length) {
      const ids = new Set(keep.map((n) => n.id));
      canvas = { nodes: keep, edges: canvas.edges.filter((e) => ids.has(e.fromNode) && ids.has(e.toNode)) };
      dirty = true;
    }

    // Place cards that aren't on the whiteboard yet, inside their column's section when there is one.
    const onBoard = new Set(canvas.nodes.filter((n) => n.type === "file").map((n) => n.file));
    const fresh = canvas.nodes.length === 0;
    b.columns.forEach((col, ci) => {
      const missing = (b.cards[col] ?? []).filter((c) => !onBoard.has(c.path));
      if (!missing.length && !fresh) return;
      let group = canvas.nodes.find((n) => n.type === "group" && n.label === col);
      if (!group && fresh) {
        group = { id: randomId(), type: "group", label: col, x: ci * (CARD_W + 40 + COL_GAP), y: 0, width: CARD_W + 40, height: 60, color: undefined };
        canvas.nodes.unshift(group);
      }
      for (const c of missing) {
        let x: number, y: number;
        if (group) {
          const inside = canvas.nodes.filter((n) => n !== group && n.x >= group.x && n.x < group.x + group.width && n.y >= group.y && n.y < group.y + group.height);
          y = inside.length ? Math.max(...inside.map((n) => n.y + n.height)) + 20 : group.y + 40;
          x = group.x + 20;
          group.height = Math.max(group.height, y + CARD_H + 20 - group.y);
        } else {
          const maxX = canvas.nodes.length ? Math.max(...canvas.nodes.map((n) => n.x + n.width)) : 0;
          x = maxX + COL_GAP;
          y = 0;
        }
        canvas.nodes.push({ id: randomId(), type: "file", file: c.path, x, y, width: CARD_W, height: CARD_H });
      }
      dirty = true;
    });
    if (dirty) await this.saveCanvas(p, canvas);
    return { board: b.name, path: p, canvas, cards };
  }

  async saveWhiteboard(name: string, canvas: Canvas): Promise<void> {
    const b = await this.boardNote(name);
    if (!Array.isArray(canvas?.nodes) || !Array.isArray(canvas?.edges)) throw new Error("A whiteboard needs nodes and edges arrays.");
    await this.saveCanvas(b.path.replace(/\.md$/, ".canvas"), canvas);
  }

  /** Adds a free item to a board's whiteboard (used by agents). Returns the new node. */
  async addWhiteboardItem(
    name: string,
    item: { kind: "sticky" | "text" | "link" | "note" | "image"; content: string; color?: string; x?: number; y?: number; width?: number; height?: number },
  ): Promise<CanvasNode> {
    const wb = await this.getWhiteboard(name);
    const { canvas } = wb;
    const right = canvas.nodes.length ? Math.max(...canvas.nodes.map((n) => n.x + n.width)) + COL_GAP : 0;
    const base = { id: randomId(), x: item.x ?? right, y: item.y ?? 0 };
    let node: CanvasNode;
    if (item.kind === "link") node = { ...base, type: "link", url: item.content, width: item.width ?? 320, height: item.height ?? 120 };
    else if (item.kind === "note" || item.kind === "image") {
      const file = item.kind === "note" ? ((await this.resolveLink(item.content)) ?? this.normalizeNotePath(item.content)) : item.content;
      if (!existsSync(this.abs(file))) throw new Error(`No such file in the vault: ${file}`);
      node = { ...base, type: "file", file, width: item.width ?? (item.kind === "image" ? 360 : CARD_W), height: item.height ?? (item.kind === "image" ? 240 : CARD_H) };
    } else node = { ...base, type: "text", text: item.content, width: item.width ?? 220, height: item.height ?? (item.kind === "sticky" ? 200 : 80), ...(item.kind === "sticky" ? { color: item.color ?? "3" } : item.color ? { color: item.color } : {}) };
    canvas.nodes.push(node);
    await this.saveCanvas(wb.path, canvas);
    return node;
  }

  async connectWhiteboardItems(name: string, fromNode: string, toNode: string, label?: string): Promise<CanvasEdge> {
    const wb = await this.getWhiteboard(name);
    const find = (ref: string) =>
      wb.canvas.nodes.find((n) => n.id === ref) ??
      wb.canvas.nodes.find((n) => n.file && (n.file === ref || n.file.toLowerCase().endsWith("/" + ref.toLowerCase().replace(/(\.md)?$/, ".md")))) ??
      wb.canvas.nodes.find((n) => (n.text ?? n.label ?? "").toLowerCase().startsWith(ref.toLowerCase()));
    const a = find(fromNode);
    const z = find(toNode);
    if (!a || !z) throw new Error(`Couldn't find ${!a ? fromNode : toNode} on the whiteboard. Use a node id, a card title, or the start of a sticky's text.`);
    const edge: CanvasEdge = { id: randomId(), fromNode: a.id, toNode: z.id, toEnd: "arrow", ...(label ? { label } : {}) };
    wb.canvas.edges.push(edge);
    await this.saveCanvas(wb.path, wb.canvas);
    return edge;
  }

  private async saveCanvas(rel: string, canvas: Canvas) {
    const full = this.abs(rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    const tmp = full + ".ember-tmp";
    await fs.writeFile(tmp, JSON.stringify(canvas, null, "\t"), "utf8");
    await fs.rename(tmp, full);
  }

  /** Keeps whiteboards pointing at a note after it's renamed or moved. */
  private async rewriteCanvasRefs(from: string, to: string) {
    for (const full of (await this.allFiles()).filter((x) => x.toLowerCase().endsWith(".canvas"))) {
      const text = await fs.readFile(full, "utf8");
      const needle = JSON.stringify(from);
      if (!text.includes(needle)) continue;
      await fs.writeFile(full, text.split(needle).join(JSON.stringify(to)), "utf8");
    }
  }
}

function cardProps(d: Record<string, unknown>): Partial<BoardCard> {
  const out: Partial<BoardCard> = {};
  if (d.due) out.due = d.due instanceof Date ? d.due.toISOString().slice(0, 10) : String(d.due);
  for (const k of ["priority", "type", "place"] as const) if (d[k]) out[k] = String(d[k]);
  return out;
}

function asColumns(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String).filter(Boolean);
  if (typeof v === "string") return v.split(",").map((s) => s.trim()).filter(Boolean);
  return ["Ideas", "Doing", "Done"];
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** gray-matter throws on malformed YAML; treat such notes as having no frontmatter. */
export function safeMatter(text: string): { data: Record<string, unknown>; content: string } {
  try {
    // Pass a fresh options object so gray-matter's internal cache never leaks between notes.
    const r = matter(text, {});
    return { data: (r.data ?? {}) as Record<string, unknown>, content: r.content };
  } catch {
    return { data: {}, content: text };
  }
}
