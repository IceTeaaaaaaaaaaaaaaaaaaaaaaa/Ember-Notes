// Typed wrapper around the preload bridge.
import type { TrashItem, NoteMeta, Note, SearchHit, AttachmentMeta, MediaInfo, Board, VaultState, Whiteboard, Canvas, CanvasNode, CanvasEdge, CanvasSide, BoardCard } from "../../core/vault";
import type { EmberConfig } from "../../core/config";
import type { TemplateDef, BoardPreset } from "../../core/templates";
import type { DueItem, GraphData } from "../../core/planner";
import type { HistoryEntry, DiffLine } from "../../core/history";

export type { TemplateDef, BoardPreset, DueItem, GraphData, HistoryEntry, DiffLine };
export type Template = TemplateDef & { path?: string };
export interface RobloxAsset {
  id: string;
  name: string;
  type: string;
  creator: string;
  description: string;
  thumb: string;
}
export interface IndexStatus {
  running: boolean;
  done: number;
  total: number;
  indexed: number;
}

export type { TrashItem, NoteMeta, Note, SearchHit, AttachmentMeta, MediaInfo, Board, VaultState, EmberConfig, Whiteboard, Canvas, CanvasNode, CanvasEdge, CanvasSide, BoardCard };

export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  image: string;
  siteName: string;
  favicon: string;
}

export interface McpStatus {
  http: { running: boolean; port: number; url: string; error: string };
  stdio: { command: string; args: string[]; env: Record<string, string>; script: string };
  tunnel: { state: "off" } | { state: "starting" } | { state: "on"; url: string; mcpUrl: string } | { state: "error"; error: string };
  cloudflaredFound: boolean;
  vaultPath: string;
}

export type UpdateState =
  | { state: "idle" | "checking" | "none" | "unsupported" }
  | { state: "available"; version: string; manual: boolean; url: string }
  | { state: "downloading"; version: string; percent: number }
  | { state: "ready"; version: string }
  | { state: "error"; error: string };

type Raw = Record<string, (...a: unknown[]) => Promise<unknown>> & {
  onVaultChanged: (cb: (p: { paths: string[] }) => void) => () => void;
  onMcpStatus: (cb: (s: McpStatus) => void) => () => void;
  onMcpActivity: (cb: (c: { kind: string; paths: string[] }) => void) => () => void;
  pathForFile: (f: File) => string;
  onUpdateStatus: (cb: (s: UpdateState) => void) => () => void;
  onNavOpen: (cb: (path: string) => void) => () => void;
  onToast: (cb: (t: { text: string; icon?: "ai" | "ok" | "err" | "info" }) => void) => () => void;
  onIndexStatus: (cb: (s: IndexStatus) => void) => () => void;
  onCaptureShow: (cb: () => void) => () => void;
};
const raw = (window as unknown as { ember: Raw }).ember;
const call = <T,>(ch: string, ...a: unknown[]) => raw[ch](...a) as Promise<T>;

