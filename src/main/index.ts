import { app, BrowserWindow, ipcMain, protocol, net, shell, dialog, nativeTheme, globalShortcut, Tray, Menu, Notification, nativeImage, screen } from "electron";
import { promises as fsp } from "node:fs";
import os from "node:os";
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
import { TextIndexer, IndexStatus } from "./indexer.js";
import { clipUrl } from "./clipper.js";
import { lookupAsset } from "./roblox.js";
import { listTemplates, ensureDaily, appendToDaily, scanDue, linkGraph, DueItem } from "../core/planner.js";
import { diffLines } from "../core/history.js";
import { TEMPLATES_DIR, BOARD_PRESETS } from "../core/templates.js";
import { appUserModelId, fixShortcuts } from "./winid";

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
const AUMID = appUserModelId("app.ember.notes");
if (process.platform === "win32") app.setAppUserModelId(AUMID);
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
const indexer = new TextIndexer(
  () => vault,
  (st: IndexStatus) => send("index:status", st),
);
let tray: Tray | null = null;
let captureWin: BrowserWindow | null = null;
let quitting = false;

function send(channel: string, payload: unknown) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// ---------- vault lifecycle ----------

async function openVault(p: string) {
  vault = new Vault(p);
  await vault.init();
  if (isEmptyVault(p)) await seedVault(vault);
  startWatcher();
  if (config.ocr) indexer.schedule(15000);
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
      if (rel.startsWith(path.join(".ember", "history")) || rel.endsWith("text-index.json") || rel.endsWith("reminders.json")) return true;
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
      if (config.ocr && paths.some((p) => /\.(png|jpe?g|webp|bmp|gif|pdf)$/i.test(p))) indexer.schedule();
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
  win.once("ready-to-show", () => {
    if (!process.argv.includes("--hidden")) win?.show();
  });
  win.on("close", (e) => {
    if (quitting || !config.trayOnClose || process.platform === "darwin") return;
    e.preventDefault();
    win?.hide();
    if (!trayHintShown) {
      trayHintShown = true;
      if (Notification.isSupported())
        new Notification({ title: "Ember is still running", body: "Reminders and Quick capture keep working. Quit from the tray icon.", silent: true }).show();
    }
  });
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
  handle("tags:index", () => vault.tagIndex());
  handle("trash:list", () => vault.listTrash());
  handle("trash:restore", (name: string) => vault.restoreFromTrash(name));
  handle("trash:purge", (name?: string) => vault.purgeTrash(name));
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
  handle("boards:create", (n: string, cols?: string[], cards?: string) => vault.createBoard(n, cols, cards));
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
    if (patch.quickCapture !== undefined || patch.captureShortcut) registerShortcut();
    if (patch.ocr) indexer.schedule(500);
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
  handle("history:list", (p: string) => vault.history.list(vault.normalizeNotePath(p)));
  handle("history:read", (p: string, id: string) => vault.history.read(vault.normalizeNotePath(p), id));
  handle("history:diff", async (p: string, id: string) => {
    const cur = await vault.readNote(p);
    return diffLines(await vault.history.read(cur.path, id), cur.content);
  });
  handle("history:restore", async (p: string, id: string) => {
    const rel = vault.normalizeNotePath(p);
    return vault.writeNote(rel, await vault.history.read(rel, id), { snapshot: "always" });
  });
  handle("templates:list", () => listTemplates(vault));
  handle("templates:presets", () => BOARD_PRESETS);
  handle("templates:saveAs", async (p: string) => {
    const n = await vault.readNote(p);
    const meta = await vault.createNote(n.title, n.content, TEMPLATES_DIR);
    return meta.path;
  });
  handle("daily:ensure", (offsetDays: number) => {
    const d = new Date();
    d.setDate(d.getDate() + (offsetDays || 0));
    return ensureDaily(vault, d);
  });
  handle("daily:forDate", (iso: string) => ensureDaily(vault, new Date(`${iso}T12:00:00`)));
  handle("graph:get", () => linkGraph(vault));
  handle("due:list", () => scanDue(vault));
  handle("clip:url", (url: string) => clipUrl(vault, url));
  handle("roblox:asset", (id: string) => lookupAsset(id));
  handle("index:status", () => indexer.status);
  handle("index:run", () => {
    indexer.schedule(10);
  });
  handle("capture:save", async (text: string) => {
    if (!text.trim()) return null;
    const p = await appendToDaily(vault, text);
    captureWin?.hide();
    return p;
  });
  handle("capture:close", () => captureWin?.hide());
  handle("capture:open", () => showCapture());
  handle("capture:shortcut", () => ({ wanted: config.quickCapture ? config.captureShortcut : "", active: activeShortcut }));
  handle("export:save", (html: string, name: string, format: "pdf" | "html", landscape?: boolean) => exportDoc(html, name, format, !!landscape));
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
  app.on("second-instance", (_e, argv) => {
    const link = argv.find((a) => a.startsWith(`${DEEP_LINK}://`));
    if (link) return void handleDeepLink(link);
    showMain();
  });
  app.on("open-url", (e, url) => {
    e.preventDefault();
    void app.whenReady().then(() => handleDeepLink(url));
  });
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("activate", () => showMain());

  app.whenReady().then(async () => {
    fixShortcuts(AUMID);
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
    createTray();
    registerShortcut();
    registerDeepLinks();
    startReminders();
    const link = process.argv.find((a) => a.startsWith(`${DEEP_LINK}://`));
    if (link) win?.webContents.once("did-finish-load", () => void handleDeepLink(link));
  });

  app.on("will-quit", () => globalShortcut.unregisterAll());
  app.on("window-all-closed", () => {
    tunnel.stop();
    void httpHandle?.close();
    void watcher?.close();
    app.quit();
  });
}

