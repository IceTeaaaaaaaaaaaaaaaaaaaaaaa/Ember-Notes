import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Search, FileText, SquareKanban as Kanban, SquarePen, Settings, PanelLeft, FolderOpen, ExternalLink, Bot, Sparkles, CalendarDays, CalendarMinus, SunMoon, Palette, ArrowLeft, ArrowRight, LayoutTemplate, Network, CalendarRange, Scissors, SquarePlus, Columns2, History, Bug, Image as ImageIcon, FileType, Zap, Globe, Hash, Trash2, Shuffle, Maximize2, Timer } from "lucide-react";
import { useStore } from "../store";
import { api, SearchHit } from "../api";

interface Item {
  key: string;
  group: string;
  label: string;
  sub?: string;
  snippet?: string;
  icon: React.ReactNode;
  run: () => void;
}

function fuzzy(q: string, s: string): number {
  q = q.toLowerCase();
  s = s.toLowerCase();
  if (!q) return 1;
  if (s.includes(q)) return 100 - s.indexOf(q);
  let i = 0;
  for (const ch of s) if (ch === q[i]) i++;
  return i === q.length ? 10 : 0;
}

export function CommandPalette() {
  const s = useStore();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (s.paletteOpen) {
      setQ("");
      setSel(0);
      setHits([]);
    }
  }, [s.paletteOpen]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setHits([]);
      return;
    }
    const t = setTimeout(() => api.search(q).then(setHits), 120);
    return () => clearTimeout(t);
  }, [q]);

  const close = () => {
    s.setPaletteOpen(false);
    // Start empty next time, even if it's reopened before the effect above runs.
    setQ("");
    setHits([]);
    setSel(0);
  };
  const items = useMemo<Item[]>(() => {
    const commands: Item[] = [
      { key: "c:new", group: "Commands", label: "New note", icon: <SquarePen size={16} />, sub: "Ctrl N", run: () => s.newNote() },
      { key: "c:today", group: "Commands", label: "Open today's note", icon: <CalendarDays size={16} />, sub: "Ctrl Shift D", run: () => void s.openDaily() },
      { key: "c:yesterday", group: "Commands", label: "Open yesterday's note", icon: <CalendarMinus size={16} />, run: () => void s.openDaily(-1) },
      { key: "c:theme", group: "Commands", label: "Toggle light / dark mode", icon: <SunMoon size={16} />, sub: "Ctrl Shift L", run: () => void s.setConfig({ theme: document.documentElement.classList.contains("light") ? "dark" : "light" }) },
      { key: "c:appearance", group: "Commands", label: "Change accent color", icon: <Palette size={16} />, run: () => s.openSettings("Appearance") },
      { key: "c:back", group: "Commands", label: "Go back", icon: <ArrowLeft size={16} />, sub: "Alt ←", run: () => s.goBack() },
      { key: "c:forward", group: "Commands", label: "Go forward", icon: <ArrowRight size={16} />, sub: "Alt →", run: () => s.goForward() },
      { key: "c:board", group: "Commands", label: "New board", icon: <Kanban size={16} />, run: () => s.newBoard() },
      { key: "c:tpl", group: "Commands", label: "New note from template", icon: <LayoutTemplate size={16} />, run: () => s.openTemplates("new") },
      ...(s.view.kind === "note" ? [{ key: "c:tplins", group: "Commands", label: "Insert template into this note", icon: <LayoutTemplate size={16} />, run: () => s.openTemplates("insert") }] : []),
      { key: "c:bugs", group: "Commands", label: "New bug & feature tracker", icon: <Bug size={16} />, run: () => s.openTemplates("board") },
      { key: "c:graph", group: "Commands", label: "Open graph view", icon: <Network size={16} />, sub: "Ctrl Shift G", run: () => s.setView({ kind: "graph" }) },
      { key: "c:cal", group: "Commands", label: "Open calendar", icon: <CalendarRange size={16} />, sub: "Ctrl Shift C", run: () => s.setView({ kind: "calendar" }) },
      { key: "c:tags", group: "Commands", label: "Browse tags", icon: <Hash size={16} />, run: () => s.setView({ kind: "tags" }) },
      { key: "c:trash", group: "Commands", label: "Open Trash (restore deleted notes)", icon: <Trash2 size={16} />, run: () => s.setView({ kind: "trash" }) },
      { key: "c:timer", group: "Commands", label: "Start focus timer (25 min)", icon: <Timer size={16} />, run: () => window.dispatchEvent(new Event("ember:timer-start")) },
      { key: "c:random", group: "Commands", label: "Open a random note", icon: <Shuffle size={16} />, run: () => s.notes.length && s.openNote(s.notes[Math.floor(Math.random() * s.notes.length)].path) },
      { key: "c:focus", group: "Commands", label: s.focus ? "Leave focus mode" : "Focus mode (hide everything but the note)", icon: <Maximize2 size={16} />, sub: "Ctrl Shift F", run: () => s.setFocus(!s.focus) },
      { key: "c:clip", group: "Commands", label: "Clip a web page", icon: <Scissors size={16} />, run: () => void s.clip() },
      { key: "c:tab", group: "Commands", label: "New tab", icon: <SquarePlus size={16} />, sub: "Ctrl T", run: () => s.openInNewTab() },
      { key: "c:split", group: "Commands", label: s.split ? "Close split view" : "Open this in split view", icon: <Columns2 size={16} />, sub: "Ctrl Shift \\", run: () => (s.split ? s.closeSplit() : s.openInSplit(s.view)) },
      ...(s.view.kind === "note" ? [{ key: "c:hist", group: "Commands", label: "Version history of this note", icon: <History size={16} />, sub: "Ctrl Shift H", run: () => s.view.kind === "note" && s.setHistoryFor(s.view.path) }] : []),
      { key: "c:capturenow", group: "Commands", label: "Quick capture", icon: <Zap size={16} />, sub: s.config ? s.config.captureShortcut.replace("CommandOrControl", "Ctrl").replace(/\+/g, " ") : "", run: () => void api.captureOpen() },
      { key: "c:capture", group: "Commands", label: "Quick capture & reminder settings", icon: <Zap size={16} />, run: () => s.openSettings("Capture") },
      { key: "c:ai", group: "Commands", label: "Connect AI agents", icon: <Bot size={16} />, run: () => s.openSettings("Connect AI") },
      { key: "c:settings", group: "Commands", label: "Settings", icon: <Settings size={16} />, sub: "Ctrl ,", run: () => s.setSettingsOpen(true) },
      { key: "c:sidebar", group: "Commands", label: "Toggle sidebar", icon: <PanelLeft size={16} />, sub: "Ctrl \\", run: () => s.setSidebarOpen(!s.sidebarOpen) },
      { key: "c:folder", group: "Commands", label: "Open vault folder", icon: <FolderOpen size={16} />, run: () => api.openVaultFolder() },
      { key: "c:obsidian", group: "Commands", label: "Open vault in Obsidian", icon: <ExternalLink size={16} />, run: () => api.openInObsidian() },
    ];
    const notes: Item[] = s.notes
      .map((n) => ({ n, score: fuzzy(q, n.title) + (q ? fuzzy(q, n.path) / 4 : 0) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || b.n.mtime - a.n.mtime)
      .slice(0, q ? 8 : 6)
      .map(({ n }) => ({ key: "n:" + n.path, group: q ? "Notes" : "Recent notes", label: n.title, sub: n.folder, icon: <FileText size={16} />, run: () => s.openNote(n.path) }));
    const boards: Item[] = s.boards
      .filter((b) => fuzzy(q, b.name) > 0)
      .map((b) => ({ key: "b:" + b.name, group: "Boards", label: b.name, icon: <Kanban size={16} />, run: () => s.openBoard(b.name) }));
    const seen = new Set(notes.map((n) => n.key));
    const content: Item[] = hits
      .filter((h) => !h.kind && !seen.has("n:" + h.path))
      .slice(0, 8)
      .map((h) => ({ key: "s:" + h.path, group: "In note contents", label: h.title, snippet: h.snippet, icon: <Search size={16} />, run: () => s.openNote(h.path) }));
    const media: Item[] = hits
      .filter((h) => h.kind)
      .slice(0, 6)
      .map((h) => ({
        key: "m:" + h.path,
        group: "Text in images and PDFs",
        label: h.title,
        sub: h.notePath ? h.notePath.replace(/\.md$/, "").split("/").pop() : "not in a note",
        snippet: h.snippet,
        icon: h.kind === "pdf" ? <FileType size={16} /> : <ImageIcon size={16} />,
        run: () => (h.notePath ? s.openNote(h.notePath) : void api.showFile(h.path)),
      }));
    const looksLikeUrl = /^(https?:\/\/|www\.)\S+\.\S+/i.test(q.trim());
    const clip: Item[] = looksLikeUrl ? [{ key: "c:clipurl", group: "Web clipper", label: `Clip this page into a note`, sub: q.trim().slice(0, 40), icon: <Globe size={16} />, run: () => void s.clip(q.trim()) }] : [];
    const cmds = commands.filter((c) => fuzzy(q, c.label) > 0);
    const create: Item[] =
      q.trim() && !s.notes.some((n) => n.title.toLowerCase() === q.trim().toLowerCase())
        ? [{ key: "c:create", group: "Create", label: `Create “${q.trim()}”`, icon: <Sparkles size={16} />, run: () => s.newNote("", q.trim()) }]
        : [];
    return q ? [...clip, ...notes, ...boards, ...content, ...media, ...cmds, ...create] : [...notes, ...boards, ...cmds];
  }, [q, s, hits]);

  useEffect(() => setSel((x) => Math.min(x, Math.max(0, items.length - 1))), [items.length]);
  useEffect(() => {
    listRef.current?.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((x) => (x + 1) % Math.max(items.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((x) => (x - 1 + items.length) % Math.max(items.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const it = items[sel];
      if (it) {
        close();
        it.run();
      }
    } else if (e.key === "Escape") close();
  };

  let lastGroup = "";
  return (
    <AnimatePresence>
      {s.paletteOpen && (
        <>
          <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
          <motion.div
            className="palette glass glass-strong"
            initial={{ opacity: 0, scale: 0.94, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ type: "spring", stiffness: 520, damping: 34 }}
          >
            <Search size={19} className="pi" />
            <input autoFocus value={q} placeholder="Search notes, boards and commands…" onChange={(e) => (setQ(e.target.value), setSel(0))} onKeyDown={onKey} />
            <div className="palette-list" ref={listRef}>
              {items.map((it, i) => {
                const head = it.group !== lastGroup;
                lastGroup = it.group;
                return (
                  <div key={it.key}>
                    {head && <div className="palette-group">{it.group}</div>}
                    <div
                      className={`palette-item ${i === sel ? "sel" : ""}`}
                      onMouseMove={() => setSel(i)}
                      onClick={() => {
                        close();
                        it.run();
                      }}
                    >
                      {i === sel && <motion.span layoutId="palette-sel" className="sel-bg" transition={{ type: "spring", stiffness: 700, damping: 44 }} />}
                      {it.icon}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        {it.label}
                        {it.snippet && <span className="snip">{it.snippet}</span>}
                      </div>
                      {it.sub && <span className="sub">{it.sub}</span>}
                    </div>
                  </div>
                );
              })}
              {items.length === 0 && <div className="palette-group">Nothing found</div>}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
