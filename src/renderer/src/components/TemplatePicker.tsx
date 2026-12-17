// Template gallery: new note from a template, insert one into the open note, or create a board.
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import * as Icons from "lucide-react";
import { Search, X, FilePlus2, SquareKanban } from "lucide-react";
import { api, Template, BoardPreset } from "../api";
import { useStore } from "../store";
import { fillTemplate } from "../../../core/templates";
import { splitFrontmatter } from "../editor/markdown";

const icon = (name: string, size = 18) => {
  const C = (Icons as unknown as Record<string, React.ComponentType<{ size?: number }>>)[name] ?? Icons.FileText;
  return <C size={size} />;
};
const CATS = ["All", "Everyday", "School", "Work", "Game dev", "Home & life", "Mine"] as const;

export function TemplatePicker() {
  const s = useStore();
  const open = s.templatePicker;
  const [list, setList] = useState<Template[]>([]);
  const [presets, setPresets] = useState<BoardPreset[]>([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<(typeof CATS)[number]>("All");

  useEffect(() => {
    if (!open) return;
    setQ("");
    setCat("All");
    void api.listTemplates().then(setList);
    void api.boardPresets().then(setPresets);
  }, [open]);

  const shown = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return list.filter(
      (t) =>
        (cat === "All" || (cat === "Mine" ? !!t.path : t.category === cat && !t.path)) &&
        (!ql || t.name.toLowerCase().includes(ql) || t.description.toLowerCase().includes(ql)),
    );
  }, [list, q, cat]);

  const close = s.closeTemplates;
  const pick = async (t: Template) => {
    close();
    if (open?.mode === "insert") {
      const body = splitFrontmatter(t.body).body;
      window.dispatchEvent(new CustomEvent("ember:insert-template", { detail: fillTemplate(body, { title: "" }) }));
    } else await s.newFromTemplate(t, open?.folder);
  };

  const board = open?.mode === "board";
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
          <motion.div
            className="modal tpl-win glass glass-strong"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 480, damping: 36 }}
            onKeyDown={(e) => e.key === "Escape" && close()}
          >
            <div className="modal-head">
              <h3>{board ? "New board" : open.mode === "insert" ? "Insert a template" : "New note from a template"}</h3>
              <button className="icon-btn" onClick={close} title="Close">
                <X size={16} />
              </button>
            </div>
            {board ? (
              <div className="tpl-grid">
                {presets.map((p) => (
                  <button
                    key={p.id}
                    className="tpl-card"
                    onClick={() => {
                      close();
                      void s.newBoardFrom(p);
                    }}
                  >
                    <div className="tpl-icon">{p.cards === "bug" ? icon("Bug") : <SquareKanban size={18} />}</div>
                    <b>{p.name}</b>
                    <span>{p.description}</span>
                    <div className="tpl-cols">
                      {p.columns.map((c) => (
                        <i key={c}>{c}</i>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div className="tpl-bar">
                  <div className="tpl-search">
                    <Search size={14} />
                    <input autoFocus value={q} placeholder="Search templates…" onChange={(e) => setQ(e.target.value)} />
                  </div>
                  <div className="tpl-cats">
                    {CATS.filter((c) => c !== "Mine" || list.some((t) => t.path)).map((c) => (
                      <button key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="tpl-grid">
                  {open.mode === "new" && cat === "All" && !q && (
                    <button
                      className="tpl-card"
                      onClick={() => {
                        close();
                        void s.newNote(open.folder ?? "");
                      }}
                    >
                      <div className="tpl-icon">
                        <FilePlus2 size={18} />
                      </div>
                      <b>Blank note</b>
                      <span>Start from nothing.</span>
                    </button>
                  )}
                  {shown.map((t) => (
                    <button key={t.id} className="tpl-card" onClick={() => void pick(t)}>
                      <div className="tpl-icon">{icon(t.icon)}</div>
                      <b>{t.name}</b>
                      <span>{t.description}</span>
                      {t.path && <em>Your template</em>}
                    </button>
                  ))}
                </div>
                <p className="tpl-hint">Make your own: open any note, then ⋯ → Save as template. Your templates live in the vault's Templates folder.</p>
              </>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
