import { contextBridge, ipcRenderer, webUtils } from "electron";

const invoke = (channel: string) => (...args: unknown[]) => ipcRenderer.invoke(channel, ...args);

const on = (channel: string) => (cb: (payload: unknown) => void) => {
  const listener = (_e: unknown, payload: unknown) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

const channels = [
  "vault:info",
  "notes:list",
  "notes:read",
  "notes:write",
  "notes:create",
  "notes:delete",
  "notes:move",
  "notes:search",
  "notes:backlinks",
  "notes:resolve",
  "notes:setFrontmatter",
  "folders:list",
  "tags:index",
  "trash:list",
  "trash:restore",
  "trash:purge",
  "folders:create",
  "state:get",
  "state:pin",
  "state:touch",
  "att:save",
  "att:overwrite",
  "att:readText",
  "att:readBytes",
  "att:list",
  "media:tag",
  "media:index",
  "media:usage",
  "boards:list",
  "boards:get",
  "boards:create",
  "boards:addCard",
  "boards:moveCard",
  "boards:setColumns",
  "boards:removeCard",
  "wb:get",
  "wb:save",
  "link:preview",
  "config:get",
  "config:set",
  "dialog:pickFolder",
  "shell:openVault",
  "shell:showFile",
  "shell:openExternal",
  "obsidian:open",
  "mcp:status",
  "mcp:tunnel",
  "mcp:regenToken",
  "win:control",
  "app:version",
  "update:status",
  "update:check",
  "update:install",
  "history:list",
  "history:read",
  "history:diff",
  "history:restore",
  "templates:list",
  "templates:presets",
  "templates:saveAs",
  "daily:ensure",
  "daily:forDate",
  "graph:get",
  "due:list",
  "clip:url",
  "roblox:asset",
  "index:status",
  "index:run",
  "capture:save",
  "capture:close",
  "capture:open",
  "capture:shortcut",
  "export:save",
] as const;

const api: Record<string, unknown> = {};
for (const c of channels) api[c] = invoke(c);
api.onVaultChanged = on("vault:changed");
api.onMcpStatus = on("mcp:status");
api.onMcpActivity = on("mcp:activity");
api.onUpdateStatus = on("update:status");
api.onNavOpen = on("nav:open");
api.onToast = on("toast");
api.onIndexStatus = on("index:status");
api.onCaptureShow = on("capture:show");
api.platform = process.platform;
api.pathForFile = (f: File) => webUtils.getPathForFile(f);

contextBridge.exposeInMainWorld("ember", api);
