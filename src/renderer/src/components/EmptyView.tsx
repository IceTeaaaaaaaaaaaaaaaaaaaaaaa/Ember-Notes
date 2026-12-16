import { SquarePen, SquareKanban as Kanban, Bot } from "lucide-react";
import { useStore } from "../store";
import { Logo } from "./Logo";

export function EmptyView() {
  const s = useStore();
  return (
    <div className="empty">
      <div>
        <Logo size={64} tile />
        <h2>No Note Selected</h2>
        <p style={{ margin: "0 0 20px" }}>Pick a note from the sidebar, or start something new.</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn primary" onClick={() => s.newNote()}>
            <SquarePen size={14} /> New Note
          </button>
          <button className="btn" onClick={() => s.newBoard()}>
            <Kanban size={14} /> New Board
          </button>
          <button className="btn" onClick={() => s.openSettings("Connect AI")}>
            <Bot size={14} /> Connect AI
          </button>
        </div>
      </div>
    </div>
  );
}
