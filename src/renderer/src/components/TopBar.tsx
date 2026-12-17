// The window's top bar: app controls on the left and right, search in the middle, and the
// system's own window buttons (Windows: right edge; macOS: left edge) inside it.
import { ChevronLeft, ChevronRight, PanelLeft, Search, SquarePen, CalendarDays, Sun, Moon, Settings as Gear, LayoutTemplate } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "../store";
import { api } from "../api";
import { Logo } from "./Logo";
import { MOD } from "../lib/platform";
import { isLight } from "../lib/theme";
import { FocusTimer } from "./FocusTimer";

export function TopBar() {
  const s = useStore();
  const light = s.config ? isLight(s.config.theme) : false;
  const toggleTheme = (e: React.MouseEvent) => {
    const next = light ? "dark" : "light";
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return void s.setConfig({ theme: next });
    // Grow the new theme out of the button in a circle.
    const x = e.clientX;
    const y = e.clientY;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = doc.startViewTransition(() => {
      document.documentElement.classList.toggle("light", next === "light");
    });
    void vt.ready.then(() =>
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 520, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
      ),
    );
    void s.setConfig({ theme: next });
  };

  return (
    <header className="topbar drag" onDoubleClick={(e) => e.target === e.currentTarget && api.windowControl("maximize")}>
      <div className="tb-side left">
        <div className="brand-mark">
          <Logo size={18} />
          <b>Ember</b>
        </div>
        <button className="icon-btn" title={`${s.sidebarOpen ? "Hide" : "Show"} sidebar (${MOD}\\)`} onClick={() => s.setSidebarOpen(!s.sidebarOpen)}>
          <PanelLeft size={17} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" title="Back (Alt+←)" disabled={!s.canBack} onClick={s.goBack}>
          <ChevronLeft size={19} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" title="Forward (Alt+→)" disabled={!s.canForward} onClick={s.goForward}>
          <ChevronRight size={19} strokeWidth={1.75} />
        </button>
      </div>
      <button className="top-search no-drag" onClick={() => s.setPaletteOpen(true)}>
        <Search size={14} />
        <span>Search notes, boards and commands</span>
        <span className="kbd">{MOD}K</span>
      </button>
      <div className="tb-side right">
        <FocusTimer />
        <button className="icon-btn" title={`Today's note (${MOD}Shift+D)`} onClick={() => void s.openDaily()}>
          <CalendarDays size={17} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" title={`New note (${MOD}N)`} onClick={() => s.newNote()}>
          <SquarePen size={17} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" title="New from a template" onClick={() => s.openTemplates("new")}>
          <LayoutTemplate size={17} strokeWidth={1.75} />
        </button>
        <button className="icon-btn theme-toggle" title={`${light ? "Dark" : "Light"} mode (${MOD}Shift+L)`} onClick={toggleTheme}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={light ? "moon" : "sun"} style={{ display: "grid" }} initial={{ rotate: -90, scale: 0.4, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} exit={{ rotate: 90, scale: 0.4, opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 26 }}>
              {light ? <Moon size={17} strokeWidth={1.75} /> : <Sun size={17} strokeWidth={1.75} />}
            </motion.span>
          </AnimatePresence>
        </button>
        <button className="icon-btn" title={`Settings (${MOD},)`} onClick={() => s.setSettingsOpen(true)}>
          <Gear size={17} strokeWidth={1.75} />
        </button>
        <div className="win-controls-space" />
      </div>
    </header>
  );
}
