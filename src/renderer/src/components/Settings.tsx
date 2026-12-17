import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Copy, Check, Bot, Globe, Terminal, FolderOpen, ExternalLink, RefreshCw, Sparkles, ShieldAlert, Archive, Download, Keyboard, X, Palette, Moon, Sun, Monitor, Plus, Zap, ScanText } from "lucide-react";
import type { IndexStatus } from "../api";
import { useStore } from "../store";
import { api } from "../api";
import { Logo } from "./Logo";
import { useUpdate } from "../lib/useUpdate";
import { MOD, isMac } from "../lib/platform";
import { ACCENTS, accentColor, isLight, ThemeMode } from "../lib/theme";
import { SCENES, seasonFor, sceneInfo } from "../lib/scenes";

function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string; icon?: React.ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg-inline">
      {options.map((o) => (
        <button key={o.id} className={value === o.id ? "on" : ""} onClick={() => onChange(o.id)}>
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Appearance() {
  const s = useStore();
  const c = s.config;
  if (!c) return null;
  const light = isLight(c.theme);
  const custom = !ACCENTS.some((a) => a.id === c.accent);
  return (
    <>
      <div className="card">
        <h5>Theme</h5>
        <div className="theme-cards">
          {(
            [
              ["dark", "Dark", <Moon key="m" size={14} />],
              ["light", "Light", <Sun key="s" size={14} />],
              ["system", "Auto", <Monitor key="a" size={14} />],
            ] as [ThemeMode, string, React.ReactNode][]
          ).map(([id, label, icon]) => (
            <button key={id} className={`theme-card ${c.theme === id ? "on" : ""}`} onClick={() => s.setConfig({ theme: id })}>
              <span className={`theme-preview ${id}`}>
                <i />
                <i />
                <b style={{ background: accentColor(c.accent, id === "light") }} />
              </span>
              <span className="theme-label">
                {icon}
                {label}
              </span>
            </button>
          ))}
        </div>
        <p style={{ margin: "10px 0 0" }}>Auto follows Windows' light or dark setting.</p>
      </div>

      <div className="card">
        <h5>Background theme</h5>
        <p style={{ margin: "0 0 12px" }}>The scene behind the glass. Auto follows the real season: snow in winter, blossoms in spring, sun in summer, leaves in autumn and bats around Halloween.</p>
        <div className="scene-grid">
          {[{ id: "auto", name: `Auto · ${sceneInfo(seasonFor()).name}`, preview: sceneInfo(seasonFor()).preview, blurb: "Changes with the season" }, ...SCENES].map((sc) => (
            <button key={sc.id} className={`scene-tile ${(c.scene || "auto") === sc.id ? "on" : ""}`} title={sc.blurb} onClick={() => s.setConfig({ scene: sc.id })}>
              <span className="scene-prev" style={{ background: sc.preview }}>
                {sc.id === "auto" && <span className="scene-auto">AUTO</span>}
              </span>
              <span className="scene-name">{sc.name}</span>
            </button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 16 }}>
          <div style={{ flex: 1 }}>
            <h5>Glow</h5>
            <p style={{ margin: 0 }}>How bright the background light is.</p>
          </div>
          <Seg
            value={c.glow ?? "normal"}
            onChange={(v) => s.setConfig({ glow: v })}
            options={[
              { id: "soft", label: "Soft" },
              { id: "normal", label: "Normal" },
              { id: "strong", label: "Strong" },
            ]}
          />
        </div>
      </div>

      <div className="card">
        <h5>Accent color</h5>
        <div className="swatches">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              className={`swatch ${c.accent === a.id ? "on" : ""}`}
              title={a.name}
              style={{ background: light ? a.light : a.dark }}
              onClick={() => s.setConfig({ accent: a.id })}
            />
          ))}
          <label className={`swatch custom ${custom ? "on" : ""}`} title="Custom color" style={custom ? { background: c.accent } : undefined}>
            {!custom && <Plus size={14} />}
            <input type="color" value={custom ? c.accent : accentColor(c.accent, light)} onChange={(e) => s.setConfig({ accent: e.target.value })} />
          </label>
        </div>
        <p style={{ margin: "10px 0 0" }}>Used for buttons, selection, links, icons and the background glow.</p>
      </div>

      <div className="card">
        <div className="row">
          <div style={{ flex: 1 }}>
            <h5>Text size</h5>
            <p style={{ margin: 0 }}>Size of the text in notes.</p>
          </div>
          <Seg
            value={c.editorSize}
            onChange={(v) => s.setConfig({ editorSize: v })}
            options={[
              { id: "small", label: "Small" },
              { id: "medium", label: "Medium" },
              { id: "large", label: "Large" },
            ]}
          />
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <div style={{ flex: 1 }}>
            <h5>Page width</h5>
            <p style={{ margin: 0 }}>How wide notes are on screen.</p>
          </div>
          <Seg
            value={c.editorWidth}
            onChange={(v) => s.setConfig({ editorWidth: v })}
            options={[
              { id: "narrow", label: "Narrow" },
              { id: "normal", label: "Normal" },
              { id: "wide", label: "Wide" },
            ]}
          />
        </div>
      </div>
    </>
  );
}

function CopyBox({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="code-copy">
      {text}
      <button
        className="icon-btn sm"
        title="Copy"
        onClick={() => {
          void navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        }}
      >
        {done ? <Check size={14} color="var(--ok)" /> : <Copy size={14} />}
      </button>
    </div>
  );
}

function Switch({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button className={`switch ${on ? "on" : ""}`} disabled={disabled} onClick={() => onChange(!on)} style={{ opacity: disabled ? 0.4 : 1 }}>
      <motion.span className="knob" layout transition={{ type: "spring", stiffness: 600, damping: 32 }} />
    </button>
  );
}

const CLIP_BOOKMARKLET = "javascript:location.href='ember-notes://clip?url='+encodeURIComponent(location.href)";
const SHORTCUTS = ["CommandOrControl+Shift+Space", "CommandOrControl+Alt+N", "Alt+Shift+Space", "CommandOrControl+Alt+Space"];
const prettyKey = (k: string) => k.replace("CommandOrControl", isMac ? "⌘" : "Ctrl").replace(/\+/g, isMac ? "" : "+");

function CaptureTab() {
  const s = useStore();
  const c = s.config;
  const [keys, setKeys] = useState<{ wanted: string; active: string } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => void api.captureShortcut().then(setKeys), 150);
    return () => clearTimeout(t);
  }, [c?.captureShortcut, c?.quickCapture]);
  if (!c) return null;
  return (
    <>
      <div className="card">
        <div className="row">
          <div style={{ flex: 1 }}>
            <h5>Quick capture</h5>
            <p style={{ margin: 0 }}>Press the shortcut anywhere, even with Ember in the tray. What you type is added to today's daily note with the time.</p>
          </div>
          <Switch on={c.quickCapture} onChange={(v) => s.setConfig({ quickCapture: v })} />
        </div>
        {c.quickCapture && (
          <div className="row" style={{ marginTop: 10 }}>
            <span style={{ flex: 1 }}>Shortcut</span>
            <Seg value={c.captureShortcut} options={SHORTCUTS.map((k) => ({ id: k, label: prettyKey(k) }))} onChange={(v) => s.setConfig({ captureShortcut: v })} />
          </div>
        )}
        {c.quickCapture && keys && keys.active !== keys.wanted && (
          <p className="hint" style={{ margin: "8px 0 0", color: "var(--danger)" }}>
            {prettyKey(keys.wanted)} is already used by another app
            {keys.active ? `, so Quick capture is on ${prettyKey(keys.active)} for now.` : " and no other choice was free."}
          </p>
        )}
      </div>
      {!isMac && (
        <div className="card">
          <div className="row">
            <div style={{ flex: 1 }}>
              <h5>Keep running in the tray</h5>
              <p style={{ margin: 0 }}>Closing the window keeps Ember in the system tray so reminders and Quick capture still work. Quit from the tray icon.</p>
            </div>
            <Switch on={c.trayOnClose} onChange={(v) => s.setConfig({ trayOnClose: v })} />
          </div>
        </div>
      )}
      <div className="card">
        <div className="row">
          <div style={{ flex: 1 }}>
            <h5>Reminders</h5>
            <p style={{ margin: 0 }}>
              A notification for checklist items with a date (<code>📅 2026-12-20</code>, at 9:00) or a time (<code>⏰ 14:30</code>), and for cards with a due date. Add them
              with <code>/due</code> or <code>/reminder</code>.
            </p>
          </div>
          <Switch on={c.reminders} onChange={(v) => s.setConfig({ reminders: v })} />
        </div>
      </div>
    </>
  );
}

