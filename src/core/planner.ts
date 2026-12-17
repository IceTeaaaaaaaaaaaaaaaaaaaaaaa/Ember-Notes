// Vault-wide views: templates, daily notes, due dates/reminders and the link graph.
import { promises as fs } from "node:fs";
import type { Vault, NoteMeta } from "./vault.js";
import { safeMatter } from "./vault.js";
import { BUILTIN_TEMPLATES, TEMPLATES_DIR, TemplateDef, fillTemplate, isoDate } from "./templates.js";

// ---------- templates ----------

/** Built-in templates plus the vault's own (notes in Templates/). A vault template with the same
 *  name as a built-in one replaces it. */
export async function listTemplates(vault: Vault): Promise<(TemplateDef & { path?: string })[]> {
  const own: (TemplateDef & { path?: string })[] = [];
  for (const meta of await vault.listNotes(TEMPLATES_DIR)) {
    const note = await vault.readNote(meta.path);
    own.push({
      id: "vault:" + meta.path,
      name: meta.title,
      category: "Everyday",
      description: note.body.replace(/[#*>`_-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 90),
      icon: "FileText",
      body: note.content,
      path: meta.path,
    });
  }
  const names = new Set(own.map((t) => t.name.toLowerCase()));
  return [...own, ...BUILTIN_TEMPLATES.filter((t) => !names.has(t.name.toLowerCase()))];
}

/** Opens (creating if needed) the daily note for a date, using the "Daily note" template. */
export async function ensureDaily(vault: Vault, date = new Date()): Promise<string> {
  const title = isoDate(date);
  const p = `Daily/${title}.md`;
  if (await vault.exists(p)) return p;
  const templates = await listTemplates(vault);
  const t = templates.find((x) => x.name.toLowerCase() === "daily note" || x.name.toLowerCase() === "daily") ?? BUILTIN_TEMPLATES[0];
  await vault.writeNote(p, fillTemplate(t.body, { title, date }));
  return p;
}

/** Adds a line to today's daily note (used by Quick capture). */
export async function appendToDaily(vault: Vault, text: string): Promise<string> {
  const p = await ensureDaily(vault);
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const lines = text.trim().split(/\r?\n/);
  const entry = lines.length === 1 ? `- ${time} ${lines[0]}` : `- ${time} ${lines[0]}\n${lines.slice(1).map((l) => `  ${l}`).join("\n")}`;
  const note = await vault.readNote(p);
  const content = note.content.endsWith("\n") || !note.content ? note.content : note.content + "\n";
  await vault.writeNote(p, content + entry + "\n", { snapshot: "never" });
  return p;
}

// ---------- due dates & reminders ----------
// Checklist items: "- [ ] Send report 📅 2026-12-20 ⏰ 09:30" (the 📅 format the Obsidian Tasks plugin uses).
// Cards and other notes: a `due:` property ("2026-12-20" or "2026-12-20 09:30").

export interface DueItem {
  path: string;
  title: string; // note title
  text: string; // task text or card title
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM, when a reminder time was set
  kind: "task" | "note";
  line?: number;
}

const DATE_RE = /📅\s*(\d{4}-\d{2}-\d{2})/u;
const TIME_RE = /⏰\s*(\d{1,2}:\d{2})/u;

export function parseTaskLine(line: string): { text: string; date: string; time?: string } | null {
  const m = line.match(/^\s*[-*] \[ \] (.*)$/);
  if (!m) return null;
  const d = m[1].match(DATE_RE);
  if (!d) return null;
  const t = m[1].match(TIME_RE);
  const text = m[1].replace(DATE_RE, "").replace(TIME_RE, "").replace(/\s+/g, " ").trim();
  return { text: text || "Untitled task", date: d[1], ...(t ? { time: t[1].padStart(5, "0") } : {}) };
}

const dueCache = new Map<string, { mtime: number; items: DueItem[] }>();

export async function scanDue(vault: Vault): Promise<DueItem[]> {
  const out: DueItem[] = [];
  const metas: NoteMeta[] = await vault.listNotes();
  const seen = new Set<string>();
  for (const meta of metas) {
    seen.add(meta.path);
    const cached = dueCache.get(meta.path);
    if (cached && cached.mtime === meta.mtime) {
      out.push(...cached.items);
      continue;
    }
    const text = await fs.readFile(vault.abs(meta.path), "utf8").catch(() => "");
    const items: DueItem[] = [];
    if (text.includes("📅") || /^due:/m.test(text)) {
      const parsed = safeMatter(text);
      const due = parsed.data.due;
      const dueStr = due instanceof Date ? due.toISOString().slice(0, 16).replace("T", " ") : due ? String(due) : "";
      const dm = dueStr.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?/);
      const done = /^(done|live|shipped|published|handed in)$/i.test(String(parsed.data.status ?? ""));
      if (dm && !done && parsed.data.done !== true)
        items.push({ path: meta.path, title: meta.title, text: meta.title, date: dm[1], ...(dm[2] && !(due instanceof Date) ? { time: dm[2].padStart(5, "0") } : {}), kind: "note" });
      text.split("\n").forEach((line, i) => {
        const t = parseTaskLine(line);
        if (t) items.push({ path: meta.path, title: meta.title, text: t.text, date: t.date, ...(t.time ? { time: t.time } : {}), kind: "task", line: i });
      });
    }
    dueCache.set(meta.path, { mtime: meta.mtime, items });
    out.push(...items);
  }
  for (const k of dueCache.keys()) if (!seen.has(k)) dueCache.delete(k);
  return out.sort((a, b) => (a.date + (a.time ?? "99")).localeCompare(b.date + (b.time ?? "99")));
}

// ---------- link graph ----------

export interface GraphData {
  nodes: { path: string; title: string; folder: string; degree: number; board?: boolean }[];
  edges: { from: string; to: string }[];
}

export async function linkGraph(vault: Vault): Promise<GraphData> {
  const metas = await vault.listNotes();
  const byTitle = new Map<string, string>();
  const byPath = new Map<string, string>();
  for (const m of metas) {
    if (!byTitle.has(m.title.toLowerCase())) byTitle.set(m.title.toLowerCase(), m.path);
    byPath.set(m.path.toLowerCase().replace(/\.md$/, ""), m.path);
  }
  const edges: GraphData["edges"] = [];
  const seen = new Set<string>();
  const degree = new Map<string, number>();
  const boards = new Set<string>();
  for (const m of metas) {
    const text = await fs.readFile(vault.abs(m.path), "utf8").catch(() => "");
    if (/^ember-board:\s*true/m.test(text)) boards.add(m.path);
    for (const match of text.matchAll(/(?<!!)\[\[([^\]|#\n]+)(?:[#|][^\]\n]*)?\]\]/g)) {
      const t = match[1].trim().toLowerCase().replace(/\.md$/, "");
      const to = byPath.get(t) ?? byTitle.get(t) ?? byTitle.get(t.split("/").pop()!);
      if (!to || to === m.path) continue;
      const key = m.path < to ? `${m.path}\u0000${to}` : `${to}\u0000${m.path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ from: m.path, to });
      degree.set(m.path, (degree.get(m.path) ?? 0) + 1);
      degree.set(to, (degree.get(to) ?? 0) + 1);
    }
  }
  return {
    nodes: metas.map((m) => ({ path: m.path, title: m.title, folder: m.folder, degree: degree.get(m.path) ?? 0, ...(boards.has(m.path) ? { board: true } : {}) })),
    edges,
  };
}
