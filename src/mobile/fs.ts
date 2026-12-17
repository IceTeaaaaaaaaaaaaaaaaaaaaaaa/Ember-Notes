// node:fs for the phone build: the vault code's file calls, stored with Capacitor Filesystem in the
// app's private data folder. existsSync stays synchronous by keeping a set of every known path.
import { Buffer } from "buffer";
import { Filesystem, Directory, Encoding, FileInfo } from "@capacitor/filesystem";

export const ROOT = "/Ember";
const DIR = Directory.Data;
const known = new Set<string>();

const norm = (p: string) => {
  const parts: string[] = [];
  for (const seg of String(p).replace(/\\/g, "/").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return "/" + parts.join("/");
};
const cap = (p: string) => norm(p).slice(1); // path relative to the Data directory
const parentsOf = (p: string) => {
  const out: string[] = [];
  let cur = norm(p);
  while (cur !== "/") {
    cur = cur.slice(0, cur.lastIndexOf("/")) || "/";
    if (cur !== "/") out.push(cur);
  }
  return out;
};
const remember = (p: string) => {
  const n = norm(p);
  known.add(n);
  for (const d of parentsOf(n)) known.add(d);
};
const forget = (p: string) => {
  const n = norm(p);
  for (const k of [...known]) if (k === n || k.startsWith(n + "/")) known.delete(k);
};

function nodeError(e: unknown, p: string): Error {
  const msg = e instanceof Error ? e.message : String(e);
  const err = new Error(`${msg}: ${p}`) as Error & { code?: string };
  if (/not exist|no such|not found|ENOENT/i.test(msg)) err.code = "ENOENT";
  else if (/exist/i.test(msg)) err.code = "EEXIST";
  return err;
}

/** Loads every path under the vault root so existsSync works without awaiting. */
export async function initFs(): Promise<void> {
  try {
    await Filesystem.mkdir({ path: cap(ROOT), directory: DIR, recursive: true });
  } catch {
    /* already there */
  }
  known.add(ROOT);
  const walk = async (dir: string) => {
    let files: FileInfo[] = [];
    try {
      files = (await Filesystem.readdir({ path: cap(dir), directory: DIR })).files;
    } catch {
      return;
    }
    for (const f of files) {
      const full = norm(`${dir}/${f.name}`);
      known.add(full);
      if (f.type === "directory") await walk(full);
    }
  };
  await walk(ROOT);
}

/** file:// URI of the vault root, for turning vault paths into URLs the WebView can load. */
export async function rootUri(): Promise<string> {
  return (await Filesystem.getUri({ path: cap(ROOT), directory: DIR })).uri;
}

export function existsSync(p: string): boolean {
  return known.has(norm(p));
}

export function readFileSync(): never {
  throw new Error("readFileSync is not available on phones");
}

class Stats {
  constructor(
    private kind: string,
    public size: number,
    public mtimeMs: number,
  ) {}
  get mtime() {
    return new Date(this.mtimeMs);
  }
  isDirectory() {
    return this.kind === "directory";
  }
  isFile() {
    return this.kind !== "directory";
  }
}

const toBytes = async (data: string | Blob): Promise<Buffer> =>
  typeof data === "string" ? Buffer.from(data, "base64") : Buffer.from(new Uint8Array(await data.arrayBuffer()));

const encOf = (o?: unknown) => (typeof o === "string" ? o : (o as { encoding?: string } | undefined)?.encoding);

export const promises = {
  async readFile(p: string, opts?: unknown): Promise<string | Buffer> {
    const enc = encOf(opts);
    try {
      if (enc) {
        const r = await Filesystem.readFile({ path: cap(p), directory: DIR, encoding: Encoding.UTF8 });
        return typeof r.data === "string" ? r.data : await r.data.text();
      }
      const r = await Filesystem.readFile({ path: cap(p), directory: DIR });
      return await toBytes(r.data);
    } catch (e) {
      throw nodeError(e, p);
    }
  },
  async writeFile(p: string, data: string | Uint8Array, opts?: unknown): Promise<void> {
    void opts;
    if (typeof data === "string") await Filesystem.writeFile({ path: cap(p), directory: DIR, data, encoding: Encoding.UTF8, recursive: true });
    else await Filesystem.writeFile({ path: cap(p), directory: DIR, data: Buffer.from(data).toString("base64"), recursive: true });
    remember(p);
  },
  async appendFile(p: string, data: string): Promise<void> {
    if (!existsSync(p)) return promises.writeFile(p, data);
    await Filesystem.appendFile({ path: cap(p), directory: DIR, data, encoding: Encoding.UTF8 });
  },
  async readdir(p: string, opts?: { withFileTypes?: boolean }) {
    let files: FileInfo[];
    try {
      files = (await Filesystem.readdir({ path: cap(p), directory: DIR })).files;
    } catch (e) {
      throw nodeError(e, p);
    }
    if (!opts?.withFileTypes) return files.map((f) => f.name);
    return files.map((f) => ({ name: f.name, isDirectory: () => f.type === "directory", isFile: () => f.type !== "directory" }));
  },
  async stat(p: string): Promise<Stats> {
    try {
      const s = await Filesystem.stat({ path: cap(p), directory: DIR });
      return new Stats(s.type, s.size, Number(s.mtime) || Date.now());
    } catch (e) {
      throw nodeError(e, p);
    }
  },
  async access(p: string): Promise<void> {
    await promises.stat(p);
  },
  async mkdir(p: string, opts?: { recursive?: boolean }): Promise<void> {
    if (existsSync(p)) return;
    try {
      await Filesystem.mkdir({ path: cap(p), directory: DIR, recursive: opts?.recursive ?? false });
    } catch (e) {
      if (!/exist/i.test(String(e))) throw nodeError(e, p);
    }
    remember(p);
  },
  async rename(from: string, to: string): Promise<void> {
    const wasDir = (await promises.stat(from)).isDirectory();
    if (existsSync(to) && !wasDir) await Filesystem.deleteFile({ path: cap(to), directory: DIR }).catch(() => {});
    for (const d of parentsOf(to)) if (!existsSync(d)) await promises.mkdir(d, { recursive: true });
    try {
      await Filesystem.rename({ from: cap(from), to: cap(to), directory: DIR, toDirectory: DIR });
    } catch (e) {
      throw nodeError(e, from);
    }
    const f = norm(from);
    const moved = [...known].filter((k) => k === f || k.startsWith(f + "/"));
    forget(from);
    for (const k of moved) remember(norm(to) + k.slice(f.length));
  },
  async copyFile(from: string, to: string): Promise<void> {
    await Filesystem.copy({ from: cap(from), to: cap(to), directory: DIR, toDirectory: DIR });
    remember(to);
  },
  async unlink(p: string): Promise<void> {
    try {
      await Filesystem.deleteFile({ path: cap(p), directory: DIR });
    } catch (e) {
      throw nodeError(e, p);
    }
    forget(p);
  },
  async rm(p: string, opts?: { recursive?: boolean; force?: boolean }): Promise<void> {
    try {
      const st = await promises.stat(p);
      if (st.isDirectory()) await Filesystem.rmdir({ path: cap(p), directory: DIR, recursive: !!opts?.recursive });
      else await Filesystem.deleteFile({ path: cap(p), directory: DIR });
    } catch (e) {
      if (!opts?.force) throw nodeError(e, p);
    }
    forget(p);
  },
};

export const mkdir = promises.mkdir;
export const readFile = promises.readFile;
export const writeFile = promises.writeFile;
export default { promises, existsSync, readFileSync };
