// Tags: every #tag in the vault as a chip cloud; pick one to see its notes.
import { useEffect, useMemo, useState } from "react";
import { Hash, FileText, Search } from "lucide-react";
import { motion } from "motion/react";
import { api } from "../api";
import { useStore } from "../store";

type TagRow = { tag: string; notes: { path: string; title: string }[] };

export function TagsView({ tag }: { tag?: string }) {
  const s = useStore();
  const [rows, setRows] = useState<TagRow[] | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    void api.tagIndex().then(setRows).catch(() => setRows([]));
  }, [s.changeTick.n, s.notes.length]);

  const shown = useMemo(() => (rows ?? []).filter((r) => r.tag.toLowerCase().includes(q.trim().toLowerCase().replace(/^#/, ""))), [rows, q]);
  const max = Math.max(1, ...(rows ?? []).map((r) => r.notes.length));
  const current = tag ? rows?.find((r) => r.tag === tag) : undefined;
  const pick = (t?: string) => s.setView({ kind: "tags", tag: t });

  return (
    <div className="tags-view">
      <div className="tags-search">
        <Search size={15} />
        <input placeholder="Filter tags" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted">{rows ? `${rows.length} tags` : ""}</span>
      </div>
      {rows && !rows.length && (
        <div className="soft-empty">
          <Hash size={28} />
          <b>No tags yet</b>
          <span>Type #something in a note, or add tags in its properties.</span>
        </div>
      )}
      <div className="tag-cloud">
        {shown.map((r, i) => (
          <motion.button
            key={r.tag}
            className={`tag-chip ${tag === r.tag ? "on" : ""}`}
            style={{ ["--w" as string]: String(0.35 + (0.65 * r.notes.length) / max) }}
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: Math.min(i, 30) * 0.012, type: "spring", stiffness: 500, damping: 32 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => pick(tag === r.tag ? undefined : r.tag)}
          >
            <Hash size={12} />
            {r.tag}
            <span className="n">{r.notes.length}</span>
          </motion.button>
        ))}
      </div>
      {current && (
        <motion.div key={current.tag} className="tag-notes" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 420, damping: 36 }}>
          <h3>
            <Hash size={16} />
            {current.tag}
            <span className="muted">{current.notes.length === 1 ? "1 note" : `${current.notes.length} notes`}</span>
          </h3>
          {current.notes.map((n, i) => (
            <motion.button
              key={n.path}
              className="tag-note"
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: Math.min(i, 20) * 0.02 }}
              onClick={() => s.openNote(n.path)}
            >
              <FileText size={15} />
              <span>{n.title}</span>
              <span className="muted path">{n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : ""}</span>
            </motion.button>
          ))}
        </motion.div>
      )}
    </div>
  );
}
