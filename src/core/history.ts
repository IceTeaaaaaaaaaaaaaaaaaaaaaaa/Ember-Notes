// Version history: earlier copies of each note, kept in .ember/history/<encoded note path>/<time>.md.
// Snapshots are taken by Vault.writeNote, so edits from the app, Obsidian-through-Ember and AI agents
// are all covered. While someone types, at most one snapshot is kept every few minutes.
import { promises as fs, existsSync } from "node:fs";
import path from "node:path";
import type { Vault } from "./vault.js";

export interface HistoryEntry {
  id: string; // file name without .md: the snapshot time in ms
  time: number;
  size: number;
}

const DIR = ".ember/history";
const MIN_GAP_MS = 4 * 60 * 1000;
const KEEP = 80;

export class NoteHistory {
  constructor(private vault: Vault) {}

  private dir(notePath: string) {
    return this.vault.abs(`${DIR}/${encodeURIComponent(notePath)}`);
  }

  async list(notePath: string): Promise<HistoryEntry[]> {
    const dir = this.dir(notePath);
    let names: string[] = [];
    try {
      names = await fs.readdir(dir);
    } catch {
      return [];
    }
    const out: HistoryEntry[] = [];
    for (const n of names) {
      if (!n.endsWith(".md")) continue;
      const id = n.slice(0, -3);
      const st = await fs.stat(path.join(dir, n)).catch(() => null);
      if (st) out.push({ id, time: Number(id.split("-")[0]) || st.mtimeMs, size: st.size });
    }
    return out.sort((a, b) => b.time - a.time);
  }

  async read(notePath: string, id: string): Promise<string> {
    if (!/^[\d-]+$/.test(id)) throw new Error("Bad version id");
    return fs.readFile(path.join(this.dir(notePath), `${id}.md`), "utf8");
  }

  /** Keeps `content` (the text about to be replaced). Skipped if a snapshot was taken moments ago,
   *  unless `force` (agent edits, restores). */
  async snapshot(notePath: string, content: string, force = false): Promise<void> {
    const dir = this.dir(notePath);
    const list = await this.list(notePath);
    const now = Date.now();
    if (!force && list[0] && now - list[0].time < MIN_GAP_MS) return;
    if (list[0] && (await this.read(notePath, list[0].id).catch(() => "")) === content) return;
    await fs.mkdir(dir, { recursive: true });
    let id = String(now);
    for (let n = 2; existsSync(path.join(dir, `${id}.md`)); n++) id = `${now}-${n}`;
    await fs.writeFile(path.join(dir, `${id}.md`), content, "utf8");
    for (const old of list.slice(KEEP - 1)) await fs.rm(path.join(dir, `${old.id}.md`), { force: true });
  }

  async move(from: string, to: string): Promise<void> {
    const a = this.dir(from);
    if (!existsSync(a)) return;
    const b = this.dir(to);
    if (existsSync(b)) return;
    await fs.rename(a, b);
  }
}

/** Line diff (longest common subsequence) for showing what changed between two versions. */
export type DiffLine = { kind: "same" | "add" | "del"; text: string };
export function diffLines(oldText: string, newText: string): DiffLine[] {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  // Trim the common head and tail first: most edits touch a small part of a note.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) (endA--, endB--);
  const A = a.slice(start, endA);
  const B = b.slice(start, endB);
  const out: DiffLine[] = a.slice(0, start).map((text) => ({ kind: "same" as const, text }));
  if (A.length * B.length > 4_000_000) {
    // Too big to compare line by line: show it as replaced.
    A.forEach((text) => out.push({ kind: "del", text }));
    B.forEach((text) => out.push({ kind: "add", text }));
  } else {
    const m = A.length;
    const n = B.length;
    const L: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (A[i] === B[j]) (out.push({ kind: "same", text: A[i] }), i++, j++);
      else if (L[i + 1][j] >= L[i][j + 1]) out.push({ kind: "del", text: A[i++] });
      else out.push({ kind: "add", text: B[j++] });
    }
    while (i < m) out.push({ kind: "del", text: A[i++] });
    while (j < n) out.push({ kind: "add", text: B[j++] });
  }
  a.slice(endA).forEach((text) => out.push({ kind: "same", text }));
  return out;
}
