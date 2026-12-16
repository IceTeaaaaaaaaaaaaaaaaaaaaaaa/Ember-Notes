// Optional public tunnel (Cloudflare quick tunnel) so ChatGPT can reach the local MCP endpoint.
// Off by default; only started when the user flips the switch in Settings.
import { spawn, ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export type TunnelState =
  | { state: "off" }
  | { state: "starting" }
  | { state: "on"; url: string }
  | { state: "error"; error: string };

const CANDIDATES = [
  "C:\\Program Files (x86)\\cloudflared\\cloudflared.exe",
  "C:\\Program Files\\cloudflared\\cloudflared.exe",
  path.join(process.env.LOCALAPPDATA ?? "", "Microsoft", "WinGet", "Links", "cloudflared.exe"),
];

export function findCloudflared(configured: string): string | null {
  if (configured && existsSync(configured)) return configured;
  for (const c of CANDIDATES) if (existsSync(c)) return c;
  const exe = process.platform === "win32" ? "cloudflared.exe" : "cloudflared";
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const full = path.join(dir, exe);
    if (dir && existsSync(full)) return full;
  }
  return null;
}

export class Tunnel {
  private proc: ChildProcess | null = null;
  status: TunnelState = { state: "off" };
  constructor(private onStatus: (s: TunnelState) => void) {}

  private set(s: TunnelState) {
    this.status = s;
    this.onStatus(s);
  }

  start(localPort: number, cloudflaredPath: string) {
    this.stop();
    const exe = findCloudflared(cloudflaredPath);
    if (!exe) {
      this.set({ state: "error", error: "cloudflared is not installed. Install it with: winget install Cloudflare.cloudflared" });
      return;
    }
    this.set({ state: "starting" });
    const proc = spawn(exe, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${localPort}`], { windowsHide: true });
    this.proc = proc;
    const onData = (buf: Buffer) => {
      const m = buf.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m && this.status.state !== "on") this.set({ state: "on", url: m[0] });
    };
    proc.stdout?.on("data", onData);
    proc.stderr?.on("data", onData);
    proc.on("error", (e) => this.set({ state: "error", error: e.message }));
    proc.on("exit", (code) => {
      if (this.proc === proc) {
        this.proc = null;
        if (this.status.state !== "off") this.set(code ? { state: "error", error: `cloudflared exited (${code})` } : { state: "off" });
      }
    });
    setTimeout(() => {
      if (this.proc === proc && this.status.state === "starting") this.set({ state: "error", error: "Timed out waiting for the tunnel URL." });
    }, 30000);
  }

  stop() {
    const p = this.proc;
    this.proc = null;
    if (p && !p.killed) p.kill();
    if (this.status.state !== "off") this.set({ state: "off" });
  }
}
