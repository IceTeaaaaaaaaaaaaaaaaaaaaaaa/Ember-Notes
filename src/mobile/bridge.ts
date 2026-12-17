// window.ember for the Android build: the same channels the desktop preload exposes, answered in
// the WebView by the shared vault code (stored in the app's data folder) instead of over IPC.
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { Buffer } from "buffer";
import { Vault, Canvas } from "../core/vault";
import type { EmberConfig } from "../core/config";
import { listTemplates, ensureDaily, appendToDaily, scanDue, linkGraph } from "../core/planner";
import { diffLines } from "../core/history";
import { TEMPLATES_DIR, BOARD_PRESETS } from "../core/templates";
import { seedVault } from "../main/seed";
import { fetchLinkPreview } from "../main/linkPreview";
import { clipUrl } from "../main/clipper";
import { lookupAsset } from "../main/roblox";
import { ROOT, initFs, rootUri, promises as fsp } from "./fs";

declare const __APP_VERSION__: string;
const REPO = "IceTeaaaaaaaaaaaaaaaaaaaaaaa/Ember-Notes";

type Listener = (payload: unknown) => void;
const listeners = new Map<string, Set<Listener>>();
const on = (ch: string) => (cb: Listener) => {
  const set = listeners.get(ch) ?? listeners.set(ch, new Set()).get(ch)!;
  set.add(cb);
  return () => set.delete(cb);
};
const emit = (ch: string, payload: unknown) => listeners.get(ch)?.forEach((cb) => cb(payload));

const CONFIG_KEY = "ember.mobile.config";
function loadConfig(): EmberConfig {
  let raw: Partial<EmberConfig> = {};
  try {
    raw = JSON.parse(localStorage.getItem(CONFIG_KEY) || "{}");
  } catch {
    /* first run */
  }
  return {
    vaultPath: ROOT,
    httpPort: 27183,
    token: "",
    httpEnabled: false,
    tunnelEnabled: false,
    cloudflaredPath: "",
    sidebarWidth: 264,
    autoUpdate: raw.autoUpdate ?? true,
    theme: raw.theme ?? "dark",
    accent: raw.accent ?? "orange",
    editorSize: raw.editorSize ?? "medium",
    editorWidth: raw.editorWidth ?? "normal",
    quickCapture: false,
    captureShortcut: "",
    trayOnClose: false,
    reminders: false,
    ocr: false,
    scene: raw.scene || "auto",
    glow: raw.glow ?? "normal",
  };
}

const mcpStatus = () => ({
  http: { running: false, port: 0, url: "", error: "The AI connection runs in the desktop app." },
  stdio: { command: "", args: [], env: {}, script: "" },
  tunnel: { state: "off" },
  cloudflaredFound: false,
  vaultPath: ROOT,
});

type UpdateState = { state: string; version?: string; manual?: boolean; url?: string; error?: string };
let update: UpdateState = { state: "idle" };
const setUpdate = (u: UpdateState) => {
  update = u;
  emit("update:status", u);
};
const newer = (a: string, b: string) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
/** Looks for a newer APK on GitHub Releases; installing opens the download in the browser. */
async function checkUpdate() {
  setUpdate({ state: "checking" });
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: "application/vnd.github+json" } });
    const rel = (await r.json()) as { tag_name: string; html_url: string; assets: { name: string; browser_download_url: string }[] };
    const v = rel.tag_name.replace(/^v/, "");
    const apk = rel.assets.find((a) => a.name.endsWith(".apk"));
    if (newer(v, __APP_VERSION__) && apk) setUpdate({ state: "available", version: v, manual: true, url: apk.browser_download_url });
    else setUpdate({ state: "none" });
  } catch (e) {
    setUpdate({ state: "error", error: e instanceof Error ? e.message : String(e) });
  }
}

const openUrl = (url: string) => void window.open(url, "_blank");