// ---------- tray, quick capture, reminders, deep links, export ----------

let trayHintShown = false;
const DEEP_LINK = "ember-notes";

function showMain() {
  if (!win || win.isDestroyed()) createWindow();
  if (win!.isMinimized()) win!.restore();
  win!.show();
  win!.focus();
}

/** Opens a note in the main window (from a notification, the tray or a deep link). */
function openInApp(notePath: string) {
  showMain();
  send("nav:open", notePath);
}

function trayIcon() {
  const img = nativeImage.createFromPath(path.join(here, "../../resources/icon.png"));
  return img.resize({ width: process.platform === "darwin" ? 18 : 16, height: process.platform === "darwin" ? 18 : 16 });
}

function createTray() {
  if (process.platform === "darwin" || tray) return;
  tray = new Tray(trayIcon());
  tray.setToolTip("Ember");
  const menu = Menu.buildFromTemplate([
    { label: "Open Ember", click: showMain },
    { label: "Quick capture", click: showCapture },
    { label: "Today's note", click: async () => openInApp(await ensureDaily(vault)) },
    { type: "separator" },
    {
      label: "Quit Ember",
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on("click", showMain);
}

/** The shortcut Quick capture really got ("" when off or none was free). */
let activeShortcut = "";
const SHORTCUT_CHOICES = ["CommandOrControl+Shift+Space", "CommandOrControl+Alt+N", "Alt+Shift+Space", "CommandOrControl+Alt+Space"];
function registerShortcut() {
  globalShortcut.unregisterAll();
  activeShortcut = "";
  if (!config.quickCapture) return;
  // Another app may already own the chosen keys; fall back to the next free one.
  for (const k of [config.captureShortcut, ...SHORTCUT_CHOICES.filter((x) => x !== config.captureShortcut)]) {
    try {
      if (globalShortcut.register(k, showCapture)) {
        activeShortcut = k;
        break;
      }
    } catch {
      /* invalid accelerator */
    }
  }
}

function showCapture() {
  if (!captureWin || captureWin.isDestroyed()) {
    captureWin = new BrowserWindow({
      width: 620,
      height: 190,
      frame: false,
      transparent: true,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      backgroundColor: "#00000000",
      webPreferences: { preload: path.join(here, "../preload/index.cjs"), sandbox: true, contextIsolation: true, spellcheck: true },
    });
    captureWin.on("blur", () => captureWin?.hide());
    if (process.env.ELECTRON_RENDERER_URL) void captureWin.loadURL(process.env.ELECTRON_RENDERER_URL + "#capture");
    else void captureWin.loadFile(path.join(here, "../renderer/index.html"), { hash: "capture" });
  }
  const cursor = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(cursor).workArea;
  captureWin.setBounds({ x: Math.round(area.x + (area.width - 620) / 2), y: Math.round(area.y + area.height * 0.22), width: 620, height: 190 });
  const reveal = () => {
    captureWin!.show();
    captureWin!.focus();
    captureWin!.webContents.send("capture:show", null);
  };
  if (captureWin.webContents.isLoading()) captureWin.webContents.once("did-finish-load", reveal);
  else reveal();
}

// Reminders: due checklist items and cards become notifications.
const remindersFile = () => vault.abs(".ember/reminders.json");
async function checkReminders() {
  if (!config.reminders || !Notification.isSupported()) return;
  let sent: Record<string, number> = {};
  try {
    sent = JSON.parse(await fsp.readFile(remindersFile(), "utf8"));
  } catch {
    /* none yet */
  }
  const now = Date.now();
  let items: DueItem[] = [];
  try {
    items = await scanDue(vault);
  } catch {
    return;
  }
  let changed = false;
  for (const it of items) {
    const at = new Date(`${it.date}T${it.time ?? "09:00"}:00`).getTime();
    if (isNaN(at) || at > now || now - at > 36 * 3600 * 1000) continue;
    const key = `${it.path}|${it.text}|${it.date}|${it.time ?? ""}`;
    if (sent[key]) continue;
    sent[key] = now;
    changed = true;
    const n = new Notification({
      title: it.time ? `⏰ ${it.text}` : `Due today: ${it.text}`,
      body: it.kind === "task" ? `In “${it.title}”` : "Open the card in Ember",
    });
    n.on("click", () => openInApp(it.path));
    n.show();
  }
  // Forget old entries.
  for (const [k, t] of Object.entries(sent)) if (now - t > 14 * 86400000) (delete sent[k], (changed = true));
  if (changed) {
    await fsp.mkdir(path.dirname(remindersFile()), { recursive: true }).catch(() => {});
    await fsp.writeFile(remindersFile(), JSON.stringify(sent), "utf8").catch(() => {});
  }
}
function startReminders() {
  setTimeout(() => void checkReminders(), 8000);
  setInterval(() => void checkReminders(), 30_000);
}

// ember-notes://clip?url=… (from the browser bookmarklet) and ember-notes://open?path=…
function registerDeepLinks() {
  if (process.env.EMBER_CONFIG_DIR) return; // tests and second profiles leave the system alone
  if (process.defaultApp && process.argv[1]) app.setAsDefaultProtocolClient(DEEP_LINK, process.execPath, [path.resolve(process.argv[1])]);
  else app.setAsDefaultProtocolClient(DEEP_LINK);
}

async function handleDeepLink(link: string) {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return;
  }
  const action = (u.hostname || u.pathname.replace(/^\/+/, "")).toLowerCase();
  if (action === "clip") {
    const target = u.searchParams.get("url");
    if (!target) return showMain();
    showMain();
    send("toast", { text: "Clipping the page…", icon: "info" });
    try {
      openInApp(await clipUrl(vault, target));
      send("toast", { text: "Page saved to Clippings", icon: "ok" });
    } catch (e) {
      send("toast", { text: `Couldn't clip that page: ${e instanceof Error ? e.message : e}`, icon: "err" });
    }
  } else if (action === "open") {
    const p = u.searchParams.get("path");
    if (p) openInApp(p);
    else showMain();
  } else if (action === "capture") showCapture();
  else showMain();
}

// Export: the renderer builds a standalone HTML page; save it, or print it to PDF.
async function exportDoc(html: string, name: string, format: "pdf" | "html", landscape: boolean) {
  const safe = name.replace(/[\\/:*?"<>|]/g, " ").trim() || "Export";
  const r = await dialog.showSaveDialog(win!, {
    title: format === "pdf" ? "Export as PDF" : "Export as web page",
    defaultPath: path.join(app.getPath("documents"), `${safe}.${format}`),
    filters: format === "pdf" ? [{ name: "PDF", extensions: ["pdf"] }] : [{ name: "Web page", extensions: ["html"] }],
  });
  if (r.canceled || !r.filePath) return null;
  if (format === "html") {
    await fsp.writeFile(r.filePath, html, "utf8");
  } else {
    const tmp = path.join(os.tmpdir(), `ember-export-${Date.now()}.html`);
    await fsp.writeFile(tmp, html, "utf8");
    const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
    try {
      await pw.loadFile(tmp);
      const pdf = await pw.webContents.printToPDF({ printBackground: true, landscape, pageSize: "A4", margins: { top: 0, bottom: 0, left: 0, right: 0 } });
      await fsp.writeFile(r.filePath, pdf);
    } finally {
      pw.destroy();
      void fsp.rm(tmp, { force: true });
    }
  }
  shell.showItemInFolder(r.filePath);
  return r.filePath;
}
