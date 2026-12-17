// Trash: notes deleted from Ember (the vault's .trash folder). Restore puts them back where they were.
import { useEffect, useState } from "react";
import { Trash2, RotateCcw, FileText } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { api, TrashItem } from "../api";
import { useStore, errText } from "../store";
import { ToolbarSlot } from "./Toolbar";

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString();
};

export function TrashView() {
  const s = useStore();
  const [items, setItems] = useState<TrashItem[] | null>(null);
  const load = () => void api.listTrash().then(setItems).catch(() => setItems([]));
  useEffect(load, [s.changeTick.n]);

  const restore = async (t: TrashItem) => {
    try {
      const meta = await api.restoreFromTrash(t.name);
      setItems((x) => x?.filter((i) => i.name !== t.name) ?? null);
      await s.refresh();
      s.toast(`Restored “${meta.title}”`, "ok");
    } catch (e) {
      s.toast(errText(e), "err");
    }
  };
  const purge = async (t?: TrashItem) => {
    const ok = await s.confirm(t ? `Delete “${t.title}” forever?` : "Empty the Trash?", {
      message: t ? "This can't be undone." : `${items?.length ?? 0} notes will be deleted for good. This can't be undone.`,
      confirmLabel: t ? "Delete forever" : "Empty Trash",
      danger: true,
    });
    if (!ok) return;
    await api.purgeTrash(t?.name);
    load();
  };

  return (
    <div className="trash-view">
      {!!items?.length && (
        <ToolbarSlot>
          <button className="btn sm danger" onClick={() => purge()}>
            <Trash2 size={14} /> Empty Trash
          </button>
        </ToolbarSlot>
      )}
      {items && !items.length && (
        <div className="soft-empty">
          <Trash2 size={28} />
          <b>Trash is empty</b>
          <span>Notes you delete land here, so you can bring them back.</span>
        </div>
      )}
      <div className="trash-list">
        <AnimatePresence initial={false}>
          {items?.map((t, i) => (
            <motion.div
              key={t.name}
              layout
              className="trash-item"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 20) * 0.02 } }}
              exit={{ opacity: 0, x: 40, height: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 36 }}
            >
              <FileText size={17} className="ti-icon" />
              <div className="ti-main">
                <b>{t.title}</b>
                <span className="muted">
                  {t.from.includes("/") ? `from ${t.from.slice(0, t.from.lastIndexOf("/"))} · ` : ""}
                  deleted {ago(t.deletedAt)}
                </span>
                {t.preview && <p>{t.preview}</p>}
              </div>
              <button className="btn sm" onClick={() => restore(t)}>
                <RotateCcw size={13} /> Restore
              </button>
              <button className="icon-btn sm" title="Delete forever" onClick={() => purge(t)}>
                <Trash2 size={14} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
