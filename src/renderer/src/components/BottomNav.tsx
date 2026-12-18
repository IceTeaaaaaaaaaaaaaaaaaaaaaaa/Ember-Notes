// Phone-only floating pill tab bar (shown under 760px by CSS): notes, today, search, boards, more.
import { motion } from "motion/react";
import { FileText, CalendarDays, Search, KanbanSquare, Menu } from "lucide-react";
import { useStore } from "../store";

export function BottomNav() {
  const s = useStore();
  const k = s.view.kind;
  const items = [
    { id: "notes", label: "Notes", icon: FileText, on: k === "note" || k === "empty", go: () => s.setSidebarOpen(!s.sidebarOpen) },
    { id: "today", label: "Today", icon: CalendarDays, on: k === "calendar", go: () => s.openDaily() },
    { id: "search", label: "Search", icon: Search, on: s.paletteOpen, go: () => s.setPaletteOpen(true) },
    { id: "boards", label: "Boards", icon: KanbanSquare, on: k === "board", go: () => (s.boards[0] ? s.openBoard(s.boards[0].name) : s.newBoard()) },
    { id: "more", label: "More", icon: Menu, on: s.settingsOpen, go: () => s.openSettings() },
  ];
  if (s.focus) return null;
  return (
    <nav className="bottom-nav lq" aria-label="Main">
      {items.map((it) => (
        <button key={it.id} className={it.on ? "on" : ""} onClick={it.go} aria-label={it.label}>
          {it.on && <motion.span layoutId="bn-pill" className="bn-pill lq" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
          <it.icon />
          <span>{it.label}</span>
        </button>
      ))}
    </nav>
  );
}
