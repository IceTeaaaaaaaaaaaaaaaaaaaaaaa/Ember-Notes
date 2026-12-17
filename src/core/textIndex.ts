// Text found inside images (OCR) and PDFs, so search can find a photographed receipt.
// The desktop app builds the index (main/indexer.ts); everything that searches the vault reads it.
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Vault, SearchHit } from "./vault.js";

export const TEXT_INDEX = ".ember/text-index.json";
export type TextIndex = Record<string, { mtime: number; text: string }>;

let cache: { root: string; mtime: number; data: TextIndex } | null = null;

export async function readTextIndex(vault: Vault): Promise<TextIndex> {
  const file = vault.abs(TEXT_INDEX);
  try {
    const st = await fs.stat(file);
    if (cache && cache.root === vault.root && cache.mtime === st.mtimeMs) return cache.data;
    const data = JSON.parse(await fs.readFile(file, "utf8")) as TextIndex;
    cache = { root: vault.root, mtime: st.mtimeMs, data };
    return data;
  } catch {
    return {};
  }
}

export async function writeTextIndex(vault: Vault, data: TextIndex): Promise<void> {
  const file = vault.abs(TEXT_INDEX);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file + ".ember-tmp", JSON.stringify(data), "utf8");
  await fs.rename(file + ".ember-tmp", file);
}

export async function searchAttachmentText(vault: Vault, terms: string[]): Promise<SearchHit[]> {
  if (!terms.length) return [];
  const idx = await readTextIndex(vault);
  const hits: SearchHit[] = [];
  for (const [p, { text }] of Object.entries(idx)) {
    if (!text) continue;
    const lower = text.toLowerCase();
    let score = 0;
    let ok = true;
    for (const t of terms) {
      const c = lower.split(t).length - 1;
      if (!c) {
        ok = false;
        break;
      }
      score += Math.min(c, 10);
    }
    if (!ok) continue;
    const i = lower.indexOf(terms[0]);
    const start = Math.max(0, i - 50);
    const snippet = (start ? "…" : "") + text.slice(start, i + 120).replace(/\s+/g, " ").trim() + "…";
    hits.push({ path: p, title: path.basename(p), snippet, score, kind: /\.pdf$/i.test(p) ? "pdf" : "image" });
  }
  hits.sort((a, b) => b.score - a.score);
  for (const h of hits.slice(0, 8)) h.notePath = (await vault.attachmentUsage(h.path).catch(() => []))[0];
  return hits.slice(0, 8);
}
