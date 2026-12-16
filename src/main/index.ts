import { app, BrowserWindow, ipcMain, protocol, net, shell, dialog, nativeTheme } from "electron";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import chokidar, { FSWatcher } from "chokidar";
import { Vault, mimeFor, Canvas } from "../core/vault.js";
import { EmberConfig, loadConfigSync, saveConfig, newToken } from "../core/config.js";
import { startMcpHttp, HttpHandle } from "../core/mcpHttp.js";
import { Tunnel, TunnelState, findCloudflared } from "./tunnel.js";
import { seedVault } from "./seed.js";
import { fetchLinkPreview } from "./linkPreview.js";
import { Updater } from "./updater.js";

/** Download page for new versions, from package.json's "repository". */
function releasesUrl(): string {
  try {
    const pkg = JSON.parse(readFileSync(path.join(app.getAppPath(), "package.json"), "utf8"));
    const url = String(pkg.repository?.url ?? pkg.repository ?? "");
    const m = url.match(/github\.com[/:]([^/]+)\/([^/.]+)/);
    if (m) return `https://github.com/${m[1]}/${m[2]}/releases/latest`;
  } catch {
    /* fall through */
  }
  return "https://github.com";
}
const RELEASES_URL = releasesUrl();

const here = path.dirname(fileURLToPath(import.meta.url));

app.setName("Ember");
// Own taskbar identity on Windows (grouping, pinning, notifications) instead of the generic Electron one.
if (process.platform === "win32") app.setAppUserModelId("app.ember.notes");
// A separate config dir (tests, second profile) gets its own Chromium profile and single-instance lock.
if (process.env.EMBER_CONFIG_DIR) app.setPath("userData", path.join(process.env.EMBER_CONFIG_DIR, "chromium"));
nativeTheme.themeSource = "dark";

protocol.registerSchemesAsPrivileged([
  { scheme: "ember", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true, corsEnabled: true } },
]);

let win: BrowserWindow | null = null;
let config: EmberConfig = loadConfigSync();
let vault = new Vault(config.vaultPath);
let watcher: FSWatcher | null = null;
let httpHandle: HttpHandle | null = null;
let httpError = "";
const tunnel = new Tunnel((_s: TunnelState) => {
  send("mcp:status", mcpStatus());
});

const updater = new Updater((u) => send("update:status", u), RELEASES_URL);

function send(channel: string, payload: unknown) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// ---------- vault lifecycle ----------

async function openVault(p: string) {
  vault = new Vault(p);
  await vault.init();
  if (isEmptyVault(p)) await seedVault(vault);
  startWatcher();
}

function isEmptyVault(p: string) {
  try {
    return readdirSync(p).filter((n) => !n.startsWith(".") && n !== "attachments").length === 0;
  } catch {
    return true;
  }
}

function startWatcher() {
  void watcher?.close();
  let pending = new Set<string>();
  let timer: NodeJS.Timeout | null = null;
  watcher = chokidar.watch(vault.root, {
    ignoreInitial: true,
    ignored: (p: string) => {
      const rel = path.relative(vault.root, p);
      if (!rel) return false;
      if (p.endsWith(".ember-tmp")) return true;
      // Watch .ember/ (media tags written by agents) but not .obsidian/.trash/.git etc.
      return rel.split(path.sep).some((seg) => seg.startsWith(".") && seg !== ".ember") || rel.includes("node_modules");
    },
    awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 40 },
  });
  const queue = (p: string) => {
    pending.add(vault.rel(p));
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const paths = [...pending];
      pending = new Set();
      vault.invalidate();
      send("vault:changed", { paths });
    }, 150);
  };
  watcher.on("add", queue).on("change", queue).on("unlink", queue).on("addDir", queue).on("unlinkDir", queue);
}

// ---------- MCP over HTTP + tunnel ----------

const stdioScript = () => path.join(here, "mcp-stdio.js");

/** How an MCP client should launch the standalone server. The installed app runs it with its own
 *  bundled Node (ELECTRON_RUN_AS_NODE), so no separate Node install is needed. */
function stdioLaunch() {
  if (app.isPackaged) return { command: process.execPath, args: [stdioScript()], env: { ELECTRON_RUN_AS_NODE: "1" } as Record<string, string>, script: stdioScript() };
  return { command: "node", args: [stdioScript()], env: {} as Record<string, string>, script: stdioScript() };
}

