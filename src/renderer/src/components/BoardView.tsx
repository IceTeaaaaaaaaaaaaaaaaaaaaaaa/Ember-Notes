// Kanban board: columns of notes. Dragging a card rewrites that note's board/status/order properties.
import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Plus, MoreHorizontal, Pencil, Trash2, ArrowLeft, ArrowRight, SquareKanban, X, FileText, Presentation, CheckSquare, ExternalLink } from "lucide-react";
import { useStore, errText } from "../store";
import { api, Board } from "../api";
import { openMenu } from "./ContextMenu";
import { ToolbarSlot } from "./Toolbar";
import { Whiteboard } from "./Whiteboard";
import { vaultUrl } from "../api";

type Mode = "kanban" | "whiteboard";

export function BoardView({ name }: { name: string }) {
  const s = useStore();
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState<{ path: string; from: string } | null>(null);
  const [over, setOver] = useState<{ col: string; index: number } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [mode, setModeState] = useState<Mode>(() => (localStorage.getItem(`ember.boardmode.${name}`) as Mode) || "kanban");
  const setMode = (m: Mode) => {
    setModeState(m);
    localStorage.setItem(`ember.boardmode.${name}`, m);
  };

  const load = useCallback(async () => {
    try {
      setBoard(await api.getBoard(name));
      setError("");
    } catch (e) {
      setError(errText(e));
    }
  }, [name]);

  useEffect(() => {
    void load();
  }, [load, s.changeTick]);

  const drop = async (col: string, index: number) => {
    if (!drag || !board) return;
    const d = drag;
    setDrag(null);
    setOver(null);
    // Optimistic update so the card lands immediately.
    const next: Board = { ...board, cards: Object.fromEntries(Object.entries(board.cards).map(([c, list]) => [c, list.filter((x) => x.path !== d.path)])) };
    const card = board.cards[d.from]?.find((x) => x.path === d.path);
    if (card) {
      const list = [...next.cards[col]];
      const fromIdx = board.cards[col].findIndex((x) => x.path === d.path);
      const at = d.from === col && fromIdx > -1 && fromIdx < index ? index - 1 : index;
      list.splice(at, 0, card);
      next.cards[col] = list;
      setBoard(next);
      try {
        setBoard(await api.moveCard(d.path, board.name, col, at));
      } catch (e) {
        s.toast(errText(e), "err");
        void load();
      }
    }
  };

  const addCard = async (col: string) => {
    const t = newTitle.trim();
    setAdding(null);
    setNewTitle("");
    if (!t || !board) return;
    try {
      await api.addCard(board.name, t, col);
      await load();
      await s.refresh();
    } catch (e) {
      s.toast(errText(e), "err");
    }
  };

  const colMenu = (e: React.MouseEvent, col: string) => {
    if (!board) return;
    const i = board.columns.indexOf(col);
    const setCols = async (cols: string[]) => {
      try {
        setBoard(await api.setColumns(board.name, cols));
      } catch (err) {
        s.toast(errText(err), "err");
      }
    };
    openMenu(e, [
      {
        label: "Rename column",
        icon: <Pencil size={15} />,
        onClick: async () => {
          const n = await s.prompt("Rename column", { value: col, confirmLabel: "Rename" });
          if (!n || n === col || board.columns.includes(n)) return;
          // Move cards to the new name, then drop the old column.
          const cols = [...board.columns];
          cols.splice(i, 0, n);
          await api.setColumns(board.name, cols);
          for (const c of board.cards[col]) await api.moveCard(c.path, board.name, n);
          await setCols(cols.filter((c) => c !== col));
        },
      },
      ...(i > 0 ? [{ label: "Move left", icon: <ArrowLeft size={15} />, onClick: () => setCols(swap(board.columns, i, i - 1)) }] : []),
      ...(i < board.columns.length - 1 ? [{ label: "Move right", icon: <ArrowRight size={15} />, onClick: () => setCols(swap(board.columns, i, i + 1)) }] : []),
      "sep" as const,
      {
        label: "Delete column",
        icon: <Trash2 size={15} />,
        danger: true,
        onClick: async () => {
          if (board.columns.length < 2) return s.toast("A board needs at least one column", "err");
          if (!(await s.confirm(`Delete “${col}”?`, { message: `Its ${board.cards[col].length} card(s) move to “${board.columns.find((c) => c !== col)}”. No notes are deleted.`, confirmLabel: "Delete column", danger: true }))) return;
          await setCols(board.columns.filter((c) => c !== col));
        },
      },
    ]);
  };

  const cardMenu = (e: React.MouseEvent, path: string) =>
    openMenu(e, [
      { label: "Open note", icon: <FileText size={15} />, onClick: () => s.openNote(path) },
      {
        label: "Remove from board",
        icon: <X size={15} />,
        onClick: async () => {
          await api.removeCard(path);
          await load();
        },
      },
      "sep",
      {
        label: "Move note to trash",
        icon: <Trash2 size={15} />,
        danger: true,
        onClick: async () => {
          if (!(await s.confirm("Move this note to trash?", { confirmLabel: "Move to trash", danger: true }))) return;
          await api.deleteNote(path);
          await load();
          await s.refresh();
        },
      },
    ]);

  if (error)
    return (
      <div className="empty">
        <div>
          <h2>Board not found</h2>
          <p>{error}</p>
        </div>
      </div>
    );
  if (!board) return null;

  const total = Object.values(board.cards).reduce((a, l) => a + l.length, 0);

  const addColumn = async () => {
    const n = await s.prompt("New list", { placeholder: "List name", confirmLabel: "Add" });
    if (!n || board.columns.includes(n)) return;
    setBoard(await api.setColumns(board.name, [...board.columns, n]));
  };

  const toolbar = (
    <ToolbarSlot>
      <div className="seg board-mode">
        {(
          [
            ["kanban", SquareKanban, "Kanban"],
            ["whiteboard", Presentation, "Whiteboard"],
          ] as const
        ).map(([m, Icon, label]) => (
          <button key={m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
            {mode === m && <motion.span layoutId={`seg-${board.name}`} className="seg-bg" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>
      <span className="tb-sep" />
      <span className="pill tb-count">{total} cards</span>
      <button
        className="icon-btn"
        title="More"
        onClick={(e) =>
          openMenu(e, [
            { label: "New List", icon: <Plus size={15} />, onClick: addColumn },
            { label: "Open Board as Note", icon: <FileText size={15} />, onClick: () => s.openNote(board.path) },
            { label: "Open in Obsidian", icon: <ExternalLink size={15} />, onClick: () => api.openInObsidian(mode === "whiteboard" ? board.path.replace(/\.md$/, ".canvas") : board.path) },
          ])
        }
      >
        <MoreHorizontal size={17} strokeWidth={1.75} />
      </button>
    </ToolbarSlot>
  );

  if (mode === "whiteboard")
    return (
      <>
        {toolbar}
        <Whiteboard board={board.name} />
      </>
    );

  return (
    <div className="board">
      {toolbar}
      <div className="board-cols">
        {board.columns.map((col) => {
          const cards = board.cards[col] ?? [];
          return (
            <div
              key={col}
              className={`board-col ${over?.col === col ? "drag-over" : ""}`}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                if (!over || over.col !== col) setOver({ col, index: cards.length });
              }}
              onDrop={(e) => {
                e.preventDefault();
                void drop(col, over?.col === col ? over.index : cards.length);
              }}
            >
              <div className="col-head">
                <span className="col-dot" />
                <b>{col}</b>
                <span className="count">{cards.length}</span>
                <div className="spacer" />
                <button className="icon-btn sm" onClick={() => (setAdding(col), setNewTitle(""))} title="Add card">
                  <Plus size={15} />
                </button>
                <button className="icon-btn sm" onClick={(e) => colMenu(e, col)}>
                  <MoreHorizontal size={15} />
                </button>
              </div>
              <div className="col-cards">
                <AnimatePresence initial={false}>
                  {cards.map((c, i) => (
                    <motion.div
                      key={c.path}
                      layout
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: drag?.path === c.path ? 0.35 : 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      transition={{ type: "spring", stiffness: 500, damping: 36 }}
                    >
                      {over?.col === col && over.index === i && drag && drag.path !== c.path && <div className="drop-line" />}
                      <div
                        className="kcard"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", c.title);
                          setDrag({ path: c.path, from: col });
                        }}
                        onDragEnd={() => (setDrag(null), setOver(null))}
                        onDragOver={(e) => {
                          if (!drag) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                          const idx = e.clientY < r.top + r.height / 2 ? i : i + 1;
                          if (over?.col !== col || over.index !== idx) setOver({ col, index: idx });
                        }}
                        onClick={() => s.openNote(c.path)}
                        onContextMenu={(e) => cardMenu(e, c.path)}
                      >
                        {c.cover && <div className="kcard-cover" style={{ backgroundImage: `url("${vaultUrl(c.cover)}")` }} />}
                        <div className="kcard-title">{c.title}</div>
                        {c.preview && <div className="kcard-preview">{c.preview}</div>}
                        {c.tasks && (
                          <div className={`kcard-meta ${c.tasks.done === c.tasks.total ? "done" : ""}`}>
                            <CheckSquare size={12} /> {c.tasks.done}/{c.tasks.total}
                          </div>
                        )}
                        {c.tags.length > 0 && (
                          <div className="kcard-tags">
                            {c.tags.slice(0, 4).map((t) => (
                              <span key={t} className="pill accent">
                                #{t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
                {over?.col === col && over.index === cards.length && drag && <div className="drop-line" />}
                {adding === col ? (
                  <input
                    className="text-input kcard-new"
                    autoFocus
                    placeholder="Card title, then Enter"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void addCard(col);
                      if (e.key === "Escape") setAdding(null);
                    }}
                    onBlur={() => addCard(col)}
                  />
                ) : (
                  <button className="kcard-add" onClick={() => (setAdding(col), setNewTitle(""))}>
                    <Plus size={14} /> Add card
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <button className="board-col-add" onClick={addColumn}>
          <Plus size={15} /> Add another list
        </button>
      </div>
    </div>
  );
}

function swap<T>(arr: T[], a: number, b: number): T[] {
  const c = [...arr];
  [c[a], c[b]] = [c[b], c[a]];
  return c;
}