export const api = {
  vaultInfo: () => call<{ root: string; name: string }>("vault:info"),
  listNotes: () => call<NoteMeta[]>("notes:list"),
  readNote: (p: string) => call<Note>("notes:read", p),
  writeNote: (p: string, content: string) => call<NoteMeta>("notes:write", p, content),
  createNote: (title: string, content = "", folder = "") => call<NoteMeta>("notes:create", title, content, folder),
  deleteNote: (p: string) => call<void>("notes:delete", p),
  moveNote: (from: string, to: string) => call<NoteMeta>("notes:move", from, to),
  search: (q: string) => call<SearchHit[]>("notes:search", q),
  backlinks: (p: string) => call<{ path: string; title: string; context: string }[]>("notes:backlinks", p),
  resolveLink: (t: string) => call<string | null>("notes:resolve", t),
  setFrontmatter: (p: string, patch: Record<string, unknown>) => call<NoteMeta>("notes:setFrontmatter", p, patch),
  listFolders: () => call<string[]>("folders:list"),
  tagIndex: () => call<{ tag: string; notes: { path: string; title: string }[] }[]>("tags:index"),
  listTrash: () => call<TrashItem[]>("trash:list"),
  restoreFromTrash: (name: string) => call<NoteMeta>("trash:restore", name),
  purgeTrash: (name?: string) => call<number>("trash:purge", name),
  createFolder: (p: string) => call<void>("folders:create", p),
  getState: () => call<VaultState>("state:get"),
  pin: (p: string, pinned: boolean) => call<VaultState>("state:pin", p, pinned),
  touch: (p: string) => call<VaultState>("state:touch", p),
  saveAttachment: (name: string, bytes: Uint8Array) => call<string>("att:save", name, bytes),
  overwriteAttachment: (p: string, bytes: Uint8Array) => call<void>("att:overwrite", p, bytes),
  readAttachmentBytes: (p: string) => call<Uint8Array>("att:readBytes", p),
  readAttachmentText: (p: string) => call<string>("att:readText", p),
  listAttachments: (kind?: AttachmentMeta["kind"]) => call<AttachmentMeta[]>("att:list", kind),
  tagMedia: (p: string, tags: string[] | undefined, description?: string) => call<MediaInfo>("media:tag", p, tags, description),
  mediaIndex: () => call<Record<string, MediaInfo>>("media:index"),
  mediaUsage: (p: string) => call<string[]>("media:usage", p),
  listBoards: () => call<{ name: string; path: string; columns: string[] }[]>("boards:list"),
  getBoard: (n: string) => call<Board>("boards:get", n),
  createBoard: (n: string, cols?: string[], cards?: string) => call<Board>("boards:create", n, cols, cards),
  addCard: (b: string, t: string, c?: string) => call<NoteMeta>("boards:addCard", b, t, c),
  moveCard: (note: string, b: string, c: string, i?: number) => call<Board>("boards:moveCard", note, b, c, i),
  setColumns: (b: string, cols: string[]) => call<Board>("boards:setColumns", b, cols),
  removeCard: (note: string) => call<void>("boards:removeCard", note),
  getWhiteboard: (b: string) => call<Whiteboard>("wb:get", b),
  saveWhiteboard: (b: string, canvas: Canvas) => call<void>("wb:save", b, canvas),
  linkPreview: (url: string) => call<LinkPreview>("link:preview", url),
  getConfig: () => call<EmberConfig>("config:get"),
  setConfig: (patch: Partial<EmberConfig>) => call<EmberConfig>("config:set", patch),
  pickFolder: () => call<string | null>("dialog:pickFolder"),
  openVaultFolder: () => call<void>("shell:openVault"),
  showFile: (p: string) => call<void>("shell:showFile", p),
  openExternal: (url: string) => call<void>("shell:openExternal", url),
  openInObsidian: (p?: string) => call<void>("obsidian:open", p),
  mcpStatus: () => call<McpStatus>("mcp:status"),
  setTunnel: (on: boolean) => call<McpStatus>("mcp:tunnel", on),
  regenToken: () => call<McpStatus>("mcp:regenToken"),
  windowControl: (a: "close" | "minimize" | "maximize") => call<void>("win:control", a),
  appVersion: () => call<string>("app:version"),
  updateStatus: () => call<UpdateState>("update:status"),
  checkForUpdates: () => call<void>("update:check"),
  installUpdate: () => call<void>("update:install"),
  historyList: (p: string) => call<HistoryEntry[]>("history:list", p),
  historyRead: (p: string, id: string) => call<string>("history:read", p, id),
  historyDiff: (p: string, id: string) => call<DiffLine[]>("history:diff", p, id),
  historyRestore: (p: string, id: string) => call<NoteMeta>("history:restore", p, id),
  listTemplates: () => call<Template[]>("templates:list"),
  boardPresets: () => call<BoardPreset[]>("templates:presets"),
  saveAsTemplate: (p: string) => call<string>("templates:saveAs", p),
  ensureDaily: (offsetDays = 0) => call<string>("daily:ensure", offsetDays),
  dailyFor: (iso: string) => call<string>("daily:forDate", iso),
  graph: () => call<GraphData>("graph:get"),
  dueList: () => call<DueItem[]>("due:list"),
  clipUrl: (url: string) => call<string>("clip:url", url),
  robloxAsset: (id: string) => call<RobloxAsset>("roblox:asset", id),
  indexStatus: () => call<IndexStatus>("index:status"),
  runIndex: () => call<void>("index:run"),
  captureSave: (text: string) => call<string | null>("capture:save", text),
  captureClose: () => call<void>("capture:close"),
  captureOpen: () => call<void>("capture:open"),
  captureShortcut: () => call<{ wanted: string; active: string }>("capture:shortcut"),
  exportDoc: (html: string, name: string, format: "pdf" | "html", landscape = false) => call<string | null>("export:save", html, name, format, landscape),
  onNavOpen: raw.onNavOpen,
  onToast: raw.onToast,
  onIndexStatus: raw.onIndexStatus,
  onCaptureShow: raw.onCaptureShow,
  onUpdateStatus: raw.onUpdateStatus,
  onVaultChanged: raw.onVaultChanged,
  onMcpStatus: raw.onMcpStatus,
  onMcpActivity: raw.onMcpActivity,
};

/** URL the renderer uses to display a vault file. */
export const vaultUrl = (rel: string) =>
  /^(https?:|data:|blob:|ember:|capacitor:)/.test(rel)
    ? rel
    : (raw as unknown as { fileUrl?: (r: string) => string }).fileUrl?.(rel) ?? `ember://vault/${rel.split("/").map(encodeURIComponent).join("/")}`;