function mcpStatus() {
  return {
    http: { running: !!httpHandle, port: httpHandle?.port ?? config.httpPort, url: httpHandle ? `http://127.0.0.1:${httpHandle.port}/mcp/${config.token}` : "", error: httpError },
    stdio: stdioLaunch(),
    tunnel: tunnel.status.state === "on" ? { ...tunnel.status, mcpUrl: `${tunnel.status.url}/mcp/${config.token}` } : tunnel.status,
    cloudflaredFound: !!findCloudflared(config.cloudflaredPath),
    vaultPath: vault.root,
  };
}

async function restartHttp() {
  await httpHandle?.close().catch(() => {});
  httpHandle = null;
  httpError = "";
  if (!config.httpEnabled) return;
  try {
    httpHandle = await startMcpHttp(() => vault, config.httpPort, config.token, {
      onChange: (c) => send("mcp:activity", c),
    });
  } catch (e) {
    httpError = e instanceof Error ? e.message : String(e);
  }
}

// ---------- window ----------

/** Height of the top bar; the native window buttons sit inside it. */
const TOP_BAR = 44;

/** Window frame colors for the current light/dark mode. */
function frameColors() {
  const light = nativeTheme.shouldUseDarkColors === false;
  return { background: light ? "#ececf0" : "#08080a", symbols: light ? "#1d1d1f" : "#e6e6ea" };
}

function applyFrameTheme() {
  if (!win) return;
  const c = frameColors();
  win.setBackgroundColor(c.background);
  if (process.platform !== "darwin") win.setTitleBarOverlay({ color: "#00000000", symbolColor: c.symbols, height: TOP_BAR });
}

nativeTheme.on("updated", applyFrameTheme);

function createWindow() {
  nativeTheme.themeSource = config.theme;
  win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 880,
    minHeight: 560,
    show: false,
    // Frameless; the system's own window buttons sit in Ember's top bar
    // (Windows: minimize / maximize / close at the right; macOS: its usual buttons at the left).
    titleBarStyle: "hidden",
    backgroundColor: frameColors().background,
    ...(process.platform === "darwin"
      ? { trafficLightPosition: { x: 16, y: 15 } }
      : { titleBarOverlay: { color: "#00000000", symbolColor: frameColors().symbols, height: TOP_BAR } }),
    icon: path.join(here, "../../resources/icon.png"),
    webPreferences: {
      preload: path.join(here, "../preload/index.cjs"),
      sandbox: true,
      contextIsolation: true,
      plugins: true, // Chromium PDF viewer for PDF blocks
      spellcheck: true,
    },
  });
  win.once("ready-to-show", () => win?.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith("http://localhost") && !url.startsWith("file:")) {
      e.preventDefault();
      if (/^https?:/.test(url)) void shell.openExternal(url);
    }
  });
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(path.join(here, "../renderer/index.html"));
}

// ---------- IPC ----------

type Handler = (...args: never[]) => unknown;
function handle(channel: string, fn: Handler) {
  ipcMain.handle(channel, async (_e, ...args) => (fn as (...a: unknown[]) => unknown)(...args));
}

