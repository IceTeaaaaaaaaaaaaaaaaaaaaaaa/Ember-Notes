import { useEffect, useState } from "react";
import { X, SquarePlus, Columns2 } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useStore, View, viewTitle } from "./store";
import { api } from "./api";
import { Toolbar } from "./components/Toolbar";
import { Sidebar } from "./components/Sidebar";
import { CommandPalette } from "./components/CommandPalette";
import { Settings } from "./components/Settings";
import { Dialog } from "./components/Dialog";
import { Toasts } from "./components/Toasts";
import { NoteView } from "./components/NoteView";
import { BoardView } from "./components/BoardView";
import { EmptyView } from "./components/EmptyView";
import { MenuHost } from "./components/ContextMenu";
import { UpdateBanner } from "./components/UpdateBanner";
import { Backdrop } from "./components/Backdrop";
import { TopBar } from "./components/TopBar";
import { TabBar, TAB_DRAG, viewIcon } from "./components/TabBar";
import { GraphView } from "./components/GraphView";
import { CalendarView } from "./components/CalendarView";
import { TemplatePicker } from "./components/TemplatePicker";
import { HistoryPanel } from "./components/HistoryPanel";
import { TagsView } from "./components/TagsView";
import { TrashView } from "./components/TrashView";
import { BottomNav } from "./components/BottomNav";
import { applyAppearance, DEFAULT_APPEARANCE } from "./lib/theme";
import { PLATFORM } from "./lib/platform";

document.documentElement.classList.add(`platform-${PLATFORM}`);

function PaneView({ view, pane }: { view: View; pane: "main" | "split" }) {
  if (view.kind === "note") return <NoteView path={view.path} pane={pane} />;
  if (view.kind === "board") return <BoardView name={view.name} />;
  if (view.kind === "graph") return <GraphView pane={pane} />;
  if (view.kind === "calendar") return <CalendarView pane={pane} />;
  if (view.kind === "tags") return <TagsView tag={view.tag} />;
  if (view.kind === "trash") return <TrashView />;
  return <EmptyView />;
}

