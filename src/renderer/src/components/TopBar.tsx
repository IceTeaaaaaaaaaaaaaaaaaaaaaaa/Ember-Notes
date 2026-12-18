// The window's top bar: app controls on the left and right, search in the middle, and the
// system's own window buttons (Windows: right edge; macOS: left edge) inside it.
import { ChevronLeft, ChevronRight, PanelLeft, Search, Plus, CalendarDays, Sun, Moon, Settings as Gear, LayoutTemplate, Timer, MoreHorizontal } from "lucide-react";
import { useStore } from "../store";
import { api } from "../api";
import { Logo } from "./Logo";
import { MOD } from "../lib/platform";
import { isLight } from "../lib/theme";
import { FocusTimer } from "./FocusTimer";
import { openMenu } from "./ContextMenu";

export function TopBar() {
  const s = useStore();
  const light = s.config ? isLight(s.config.theme) : false;
  const toggleTheme = (e: { clientX: number; clientY: number }) => {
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
          <b>Ember Notes</b>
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
      <button className="top-search lq no-drag" onClick={() => s.setPaletteOpen(true)}>
        <Search size={14} />
        <span>Search</span>
        <span className="kbd">{MOD}K</span>
      </button>
      <div className="tb-side right">
        <FocusTimer />
        <button className="glass-btn lq" title={`New note (${MOD}N)`} onClick={() => s.newNote()}>
          <Plus size={18} strokeWidth={2} />
        </button>
        <button
          className="glass-btn lq"
          title="More"
          onClick={(e) => {
            const at = { clientX: e.clientX, clientY: e.clientY };
            openMenu(e, [
              { label: "Today's note", icon: <CalendarDays size={15} />, onClick: () => void s.openDaily() },
              { label: "New from a template", icon: <LayoutTemplate size={15} />, onClick: () => s.openTemplates("new") },
              { label: "Start focus timer", icon: <Timer size={15} />, onClick: () => window.dispatchEvent(new Event("ember:timer-start")) },
              "sep",
              { label: light ? "Dark mode" : "Light mode", icon: light ? <Moon size={15} /> : <Sun size={15} />, onClick: () => toggleTheme(at) },
              { label: "Settings", icon: <Gear size={15} />, onClick: () => s.setSettingsOpen(true) },
            ]);
          }}
        >
          <MoreHorizontal size={18} strokeWidth={2} />
        </button>
        <div className="win-controls-space" />
      </div>
    </header>
  );
}
