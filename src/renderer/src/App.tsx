import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "./store";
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
import { applyAppearance, DEFAULT_APPEARANCE } from "./lib/theme";
import { PLATFORM } from "./lib/platform";

document.documentElement.classList.add(`platform-${PLATFORM}`);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === "k" || e.key === "p")) {
        e.preventDefault();
        s.setPaletteOpen(!s.paletteOpen);
      } else if (mod && e.key === "n") {
        e.preventDefault();
        void s.newNote();
      } else if (mod && e.key === "\\") {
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

  const viewKey = `${s.view.kind}:${s.navId}`;

  return (
    <>
    <Backdrop />
    <div className="shell">
    <TopBar />
    <div className="app">
      <AnimatePresence initial={false}>
        {s.sidebarOpen && (
          <motion.div
            key="sidebar"
            className="sidebar-shell"
            initial={{ width: 0 }}
            animate={{ width: 248 }}
            exit={{ width: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
          >
            <Sidebar />
          </motion.div>
        )}
      </AnimatePresence>
      <main className="content liquid">
        <Toolbar />
        <UpdateBanner />
        <div className="stage">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={viewKey}
              style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
            >
              {s.view.kind === "note" && <NoteView path={s.view.path} />}
              {s.view.kind === "board" && <BoardView name={s.view.name} />}
              {s.view.kind === "empty" && <EmptyView />}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      <CommandPalette />
      <Settings />
      <Dialog />
      <Toasts />
      <MenuHost />
    </div>
    </div>
    </>
  );
}
