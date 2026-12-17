// The window's top bar: app controls on the left and right, search in the middle, and the
// system's own window buttons (Windows: right edge; macOS: left edge) inside it.
import { ChevronLeft, ChevronRight, PanelLeft, Search, SquarePen, CalendarDays, Sun, Moon, Settings as Gear, LayoutTemplate } from "lucide-react";
import { useStore } from "../store";
import { api } from "../api";
import { Logo } from "./Logo";
import { MOD } from "../lib/platform";
import { isLight } from "../lib/theme";

export function TopBar() {
  const s = useStore();
  const light = s.config ? isLight(s.config.theme) : false;
  const toggleTheme = () => void s.setConfig({ theme: light ? "dark" : "light" });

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
          {light ? <Moon size={17} strokeWidth={1.75} /> : <Sun size={17} strokeWidth={1.75} />}
        </button>
        <button className="icon-btn" title={`Settings (${MOD},)`} onClick={() => s.setSettingsOpen(true)}>
          <Gear size={17} strokeWidth={1.75} />
        </button>
        <div className="win-controls-space" />
      </div>
    </header>
  );
}