export async function installBridge(): Promise<void> {
  await initFs();
  let config = loadConfig();
  const vault = new Vault(ROOT);
  await vault.init();
  const visible = (await fsp.readdir(ROOT)).filter((n) => !String(n).startsWith(".") && n !== "attachments");
  if (!visible.length) await seedVault(vault);

  // Vault files load through the WebView's local file server on Android.
  const base = Capacitor.isNativePlatform() ? Capacitor.convertFileSrc(await rootUri()) : "";
  const fileUrl = (rel: string) => (base ? `${base}/${rel.split("/").map(encodeURIComponent).join("/")}` : `ember://vault/${rel}`);

  const changed = (paths: string[]) => {
    vault.invalidate();
    emit("vault:changed", { paths });
  };

  const exportDoc = async (html: string, name: string, format: "pdf" | "html") => {
    const safe = name.replace(/[\\/:*?"<>|]/g, " ").trim() || "Export";
    const path = `exports/${safe}.html`;
    await Filesystem.writeFile({ path, data: html, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true });
    const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache });
    if (format === "pdf") emit("toast", { text: "Phones can't make PDFs here. Sharing it as a web page; print it to PDF from your browser.", icon: "info" });
    try {
      await Share.share({ title: safe, files: [uri], dialogTitle: `Share “${safe}”` });
    } catch {
      /* share sheet dismissed */
    }
    return uri;
  };

  const handlers: Record<string, (...a: never[]) => unknown> = {
    "vault:info": () => ({ root: ROOT, name: "Ember" }),
    "notes:list": () => vault.listNotes(),
    "notes:read": (p: string) => vault.readNote(p),
    "notes:write": (p: string, c: string) => vault.writeNote(p, c),
    "notes:create": (t: string, c: string, f: string) => vault.createNote(t, c, f),
    "notes:delete": (p: string) => vault.deleteNote(p),
    "notes:move": (a: string, b: string) => vault.moveNote(a, b),
    "notes:search": (q: string) => vault.search(q, 30),
    "notes:backlinks": (p: string) => vault.backlinks(p),
    "notes:resolve": (t: string) => vault.resolveLink(t),
    "notes:setFrontmatter": (p: string, patch: Record<string, unknown>) => vault.setFrontmatter(p, patch),
    "folders:list": () => vault.listFolders(),
    "folders:create": (p: string) => fsp.mkdir(vault.abs(p), { recursive: true }),
    "tags:index": () => vault.tagIndex(),
    "trash:list": () => vault.listTrash(),
    "trash:restore": (n: string) => vault.restoreFromTrash(n),
    "trash:purge": (n?: string) => vault.purgeTrash(n),
    "state:get": () => vault.getState(),
    "state:pin": (p: string, v: boolean) => vault.setPinned(p, v),
    "state:touch": (p: string) => vault.touchRecent(p),
    "att:save": (n: string, b: Uint8Array) => vault.saveAttachment(n, Buffer.from(b)),
    "att:overwrite": async (p: string, b: Uint8Array) => {
      await vault.overwriteAttachment(p, Buffer.from(b));
      changed([p]);
    },
    "att:readBytes": async (p: string) => new Uint8Array(await vault.readFileBytes(p)),
    "att:readText": async (p: string) => (await vault.readFileBytes(p)).toString("utf8"),
    "att:list": (k?: string) => vault.listAttachments(k as never),
    "media:tag": (p: string, t: string[] | undefined, d?: string) => vault.tagMedia(p, t, d),
    "media:index": () => vault.getMediaIndex(),
    "media:usage": (p: string) => vault.attachmentUsage(p),
    "boards:list": () => vault.listBoards(),
    "boards:get": (n: string) => vault.getBoard(n),
    "boards:create": (n: string, c?: string[], cards?: string) => vault.createBoard(n, c, cards),
    "boards:addCard": (b: string, t: string, c?: string) => vault.addCard(b, t, c),
    "boards:moveCard": (n: string, b: string, c: string, i?: number) => vault.moveCard(n, b, c, i),
    "boards:setColumns": (b: string, c: string[]) => vault.setBoardColumns(b, c),
    "boards:removeCard": (n: string) => vault.removeCard(n),
    "wb:get": (b: string) => vault.getWhiteboard(b),
    "wb:save": (b: string, c: Canvas) => vault.saveWhiteboard(b, c),
    "link:preview": (url: string) => fetchLinkPreview(url),
    "config:get": () => config,
    "config:set": (patch: Partial<EmberConfig>) => {
      config = { ...config, ...patch, vaultPath: ROOT };
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
      if (patch.theme) syncStatusBar();
      return config;
    },
    "dialog:pickFolder": () => null,
    "shell:openVault": () => emit("toast", { text: "On Android your notes live inside the Ember app.", icon: "info" }),
    "shell:showFile": () => emit("toast", { text: "On Android your notes live inside the Ember app.", icon: "info" }),
    "shell:openExternal": (url: string) => /^https?:|^obsidian:/.test(url) && openUrl(url),
    "obsidian:open": () => openUrl("obsidian://open"),
    "mcp:status": () => mcpStatus(),
    "mcp:tunnel": () => mcpStatus(),
    "mcp:regenToken": () => mcpStatus(),
    "win:control": () => undefined,
    "app:version": () => __APP_VERSION__,
    "update:status": () => update,
    "update:check": () => checkUpdate(),
    "update:install": () => update.url && openUrl(update.url),
    "history:list": (p: string) => vault.history.list(vault.normalizeNotePath(p)),
    "history:read": (p: string, id: string) => vault.history.read(vault.normalizeNotePath(p), id),
    "history:diff": async (p: string, id: string) => {
      const cur = await vault.readNote(p);
      return diffLines(await vault.history.read(cur.path, id), cur.content);
    },
    "history:restore": async (p: string, id: string) => {
      const rel = vault.normalizeNotePath(p);
      return vault.writeNote(rel, await vault.history.read(rel, id), { snapshot: "always" });
    },
    "templates:list": () => listTemplates(vault),
    "templates:presets": () => BOARD_PRESETS,
    "templates:saveAs": async (p: string) => {
      const n = await vault.readNote(p);
      return (await vault.createNote(n.title, n.content, TEMPLATES_DIR)).path;
    },
    "daily:ensure": (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + (offset || 0));
      return ensureDaily(vault, d);
    },
    "daily:forDate": (iso: string) => ensureDaily(vault, new Date(`${iso}T12:00:00`)),
    "graph:get": () => linkGraph(vault),
    "due:list": () => scanDue(vault),
    "clip:url": (url: string) => clipUrl(vault, url),
    "roblox:asset": (id: string) => lookupAsset(id),
    "index:status": () => ({ running: false, done: 0, total: 0, indexed: 0 }),
    "index:run": () => undefined,
    "capture:save": (text: string) => (text.trim() ? appendToDaily(vault, text) : null),
    "capture:close": () => undefined,
    "capture:open": () => emit("toast", { text: "Quick capture is a desktop feature.", icon: "info" }),
    "capture:shortcut": () => ({ wanted: "", active: "" }),
    "export:save": (html: string, name: string, format: "pdf" | "html") => exportDoc(html, name, format),
  };

  const api: Record<string, unknown> = {};
  for (const [ch, fn] of Object.entries(handlers)) {
    api[ch] = async (...args: unknown[]) => (fn as (...a: unknown[]) => unknown)(...args);
  }
  const events: Record<string, string> = {
    onVaultChanged: "vault:changed",
    onMcpStatus: "mcp:status",
    onMcpActivity: "mcp:activity",
    onUpdateStatus: "update:status",
    onNavOpen: "nav:open",
    onToast: "toast",
    onIndexStatus: "index:status",
    onCaptureShow: "capture:show",
  };
  for (const [name, ev] of Object.entries(events)) api[name] = on(ev);
  api.platform = Capacitor.isNativePlatform() ? "android" : "web";
  api.pathForFile = () => "";
  api.fileUrl = fileUrl;
  (window as unknown as { ember: unknown }).ember = api;

  // Status bar icons follow light/dark; the app draws under the bar (safe-area padding in CSS).
  function syncStatusBar() {
    if (!Capacitor.isNativePlatform()) return;
    const light = config.theme === "light" || (config.theme === "system" && matchMedia("(prefers-color-scheme: light)").matches);
    void StatusBar.setStyle({ style: light ? Style.Light : Style.Dark }).catch(() => {});
  }
  if (Capacitor.isNativePlatform()) {
    void StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
    syncStatusBar();
  }

  // Android back button: close what's open, else go back, else leave the app.
  if (Capacitor.isNativePlatform()) {
    void CapApp.addListener("backButton", () => {
      if (document.querySelector(".scrim, .drawer-scrim, .menu")) {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        (document.querySelector(".drawer-scrim, .scrim") as HTMLElement | null)?.click();
        return;
      }
      const back = document.querySelector<HTMLButtonElement>('.topbar [title^="Back"]');
      if (back && !back.disabled) back.click();
      else void CapApp.minimizeApp();
    });
  }
  if (config.autoUpdate) setTimeout(() => void checkUpdate(), 6000);
}
