// Settings shared by the app and the standalone MCP server.
// Kept in ~/.ember/config.json (not AppData) so every process finds the same file.
import { promises as fs, readFileSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";

export interface EmberConfig {
  vaultPath: string;
  httpPort: number;
  token: string; // secret path segment for the HTTP MCP endpoint
  httpEnabled: boolean;
  tunnelEnabled: boolean;
  cloudflaredPath: string; // "" = look on PATH
  sidebarWidth: number;
  autoUpdate: boolean; // check GitHub Releases for new versions
  theme: "dark" | "light" | "system";
  accent: string; // preset id (orange, blue…) or #rrggbb
  editorSize: "small" | "medium" | "large";
  editorWidth: "narrow" | "normal" | "wide";
  quickCapture: boolean; // global shortcut opens the capture box
  captureShortcut: string; // Electron accelerator
  trayOnClose: boolean; // closing the window keeps Ember running in the tray (reminders, capture)
  reminders: boolean; // notifications for due tasks
  ocr: boolean; // read text in images and PDFs for search
  scene: string; // background theme: "auto" (follows the season) or a scene id from lib/scenes.ts
  glow: "soft" | "normal" | "strong"; // strength of the background glow
}

export const CONFIG_DIR = process.env.EMBER_CONFIG_DIR ?? path.join(os.homedir(), ".ember");
export const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");

/** Where a first launch creates its vault; any folder can be picked later in Settings → Vault. */
export function defaultVaultPath(): string {
  return path.join(os.homedir(), "Documents", "Ember Vault");
}

export const newToken = () => randomBytes(18).toString("base64url");

export function loadConfigSync(): EmberConfig {
  let raw: Partial<EmberConfig> = {};
  try {
    raw = JSON.parse(readFileSync(CONFIG_FILE, "utf8"));
  } catch {
    /* first run */
  }
  return {
    vaultPath: raw.vaultPath || defaultVaultPath(),
    httpPort: raw.httpPort || 27183,
    token: raw.token || newToken(),
    httpEnabled: raw.httpEnabled ?? true,
    tunnelEnabled: false, // the public tunnel never starts by itself
    cloudflaredPath: raw.cloudflaredPath ?? "",
    sidebarWidth: raw.sidebarWidth || 264,
    autoUpdate: raw.autoUpdate ?? true,
    theme: raw.theme ?? "dark",
    accent: raw.accent ?? "orange",
    editorSize: raw.editorSize ?? "medium",
    editorWidth: raw.editorWidth ?? "normal",
    quickCapture: raw.quickCapture ?? true,
    captureShortcut: raw.captureShortcut || "CommandOrControl+Shift+Space",
    trayOnClose: raw.trayOnClose ?? true,
    reminders: raw.reminders ?? true,
    ocr: raw.ocr ?? true,
    scene: raw.scene || "auto",
    glow: raw.glow ?? "normal",
  };
}

export async function saveConfig(cfg: EmberConfig): Promise<void> {
  await fs.mkdir(CONFIG_DIR, { recursive: true });
  const { tunnelEnabled: _ignored, ...persist } = cfg;
  void _ignored;
  await fs.writeFile(CONFIG_FILE, JSON.stringify(persist, null, 2), "utf8");
}
