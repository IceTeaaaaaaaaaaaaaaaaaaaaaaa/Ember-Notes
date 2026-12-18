// Home: the Ember Music home layout — greeting, a big number, a glass pill, round glass
// actions, tag chips and the notes you touched last.
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { SquarePen, CalendarDays, LayoutTemplate, Sparkles, FileText } from "lucide-react";
import { useStore } from "../store";
import { api } from "../api";

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
};

export function EmptyView() {
  const s = useStore();
  const [tags, setTags] = useState<{ tag: string; n: number }[]>([]);
  useEffect(() => {
    api
      .tagIndex()
      .then((ix) => setTags(ix.map((t) => ({ tag: t.tag, n: t.notes.length })).sort((a, b) => b.n - a.n).slice(0, 14)))
      .catch(() => {});
  }, [s.changeTick]);

  const dayStart = new Date().setHours(0, 0, 0, 0);
  const today = s.notes.filter((n) => n.mtime >= dayStart).length;
  const recent = [...s.notes].sort((a, b) => b.mtime - a.mtime).slice(0, 8);
  const actions = [
    { label: "New note", icon: <SquarePen size={22} />, run: () => s.newNote() },
    { label: "Today", icon: <CalendarDays size={22} />, run: () => void s.openDaily() },
    { label: "Templates", icon: <LayoutTemplate size={22} />, run: () => s.openTemplates("new") },
    { label: "Themes", icon: <Sparkles size={22} />, run: () => s.openSettings("Appearance") },
  ];

  return (
    <div className="home">
      <section className="home-hero">
        <div className="hh-label">{greeting()}</div>
        <div className="hh-big">
          {s.notes.length}
          <small> {s.notes.length === 1 ? "note" : "notes"}</small>
        </div>
        <div className="hh-sub">
          {today === 0 ? "nothing edited yet today" : `${today} edited today`}
          {s.boards.length ? ` · ${s.boards.length} ${s.boards.length === 1 ? "board" : "boards"}` : ""}
        </div>
        <button className="hh-pill lq" onClick={() => void s.openDaily()}>
          Today's note
        </button>
        <div className="hh-actions">
          {actions.map((a, i) => (
            <motion.button
              key={a.label}
              className="hh-act"
              onClick={a.run}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 + i * 0.05, type: "spring", stiffness: 420, damping: 30 }}
            >
              <span className="hh-ico lq">{a.icon}</span>
              <span>{a.label}</span>
            </motion.button>
          ))}
        </div>
      </section>

      {tags.length > 0 && (
        <div className="chips">
          {tags.map((t) => (
            <button key={t.tag} className="chip" onClick={() => s.setView({ kind: "tags", tag: t.tag })}>
              #{t.tag}
            </button>
          ))}
        </div>
      )}

      {recent.length > 0 && (
        <section className="home-shelf">
          <h3>Jump back in</h3>
          <div className="home-grid">
            {recent.map((n) => (
              <button key={n.path} className="home-note" onClick={() => s.openNote(n.path)}>
                <span className="hn-ico">
                  <FileText size={18} />
                </span>
                <span className="hn-text">
                  <b>{n.title}</b>
                  <small>
                    {n.folder ? `${n.folder} · ` : ""}
                    {ago(n.mtime)}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
