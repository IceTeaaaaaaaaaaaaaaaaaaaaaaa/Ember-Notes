// Reads the text inside images (OCR, on this PC with Tesseract) and PDFs, so search finds it.
// Runs in the background, one file at a time, and remembers what it already read.
import { createRequire } from "node:module";
import path from "node:path";
import { promises as fs } from "node:fs";
import { pathToFileURL } from "node:url";
import type { Vault } from "../core/vault.js";
import { readTextIndex, writeTextIndex, TextIndex } from "../core/textIndex.js";

const requireFrom = createRequire(import.meta.url);
const OCR_EXT = /\.(png|jpe?g|webp|bmp|gif)$/i;
const MAX_BYTES = 25 * 1024 * 1024;

export interface IndexStatus {
  running: boolean;
  done: number;
  total: number;
  indexed: number; // files with text in the index
}

type OcrWorker = { recognize: (img: Buffer) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> };

export class TextIndexer {
  status: IndexStatus = { running: false, done: 0, total: 0, indexed: 0 };
  private worker: Promise<OcrWorker> | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private again = false;
  private runTimer: NodeJS.Timeout | null = null;

  constructor(
    private getVault: () => Vault,
    private onStatus: (s: IndexStatus) => void,
  ) {}

  /** Run soon (debounced), e.g. after files changed. */
  schedule(ms = 4000) {
    if (this.runTimer) clearTimeout(this.runTimer);
    this.runTimer = setTimeout(() => void this.run(), ms);
  }

  private ocr(): Promise<OcrWorker> {
    this.worker ??= (async () => {
      const { createWorker } = await import("tesseract.js");
      const langPath = path.join(path.dirname(requireFrom.resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int");
      return (await createWorker("eng", 1, { langPath, cacheMethod: "none", gzip: true })) as unknown as OcrWorker;
    })();
    return this.worker;
  }

  private releaseLater() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      const w = this.worker;
      this.worker = null;
      void w?.then((x) => x.terminate()).catch(() => {});
    }, 60_000);
  }

  async run(): Promise<void> {
    if (this.status.running) {
      this.again = true;
      return;
    }
    const vault = this.getVault();
    const idx: TextIndex = { ...(await readTextIndex(vault)) };
    const files = [...(await vault.listAttachments("image")), ...(await vault.listAttachments("pdf"))].filter(
      (a) => a.kind === "pdf" || OCR_EXT.test(a.path),
    );
    const live = new Set(files.map((f) => f.path));
    let changed = false;
    for (const k of Object.keys(idx)) if (!live.has(k)) (delete idx[k], (changed = true));
    const todo = files.filter((f) => idx[f.path]?.mtime !== f.mtime);
    this.status = { running: todo.length > 0, done: 0, total: todo.length, indexed: Object.values(idx).filter((v) => v.text).length };
    this.onStatus(this.status);
    for (const f of todo) {
      if (this.getVault() !== vault) return; // vault switched
      let text = "";
      try {
        if (f.size <= MAX_BYTES) {
          const bytes = await fs.readFile(vault.abs(f.path));
          text = f.kind === "pdf" ? await pdfText(bytes) : (await (await this.ocr()).recognize(bytes)).data.text;
        }
      } catch {
        /* unreadable file: remember it as empty so it isn't retried until it changes */
      }
      idx[f.path] = { mtime: f.mtime, text: cleanup(text) };
      changed = true;
      this.status = { ...this.status, done: this.status.done + 1, indexed: Object.values(idx).filter((v) => v.text).length };
      this.onStatus(this.status);
      // Save as we go so a long first run isn't lost on quit.
      if (this.status.done % 5 === 0) await writeTextIndex(vault, idx).catch(() => {});
    }
    if (changed) await writeTextIndex(vault, idx).catch(() => {});
    this.status = { ...this.status, running: false };
    this.onStatus(this.status);
    this.releaseLater();
    if (this.again) {
      this.again = false;
      this.schedule(1000);
    }
  }
}

function cleanup(text: string) {
  return text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 60_000);
}

async function pdfText(bytes: Buffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(requireFrom.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 80); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    parts.push(content.items.map((it) => ("str" in it ? it.str : "")).join(" "));
  }
  await (doc as unknown as { cleanup?: () => Promise<void> }).cleanup?.();
  return parts.join("\n\n");
}