function WebSearchTab() {
  const s = useStore();
  const c = s.config;
  const [st, setSt] = useState<IndexStatus | null>(null);
  useEffect(() => {
    void api.indexStatus().then(setSt);
    return api.onIndexStatus(setSt);
  }, []);
  if (!c) return null;
  return (
    <>
      <div className="card">
        <div className="row">
          <div style={{ flex: 1 }}>
            <h5>Search text inside images and PDFs</h5>
            <p style={{ margin: 0 }}>
              Ember reads screenshots, photos and PDFs on this computer (nothing is uploaded), so search finds a photographed receipt or a line in a PDF.
            </p>
          </div>
          <Switch on={c.ocr} onChange={(v) => s.setConfig({ ocr: v })} />
        </div>
        {c.ocr && st && (
          <div className="row" style={{ marginTop: 10 }}>
            <ScanText size={15} />
            <span style={{ flex: 1 }}>
              {st.running ? `Reading files… ${st.done} of ${st.total}` : `${st.indexed} file${st.indexed === 1 ? "" : "s"} with searchable text`}
            </span>
            <button className="btn" disabled={st.running} onClick={() => api.runIndex()}>
              <RefreshCw size={13} /> Check for new files
            </button>
          </div>
        )}
      </div>
      <div className="card">
        <h5>Web clipper</h5>
        <p>
          Paste a link into search (<span className="keycap">{MOD}K</span>) and choose <b>Clip this page</b>, or add a button to your browser: make a new bookmark and use this as its
          address. Clicking it on any page saves the article to <b>Clippings</b>, with its images.
        </p>
        <div className="row">
          <code className="mono-box" style={{ flex: 1 }}>
            {CLIP_BOOKMARKLET}
          </code>
          <button
            className="btn"
            onClick={() => {
              void navigator.clipboard.writeText(CLIP_BOOKMARKLET);
              s.toast("Copied the bookmark address", "ok");
            }}
          >
            <Copy size={13} /> Copy
          </button>
        </div>
        <p className="hint" style={{ marginTop: 8 }}>
          The first time, your browser asks whether to open Ember. Works with the installed app.
        </p>
      </div>
    </>
  );
}

