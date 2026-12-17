// Calendar: daily notes and due items by month, with an "Upcoming" list.
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CheckSquare, FileText, AlarmClock, CalendarDays } from "lucide-react";
import { api, DueItem } from "../api";
import { useStore, errText } from "../store";
import { ToolbarSlot } from "./Toolbar";
import { isoDate } from "../../../core/templates";

const DAILY = /^Daily\/(\d{4}-\d{2}-\d{2})\.md$/;

export function CalendarView({ pane = "main" }: { pane?: "main" | "split" }) {
  const s = useStore();
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [due, setDue] = useState<DueItem[]>([]);

  useEffect(() => {
    void api.dueList().then(setDue).catch(() => setDue([]));
  }, [s.changeTick.n, s.notes.length]);

  const dailies = useMemo(() => new Set(s.notes.map((n) => n.path.match(DAILY)?.[1]).filter(Boolean) as string[]), [s.notes]);
  const byDate = useMemo(() => {
    const m = new Map<string, DueItem[]>();
    for (const d of due) (m.get(d.date) ?? m.set(d.date, []).get(d.date)!).push(d);
    return m;
  }, [due]);

  const today = isoDate();
  const weekStart = 1; // Monday
  const first = new Date(month);
  const offset = (first.getDay() - weekStart + 7) % 7;
  const start = new Date(first);
  start.setDate(1 - offset);
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const names = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }));

  const openDay = async (iso: string) => {
    try {
      const p = await api.dailyFor(iso);
      await s.refresh();
      s.openNote(p);
    } catch (e) {
      s.toast(errText(e), "err");
    }
  };

  const upcoming = useMemo(() => {
    const limit = new Date();
    limit.setDate(limit.getDate() + 21);
    const end = isoDate(limit);
    return due.filter((d) => d.date <= end);
  }, [due]);

  const label = (d: DueItem) => (d.date < today ? "Overdue" : d.date === today ? "Today" : new Date(`${d.date}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }));

  const nav = (
    <div className="cal-nav">
      <button className="icon-btn" title="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
        <ChevronLeft size={16} />
      </button>
      <button className="text-btn" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
        Today
      </button>
      <button className="icon-btn" title="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
        <ChevronRight size={16} />
      </button>
    </div>
  );

  return (
    <div className="cal-wrap">
      {pane === "main" && <ToolbarSlot>{nav}</ToolbarSlot>}
      <div className="cal-main">
        <div className="cal-head">
          <h2>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>
          {pane !== "main" && nav}
        </div>
        <div className="cal-grid">
          {names.map((n) => (
            <div key={n} className="cal-dow">
              {n}
            </div>
          ))}
          {days.map((d) => {
            const iso = isoDate(d);
            const items = byDate.get(iso) ?? [];
            const other = d.getMonth() !== month.getMonth();
            return (
              <div
                key={iso}
                className={`cal-day ${other ? "other" : ""} ${iso === today ? "today" : ""} ${iso < today && items.length ? "late" : ""}`}
                onClick={() => void openDay(iso)}
                title={dailies.has(iso) ? "Open daily note" : "Create the daily note for this day"}
              >
                <div className="cal-num">
                  <span>{d.getDate()}</span>
                  {dailies.has(iso) && <FileText size={11} className="cal-has" />}
                </div>
                {items.slice(0, 3).map((it, i) => (
                  <div
                    key={i}
                    className={`cal-item ${it.kind}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      s.openNote(it.path);
                    }}
                    title={`${it.text} — ${it.title}`}
                  >
                    {it.time && <b>{it.time}</b>} {it.text}
                  </div>
                ))}
                {items.length > 3 && <div className="cal-more">+{items.length - 3} more</div>}
              </div>
            );
          })}
        </div>
      </div>
      <aside className="cal-side">
        <h4>
          <AlarmClock size={13} /> Upcoming
        </h4>
        {upcoming.length === 0 && (
          <p className="cal-empty">
            Nothing due. Add a date to a checklist item with <code>/due</code>, or give a board card a due date.
          </p>
        )}
        {upcoming.map((it, i) => (
          <div key={i} className={`cal-up ${it.date < today ? "late" : it.date === today ? "now" : ""}`} onClick={() => s.openNote(it.path)}>
            {it.kind === "task" ? <CheckSquare size={14} /> : <CalendarDays size={14} />}
            <div>
              <div className="cal-up-text">{it.text}</div>
              <div className="cal-up-sub">
                {label(it)}
                {it.time ? ` · ${it.time}` : ""}
                {it.kind === "task" ? ` · ${it.title}` : ""}
              </div>
            </div>
          </div>
        ))}
      </aside>
    </div>
  );
}
