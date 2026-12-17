// Node globals the shared vault code expects, for the phone build. Imported before anything else.
import { Buffer } from "buffer";

const g = globalThis as unknown as Record<string, unknown>;
g.Buffer = Buffer;
g.global = globalThis;
g.process = {
  env: {},
  platform: "android",
  cwd: () => "/",
  versions: {},
  nextTick: (fn: (...a: unknown[]) => void, ...a: unknown[]) => queueMicrotask(() => fn(...a)),
};