export function App() {
  const s = useStore();

  // Light on the glass follows the pointer.
  useEffect(() => {
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        for (const el of document.querySelectorAll<HTMLElement>(".liquid, .glass")) {
          const r = el.getBoundingClientRect();
          el.style.setProperty("--mx", `${e.clientX - r.left}px`);
          el.style.setProperty("--my", `${e.clientY - r.top}px`);
        }
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  // Events from blocks and links inside the editor.
  useEffect(() => {
    const onLink = (e: Event) => void s.openLink((e as CustomEvent).detail as string);
    const onToast = (e: Event) => {
      const d = (e as CustomEvent).detail as { text: string; icon?: "ok" | "err" | "info" };
      s.toast(d.text, d.icon);
    };
    window.addEventListener("ember:open-link", onLink);
    window.addEventListener("ember:toast", onToast);
    return () => {
      window.removeEventListener("ember:open-link", onLink);
      window.removeEventListener("ember:toast", onToast);
    };
  }, [s]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "t" && !e.shiftKey) {
        e.preventDefault();
        s.openInNewTab();
      } else if (mod && e.key.toLowerCase() === "w" && !e.shiftKey) {
        e.preventDefault();
        if (s.activePane === "split" && s.split) s.closeSplit();
        else if (s.tabs.length > 1) s.closeTab(s.activeTab);
      } else if (mod && e.key === "Tab") {
        e.preventDefault();
        if (s.tabs.length > 1) s.selectTab((s.activeTab + (e.shiftKey ? s.tabs.length - 1 : 1)) % s.tabs.length);
      } else if (mod && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key) && s.tabs.length > 1) {
        e.preventDefault();
        s.selectTab(Math.min(Number(e.key), s.tabs.length) - 1);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "g") {
        e.preventDefault();
        s.setView({ kind: "graph" });
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        s.setView({ kind: "calendar" });
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "h" && s.view.kind === "note") {
        e.preventDefault();
        s.setHistoryFor(s.view.path);
      } else if (mod && (e.key === "\\" || e.key === "|") && e.shiftKey) {
        e.preventDefault();
        if (s.split) s.closeSplit();
        else s.openInSplit(s.view);
      } else if (mod && (e.key === "k" || e.key === "p")) {
        e.preventDefault();
        s.setPaletteOpen(!s.paletteOpen);
      } else if (mod && e.key === "n") {
        e.preventDefault();
        void s.newNote();
      } else if (mod && e.key === "\\" && !e.shiftKey) {
        e.preventDefault();
        s.setSidebarOpen(!s.sidebarOpen);
      } else if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        s.goBack();
      } else if (e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        s.goForward();
      } else if (mod && e.shiftKey && (e.key === "D" || e.key === "d")) {
        e.preventDefault();
        void s.openDaily();
      } else if (mod && e.shiftKey && (e.key === "L" || e.key === "l")) {
        e.preventDefault();
        const light = document.documentElement.classList.contains("light");
        void s.setConfig({ theme: light ? "dark" : "light" });
      } else if (mod && e.shiftKey && (e.key === "F" || e.key === "f")) {
        e.preventDefault();
        s.setFocus(!s.focus);
      } else if (e.key === "Escape" && s.focus && !s.paletteOpen && !s.settingsOpen) {
        s.setFocus(false);
      } else if (mod && e.key === ",") {
        e.preventDefault();
        s.setSettingsOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s]);

  // Appearance: light/dark (following the system if asked), accent color, editor size and width.
  const cfg = s.config;
  useEffect(() => {
    const a = cfg
      ? { theme: cfg.theme, accent: cfg.accent, editorSize: cfg.editorSize, editorWidth: cfg.editorWidth }
      : DEFAULT_APPEARANCE;
    applyAppearance(a);
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const on = () => applyAppearance(a);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [cfg?.theme, cfg?.accent, cfg?.editorSize, cfg?.editorWidth]);

  // Mouse back/forward buttons.
  useEffect(() => {
    const onUp = (e: MouseEvent) => {
      if (e.button === 3) s.goBack();
      else if (e.button === 4) s.goForward();
    };
    window.addEventListener("mouseup", onUp);
    return () => window.removeEventListener("mouseup", onUp);
  }, [s]);

  // Phones: the sidebar is a drawer that closes once something is opened.
  const [isNarrow, setNarrow] = useState(() => window.matchMedia("(max-width: 760px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 760px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const viewKey = `${s.view.kind}:${s.activeTab}:${s.navId}`;
  const [splitDrop, setSplitDrop] = useState(false);
  const canDropSplit = (e: React.DragEvent) => e.dataTransfer.types.includes(TAB_DRAG) || e.dataTransfer.types.includes("application/x-ember-note");

  return (
    <MotionConfig reducedMotion="user">
    <Backdrop />
    <svg className="lq-defs" aria-hidden>
      <filter id="lq-refract" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.006 0.01" numOctaves="2" seed="7" result="n" />
        <feGaussianBlur in="n" stdDeviation="2" result="s" />
        <feDisplacementMap in="SourceGraphic" in2="s" scale="22" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
    <div className={`shell ${s.focus ? "focus-mode" : ""}`}>
    <TopBar />
    <BottomNav />
    <div className="app">
      <AnimatePresence>
        {s.sidebarOpen && !s.focus && isNarrow && (
          <motion.div key="drawer-scrim" className="drawer-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => s.setSidebarOpen(false)} />
        )}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {s.sidebarOpen && !s.focus && (
          <motion.div
            key="sidebar"
            className="sidebar-shell"
            initial={isNarrow ? { x: "-110%" } : { width: 0 }}
            animate={isNarrow ? { x: 0 } : { width: 248 }}
            exit={isNarrow ? { x: "-110%", transition: { duration: 0.2, ease: "easeIn" } } : { width: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
          >
            <Sidebar />
          </motion.div>
        )}
      </AnimatePresence>
      <main
        className={`content ${s.split && s.activePane === "main" ? "pane-active" : ""}`}
        onPointerDownCapture={() => s.activePane !== "main" && s.setActivePane("main")}
        onDragOver={(e) => {
          if (!canDropSplit(e)) return;
          const r = e.currentTarget.getBoundingClientRect();
          const right = e.clientX > r.left + r.width * 0.62;
          setSplitDrop(right);
          if (right) e.preventDefault();
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setSplitDrop(false);
        }}
        onDrop={(e) => {
          if (!splitDrop) return;
          e.preventDefault();
          setSplitDrop(false);
          const tab = e.dataTransfer.getData(TAB_DRAG);
          const note = e.dataTransfer.getData("application/x-ember-note");
          if (tab !== "") {
            const i = Number(tab);
            const v = s.tabs[i];
            if (v) {
              s.openInSplit(v);
              if (s.tabs.length > 1) s.closeTab(i);
            }
          } else if (note) s.openInSplit({ kind: "note", path: note });
        }}
      >
        <TabBar />
        <Toolbar />
        <UpdateBanner />
        {splitDrop && (
          <div className="split-drop">
            <Columns2 size={18} /> Open side by side
          </div>
        )}
        <div className="stage">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={viewKey}
              style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}
              initial={{ opacity: 0, y: 10, scale: 0.995 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: 380, damping: 34, mass: 0.7 } }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.09, ease: "easeIn" } }}
            >
              <PaneView view={s.view} pane="main" />
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      <AnimatePresence initial={false}>
        {s.split && (
          <motion.main
            key="split"
            className={`content split-pane ${s.activePane === "split" ? "pane-active" : ""}`}
            onPointerDownCapture={() => s.activePane !== "split" && s.setActivePane("split")}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
          >
            <header className="split-head">
              {viewIcon(s.split, 14)}
              <b>{viewTitle(s.split)}</b>
              <span className="spacer" />
              <button
                className="icon-btn sm"
                title="Move to a tab"
                onClick={() => {
                  const v = s.split!;
                  s.closeSplit();
                  s.openInNewTab(v);
                }}
              >
                <SquarePlus size={14} />
              </button>
              <button className="icon-btn sm" title="Close split view" onClick={s.closeSplit}>
                <X size={14} />
              </button>
            </header>
            <div className="stage">
              <div key={JSON.stringify(s.split)} style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
                <PaneView view={s.split} pane="split" />
              </div>
            </div>
          </motion.main>
        )}
      </AnimatePresence>
      <CommandPalette />
      <TemplatePicker />
      <HistoryPanel />
      <Settings />
      <Dialog />
      <Toasts />
      <MenuHost />
    </div>
    </div>
    </MotionConfig>
  );
}