function registerIpc() {
  handle("vault:info", () => ({ root: vault.root, name: path.basename(vault.root) }));
  handle("notes:list", () => vault.listNotes());
  handle("notes:read", (p: string) => vault.readNote(p));
  handle("notes:write", (p: string, content: string) => vault.writeNote(p, content));
  handle("notes:create", (title: string, content: string, folder: string) => vault.createNote(title, content, folder));
  handle("notes:delete", (p: string) => vault.deleteNote(p));
  handle("notes:move", (from: string, to: string) => vault.moveNote(from, to));
  handle("notes:search", (q: string) => vault.search(q, 30));
  handle("notes:backlinks", (p: string) => vault.backlinks(p));
  handle("notes:resolve", (t: string) => vault.resolveLink(t));
  handle("notes:setFrontmatter", (p: string, patch: Record<string, unknown>) => vault.setFrontmatter(p, patch));
  handle("folders:list", () => vault.listFolders());
  handle("folders:create", async (p: string) => {
    const { mkdir } = await import("node:fs/promises");
    await mkdir(vault.abs(p), { recursive: true });
  });
  handle("state:get", () => vault.getState());
  handle("state:pin", (p: string, pinned: boolean) => vault.setPinned(p, pinned));
  handle("state:touch", (p: string) => vault.touchRecent(p));
  handle("att:save", (name: string, bytes: Uint8Array) => vault.saveAttachment(name, Buffer.from(bytes)));
  handle("att:overwrite", (p: string, bytes: Uint8Array) => vault.overwriteAttachment(p, Buffer.from(bytes)));
  handle("att:readBytes", async (p: string) => new Uint8Array(await vault.readFileBytes(p)));
  handle("att:readText", async (p: string) => (await vault.readFileBytes(p)).toString("utf8"));
  handle("att:list", (kind?: string) => vault.listAttachments(kind as never));
  handle("media:tag", (p: string, tags: string[] | undefined, description?: string) => vault.tagMedia(p, tags, description));
  handle("media:index", () => vault.getMediaIndex());
  handle("media:usage", (p: string) => vault.attachmentUsage(p));
  handle("boards:list", () => vault.listBoards());
  handle("boards:get", (n: string) => vault.getBoard(n));
  handle("boards:create", (n: string, cols?: string[]) => vault.createBoard(n, cols));
  handle("boards:addCard", (b: string, t: string, c?: string) => vault.addCard(b, t, c));
  handle("boards:moveCard", (note: string, b: string, c: string, i?: number) => vault.moveCard(note, b, c, i));
  handle("boards:setColumns", (b: string, cols: string[]) => vault.setBoardColumns(b, cols));
  handle("boards:removeCard", (note: string) => vault.removeCard(note));
  handle("wb:get", (b: string) => vault.getWhiteboard(b));
  handle("wb:save", (b: string, canvas: Canvas) => vault.saveWhiteboard(b, canvas));
  handle("link:preview", (url: string) => fetchLinkPreview(url));
  handle("config:get", () => config);
  handle("config:set", async (patch: Partial<EmberConfig>) => {
    const prev = config;
    config = { ...config, ...patch };
    await saveConfig(config);
    if (patch.theme && patch.theme !== prev.theme) nativeTheme.themeSource = config.theme;
    if (patch.vaultPath && patch.vaultPath !== prev.vaultPath) await openVault(config.vaultPath);
    if (patch.httpEnabled !== undefined || (patch.httpPort && patch.httpPort !== prev.httpPort) || patch.token) await restartHttp();
    send("mcp:status", mcpStatus());
    return config;
  });
  handle("dialog:pickFolder", async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ["openDirectory", "createDirectory"], title: "Choose a vault folder" });
    return r.canceled ? null : r.filePaths[0];
  });
  handle("shell:openVault", () => shell.openPath(vault.root));
  handle("shell:showFile", (p: string) => shell.showItemInFolder(vault.abs(p)));
  handle("shell:openExternal", (url: string) => /^https?:|^obsidian:/.test(url) && shell.openExternal(url));
  handle("obsidian:open", (p?: string) =>
    shell.openExternal(`obsidian://open?path=${encodeURIComponent(p ? vault.abs(p) : vault.root)}`),
  );
  handle("mcp:status", () => mcpStatus());
  handle("win:control", (action: "close" | "minimize" | "maximize") => {
    if (!win) return;
    if (action === "close") win.close();
    else if (action === "minimize") win.minimize();
    else if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  handle("app:version", () => app.getVersion());
  handle("update:status", () => updater.status);
  handle("update:check", () => updater.check());
  handle("update:install", () => updater.install());
  handle("mcp:tunnel", (on: boolean) => {
    if (on) {
      if (!httpHandle) return mcpStatus();
      tunnel.start(httpHandle.port, config.cloudflaredPath);
    } else tunnel.stop();
    return mcpStatus();
  });
  handle("mcp:regenToken", async () => {
    tunnel.stop();
    config = { ...config, token: newToken() };
    await saveConfig(config);
    await restartHttp();
    return mcpStatus();
  });
}

// ---------- startup ----------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    // ember://vault/<path> serves vault files (images, PDFs, media) to the renderer.
    protocol.handle("ember", async (req) => {
      const url = new URL(req.url);
      const rel = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
      try {
        const full = vault.abs(rel);
        if (!existsSync(full)) return new Response("Not found", { status: 404 });
        const res = await net.fetch(pathToFileURL(full).toString(), { headers: req.headers });
        const headers = new Headers(res.headers);
        // Files change in place (image edits, agents), so never cache; CORS lets the image editor read pixels.
        headers.set("cache-control", "no-store");
        headers.set("access-control-allow-origin", "*");
        if (!headers.get("content-type")) headers.set("content-type", mimeFor(full));
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
      } catch {
        return new Response("Forbidden", { status: 403 });
      }
    });
    await saveConfig(config); // persist the generated token on first run
    await openVault(config.vaultPath);
    registerIpc();
    await restartHttp();
    createWindow();
    updater.schedule(() => config.autoUpdate);
  });

  app.on("window-all-closed", () => {
    tunnel.stop();
    void httpHandle?.close();
    void watcher?.close();
    app.quit();
  });
}