const TABS = [
  { id: "Appearance", icon: Palette },
  { id: "Capture", icon: Zap },
  { id: "Web & search", icon: Globe },
  { id: "Connect AI", icon: Bot },
  { id: "Vault", icon: Archive },
  { id: "Updates", icon: Download },
  { id: "Shortcuts", icon: Keyboard },
] as const;
type Tab = (typeof TABS)[number]["id"];

export function Settings() {
  const s = useStore();
  const tab = (TABS.some((t) => t.id === s.settingsTab) ? s.settingsTab : "Appearance") as Tab;
  const setTab = (t: Tab) => s.openSettings(t);
  const [version, setVersion] = useState("");
  const update = useUpdate();
  useEffect(() => void api.appVersion().then(setVersion), []);
  useEffect(() => {
    if (!s.settingsOpen) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && s.setSettingsOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [s]);
  const [port, setPort] = useState("");
  useEffect(() => {
    if (s.config) setPort(String(s.config.httpPort));
  }, [s.config]);

  const mcp = s.mcp;
  const q = (p: string) => (p.includes(" ") ? `"${p}"` : p);
  const launch = mcp?.stdio ?? { command: "node", args: [], env: {} as Record<string, string>, script: "" };
  const envPairs = Object.entries(launch.env);
  const cmdLine = [launch.command, ...launch.args].map(q).join(" ");
  const claudeCmd = `claude mcp add --scope user ember${envPairs.map(([k, v]) => ` -e ${k}=${v}`).join("")} -- ${cmdLine}`;
  const codexCmd = `codex mcp add ember${envPairs.map(([k, v]) => ` --env ${k}=${v}`).join("")} -- ${cmdLine}`;
  const codexToml = [
    "[mcp_servers.ember]",
    `command = ${JSON.stringify(launch.command)}`,
    `args = [${launch.args.map((a) => JSON.stringify(a)).join(", ")}]`,
    ...(envPairs.length ? [`env = { ${envPairs.map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(", ")} }`] : []),
  ].join("\n");
  const tunnel = mcp?.tunnel;

  return (
    <AnimatePresence>
      {s.settingsOpen && (
        <>
          <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => s.setSettingsOpen(false)} />
          <motion.aside
            className="settings-win"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 520, damping: 38 }}
          >
            <div className="settings-head">
              <button className="icon-btn settings-close" title="Close (Esc)" onClick={() => s.setSettingsOpen(false)}>
                <X size={16} />
              </button>
              <h3>{tab}</h3>
              <div className="settings-tabs">
                {TABS.map((t) => (
                  <button key={t.id} className={`settings-tab ${tab === t.id ? "on" : ""}`} onClick={() => setTab(t.id)}>
                    <t.icon size={20} strokeWidth={1.6} />
                    <span>{t.id}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="sheet-body">
              {tab === "Appearance" && <Appearance />}
              {tab === "Capture" && <CaptureTab />}
              {tab === "Web & search" && <WebSearchTab />}
              {tab === "Connect AI" && mcp && (
                <>
                  <p className="hint" style={{ margin: "6px 2px 16px" }}>
                    Ember speaks <b>MCP</b>, so AI agents can read, write and organize this vault: notes, images and boards.
                  </p>

                  <div className="card">
                    <h5>
                      <Terminal size={15} color="var(--accent)" /> Claude Code
                      <span className="pill ok" style={{ marginLeft: "auto" }}>
                        works with app closed
                      </span>
                    </h5>
                    <p>Run once in a terminal. Claude Code starts Ember's MCP server on its own whenever it needs it.</p>
                    <CopyBox text={claudeCmd} />
                  </div>

                  <div className="card">
                    <h5>
                      <Terminal size={15} color="var(--accent)" /> Codex
                    </h5>
                    <p>Run once in a terminal, or add the block to ~/.codex/config.toml.</p>
                    <CopyBox text={codexCmd} />
                    <div style={{ height: 8 }} />
                    <CopyBox text={codexToml} />
                  </div>

                  <div className="card">
                    <h5>
                      <Bot size={15} color="var(--accent)" /> Local HTTP endpoint
                      <span className={`pill ${mcp.http.running ? "ok" : "err"}`} style={{ marginLeft: "auto" }}>
                        {mcp.http.running ? `on · port ${mcp.http.port}` : "off"}
                      </span>
                    </h5>
                    <p>For any MCP client on this PC that supports Streamable HTTP. Only reachable from this computer, and only while Ember is open.</p>
                    {mcp.http.running ? <CopyBox text={mcp.http.url} /> : <p style={{ color: "var(--danger)" }}>{mcp.http.error || "The HTTP server is turned off."}</p>}
                    <div className="row" style={{ marginTop: 12 }}>
                      <Switch on={!!s.config?.httpEnabled} onChange={(v) => s.setConfig({ httpEnabled: v })} />
                      <span className="hint">Enabled</span>
                      <div className="spacer" />
                      <span className="hint">Port</span>
                      <input
                        className="text-input"
                        style={{ width: 84 }}
                        value={port}
                        onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))}
                        onBlur={() => {
                          const p = Number(port);
                          if (p > 1023 && p < 65536 && p !== s.config?.httpPort) void s.setConfig({ httpPort: p });
                        }}
                      />
                    </div>
                  </div>

                  <div className="card" style={{ borderColor: tunnel?.state === "on" ? "var(--accent-line)" : undefined }}>
                    <h5>
                      <Globe size={15} color="var(--accent)" /> ChatGPT
                      <span className={`pill ${tunnel?.state === "on" ? "accent" : tunnel?.state === "error" ? "err" : ""}`} style={{ marginLeft: "auto" }}>
                        {tunnel?.state === "on" ? "tunnel live" : tunnel?.state === "starting" ? "starting…" : tunnel?.state === "error" ? "error" : "off"}
                      </span>
                    </h5>
                    <p>
                      ChatGPT only connects to servers on the internet. This opens a temporary Cloudflare tunnel to Ember. Anyone with the secret URL can reach your
                      notes while it's on, so turn it off when you're done.
                    </p>
                    <div className="row" style={{ marginBottom: 12 }}>
                      <Switch
                        on={tunnel?.state === "on" || tunnel?.state === "starting"}
                        disabled={!mcp.http.running}
                        onChange={async (v) => {
                          await api.setTunnel(v);
                        }}
                      />
                      <span className="hint">Public tunnel</span>
                    </div>
                    {tunnel?.state === "on" && (
                      <>
                        <CopyBox text={tunnel.mcpUrl} />
                        <p className="hint" style={{ marginTop: 10 }}>
                          In ChatGPT: <b>Settings → Apps &amp; Connectors → Advanced → Developer mode</b>, then <b>Create</b> a connector with this URL and “No
                          authentication”. The URL changes each time the tunnel starts.
                        </p>
                      </>
                    )}
                    {tunnel?.state === "error" && (
                      <p className="hint" style={{ color: "var(--danger)", display: "flex", gap: 6 }}>
                        <ShieldAlert size={14} style={{ flex: "none", marginTop: 2 }} /> {tunnel.error}
                      </p>
                    )}
                    {!mcp.cloudflaredFound && tunnel?.state !== "error" && (
                      <p className="hint">
                        Needs <code>cloudflared</code>. Install it with <code>{isMac ? "brew install cloudflared" : "winget install Cloudflare.cloudflared"}</code>, then restart Ember.
                      </p>
                    )}
                  </div>

                  <div className="card">
                    <h5>
                      <RefreshCw size={15} color="var(--accent)" /> Secret URL
                    </h5>
                    <p>Make a new secret for the HTTP and ChatGPT URLs. Clients using the old URL stop working. Claude Code and Codex over stdio aren't affected.</p>
                    <button
                      className="btn"
                      onClick={async () => {
                        if (!(await s.confirm("Make a new secret URL?", { message: "Anything connected through the HTTP URL or the ChatGPT tunnel has to be set up again.", confirmLabel: "Regenerate" }))) return;
                        await api.regenToken();
                        s.setConfig({});
                        s.toast("New secret URL created", "ok");
                      }}
                    >
                      <RefreshCw size={14} /> Regenerate
                    </button>
                  </div>

                  <div className="card">
                    <h5>
                      <Sparkles size={15} color="var(--accent)" /> Try asking
                    </h5>
                    <p style={{ margin: 0 }}>
                      “Look at every untagged image in my Ember vault and tag it.”
                      <br />
                      “What's in Doing on my Projects board?”
                      <br />
                      “Turn these meeting notes into cards on the Projects board.”
                    </p>
                  </div>
                </>
              )}

              {tab === "Vault" && s.config && (
                <>
                  <div className="field">
                    <label>Vault folder</label>
                    <div className="code-copy" style={{ paddingRight: 12 }}>
                      {s.config.vaultPath}
                    </div>
                  </div>
                  <div className="row" style={{ flexWrap: "wrap", marginBottom: 18 }}>
                    <button
                      className="btn"
                      onClick={async () => {
                        const p = await api.pickFolder();
                        if (!p) return;
                        await s.setConfig({ vaultPath: p });
                        await s.refresh();
                        s.setView({ kind: "empty" });
                        s.toast("Switched vault", "ok");
                      }}
                    >
                      <FolderOpen size={14} /> Switch vault…
                    </button>
                    <button className="btn" onClick={() => api.openVaultFolder()}>
                      <FolderOpen size={14} /> {isMac ? "Show in Finder" : "Show in Explorer"}
                    </button>
                    <button className="btn" onClick={() => api.openInObsidian()}>
                      <ExternalLink size={14} /> Open in Obsidian
                    </button>
                  </div>
                  <div className="card">
                    <h5>Opening this vault in Obsidian</h5>
                    <p style={{ margin: 0 }}>
                      The first time, choose <b>Open folder as vault</b> in Obsidian and pick the folder above. After that, “Open in Obsidian” jumps straight to the note.
                      Ember's rich blocks are saved as normal Markdown with a small hidden comment, so Obsidian shows them as plain images and links.
                    </p>
                  </div>
                  <div className="card">
                    <h5>Where things go</h5>
                    <p style={{ margin: 0 }}>
                      <b>attachments/</b>: images, sketches, PDFs and media
                      <br />
                      <b>Boards/</b>: Kanban boards and their cards
                      <br />
                      <b>.ember/</b>: image tags, pinned and recent notes
                      <br />
                      <b>.trash/</b>: deleted notes (same as Obsidian)
                    </p>
                  </div>
                </>
              )}

              {tab === "Updates" && s.config && (
                <>
                  <div className="card" style={{ display: "flex", gap: 14, alignItems: "center" }}>
                    <Logo size={52} tile />
                    <div style={{ flex: 1 }}>
                      <h5 style={{ fontSize: 15 }}>Ember</h5>
                      <p style={{ margin: 0 }}>Version {version}</p>
                    </div>
                    <button className="btn" disabled={update.state === "checking" || update.state === "downloading"} onClick={() => api.checkForUpdates()}>
                      <RefreshCw size={13} /> Check Now
                    </button>
                  </div>
                  <div className="card">
                    <div className="row">
                      <div style={{ flex: 1 }}>
                        <h5>Automatic updates</h5>
                        <p style={{ margin: 0 }}>
                          {isMac
                            ? "Checks GitHub for new versions and offers the download when one is out."
                            : "Downloads new versions in the background. They install the next time Ember restarts."}
                        </p>
                      </div>
                      <Switch on={s.config.autoUpdate} onChange={(v) => s.setConfig({ autoUpdate: v })} />
                    </div>
                  </div>
                  <p className="hint update-status" style={{ margin: "4px 4px 0" }}>
                    {update.state === "checking" && "Checking for updates…"}
                    {update.state === "none" && "Ember is up to date."}
                    {update.state === "downloading" && `Downloading Ember ${update.version}… ${update.percent}%`}
                    {update.state === "ready" && (
                      <>
                        Ember {update.version} is ready.{" "}
                        <button className="btn primary" style={{ marginLeft: 8 }} onClick={() => api.installUpdate()}>
                          Restart Now
                        </button>
                      </>
                    )}
                    {update.state === "available" && (
                      <>
                        Ember {update.version} is available.{" "}
                        <button className="btn primary" style={{ marginLeft: 8 }} onClick={() => api.installUpdate()}>
                          Download
                        </button>
                      </>
                    )}
                    {update.state === "unsupported" && "Updates work in the installed app. This copy runs from source, so update it with git or by rebuilding."}
                    {update.state === "error" && <span style={{ color: "var(--danger)" }}>Couldn't check for updates: {update.error}</span>}
                  </p>
                </>
              )}

              {tab === "Shortcuts" && (
                <div className="card shortcuts">
                  {[
                    [`${MOD}K`, "Search and commands"],
                    [`${MOD}N`, "New note"],
                    [`${MOD}\\`, "Show or hide the sidebar"],
                    [`${MOD},`, "Settings"],
                    [`${MOD}Shift+D`, "Today's note"],
                    [`${MOD}Shift+L`, "Light / dark mode"],
                    [s.config ? prettyKey(s.config.captureShortcut) : "", "Quick capture (from any app)"],
                    [`${MOD}T / ${MOD}W`, "New tab / close tab"],
                    [`${MOD}Tab`, "Next tab"],
                    [`${MOD}Shift+\\`, "Split view"],
                    [`${MOD}Shift+G`, "Graph"],
                    [`${MOD}Shift+C`, "Calendar"],
                    [`${MOD}Shift+H`, "Version history"],
                    [`${MOD}click`, "Open in a new tab"],
                    ["Alt+← / Alt+→", "Back / forward"],
                    ["/", "Insert a block"],
                    ["[[", "Link to a note"],
                    ["Space + drag", "Pan the whiteboard"],
                    [`${MOD}scroll`, "Zoom the whiteboard"],
                  ].map(([k, label]) => (
                    <div className="row" key={label}>
                      <span style={{ flex: 1 }}>{label}</span>
                      <span className="keycap">{k}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
