// Version history for one note: pick an earlier version, see what changed, restore it.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X, RotateCcw, History, Copy } from "lucide-react";
import { api, HistoryEntry, DiffLine } from "../api";
import { useStore, errText } from "../store";

const when = (t: number) => {
  const d = new Date(t);
  const today = new Date();
  const same = d.toDateString() === today.toDateString();
  return same ? `Today, ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}` : d.toLocaleString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric", hour: "2-digit", minute: "2-digit" });
};

export function HistoryPanel() {
  const s = useStore();
  const path = s.historyFor;
  const [list, setList] = useState<HistoryEntry[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [diff, setDiff] = useState<DiffLine[] | null>(null);
  const [onlyChanges, setOnlyChanges] = useState(true);

  useEffect(() => {
    setList(null);
    setSel(null);
    setDiff(null);
    if (!path) return;
    void api.historyList(path).then((l) => {
      setList(l);
      if (l[0]) setSel(l[0].id);
    });
  }, [path]);
  useEffect(() => {
    if (!path || !sel) return;
    setDiff(null);
    void api.historyDiff(path, sel).then(setDiff);
  }, [path, sel]);

  const close = () => s.setHistoryFor(null);
  const restore = async () => {
    if (!path || !sel) return;
    try {
      await api.historyRestore(path, sel);
      window.dispatchEvent(new CustomEvent("ember:reload-note", { detail: path }));
      s.toast("Restored. The version you replaced is in the history too.", "ok");
      close();
    } catch (e) {
      s.toast(errText(e), "err");
    }
  };

  // Show changed lines with a little context around them.
  const rows: (DiffLine | "gap")[] = [];
  if (diff) {
    if (!onlyChanges) rows.push(...diff);
    else {
      const keep = new Set<number>();
      diff.forEach((d, i) => {
        if (d.kind !== "same") for (let k = i - 2; k <= i + 2; k++) keep.add(k);
      });
      let last = -1;
      diff.forEach((d, i) => {
        if (!keep.has(i)) return;
        if (last >= 0 && i > last + 1) rows.push("gap");
        rows.push(d);
        last = i;
      });
    }
  }
  const added = diff?.filter((d) => d.kind === "add").length ?? 0;
  const removed = diff?.filter((d) => d.kind === "del").length ?? 0;

  return (
    <AnimatePresence>
      {path && (
        <>
          <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
          <motion.div
            className="modal hist-win glass glass-strong"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 480, damping: 36 }}
          >
            <div className="modal-head">
              <h3>
                <History size={16} /> Version history · {path.replace(/\.md$/, "").split("/").pop()}
              </h3>
              <button className="icon-btn" onClick={close} title="Close">
                <X size={16} />
              </button>
            </div>
            <div className="hist-body">
              <div className="hist-list">
                {list === null && <p className="muted">Loading…</p>}
                {list?.length === 0 && <p className="muted">No earlier versions yet. Ember keeps one every few minutes while you write, and one before every AI edit.</p>}
                {list?.map((h) => (
                  <button key={h.id} className={`hist-item ${sel === h.id ? "on" : ""}`} onClick={() => setSel(h.id)}>
                    <b>{when(h.time)}</b>
                    <span>{(h.size / 1024).toFixed(1)} KB</span>
                  </button>
                ))}
              </div>
              <div className="hist-diff">
                {sel && (
                  <div className="hist-diff-head">
                    <span>
                      Compared with now: <i className="add">+{added}</i> <i className="del">−{removed}</i> lines
                    </span>
                    <label>
                      <input type="checkbox" checked={onlyChanges} onChange={(e) => setOnlyChanges(e.target.checked)} /> Only changes
                    </label>
                  </div>
                )}
                <pre>
                  {rows.map((r, i) =>
                    r === "gap" ? (
                      <div key={i} className="gap">
                        ⋯
                      </div>
                    ) : (
                      <div key={i} className={r.kind}>
                        <span>{r.kind === "add" ? "+" : r.kind === "del" ? "−" : " "}</span>
                        {r.text || " "}
                      </div>
                    ),
                  )}
                  {diff && !added && !removed && <div className="muted">This version is the same as the note now.</div>}
                </pre>
              </div>
            </div>
            <div className="modal-foot">
              <span className="muted">Green lines are in the note now; red lines were in this version.</span>
              <span className="spacer" />
              <button
                className="btn"
                disabled={!sel}
                onClick={async () => {
                  if (!path || !sel) return;
                  await navigator.clipboard.writeText(await api.historyRead(path, sel));
                  s.toast("Copied this version", "ok");
                }}
              >
                <Copy size={14} /> Copy text
              </button>
              <button className="btn primary" disabled={!sel || (!added && !removed)} onClick={restore}>
                <RotateCcw size={14} /> Restore this version
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
