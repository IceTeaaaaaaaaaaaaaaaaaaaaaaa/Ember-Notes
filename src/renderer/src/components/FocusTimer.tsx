// Focus timer (Pomodoro) in the top bar, shown only while it runs (start: window event "ember:timer-start"): 25 min focus, 5 min break, with a progress ring.
import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Coffee } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "../store";
import { openMenu } from "./ContextMenu";

type Phase = "focus" | "break";
const LENGTH: Record<Phase, number> = { focus: 25 * 60, break: 5 * 60 };
const KEY = "ember.timer";

interface TimerState {
  phase: Phase;
  endsAt: number | null; // running when set
  left: number; // seconds left while paused
  rounds: number;
}

const load = (): TimerState | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
};

export function FocusTimer() {
  const s = useStore();
  const [st, setSt] = useState<TimerState | null>(load);
  const [, tick] = useState(0);
  const notified = useRef(false);

  useEffect(() => {
    if (st) localStorage.setItem(KEY, JSON.stringify(st));
    else localStorage.removeItem(KEY);
  }, [st]);

  useEffect(() => {
    if (!st?.endsAt) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [st?.endsAt]);

  const left = st ? (st.endsAt ? Math.max(0, Math.round((st.endsAt - Date.now()) / 1000)) : st.left) : 0;

  useEffect(() => {
    if (!st?.endsAt || left > 0) {
      notified.current = false;
      return;
    }
    if (notified.current) return;
    notified.current = true;
    const next: Phase = st.phase === "focus" ? "break" : "focus";
    const msg = st.phase === "focus" ? "Focus session done. Time for a 5 minute break." : "Break's over. Back to it!";
    s.toast(msg, "ok");
    try {
      if ("Notification" in window && Notification.permission === "granted") new Notification("Ember focus timer", { body: msg, silent: false });
    } catch {
      /* no notifications here */
    }
    setSt({ phase: next, endsAt: Date.now() + LENGTH[next] * 1000, left: LENGTH[next], rounds: st.rounds + (st.phase === "focus" ? 1 : 0) });
  }, [left, st, s]);

  const start = () => {
    if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
    setSt({ phase: "focus", endsAt: Date.now() + LENGTH.focus * 1000, left: LENGTH.focus, rounds: 0 });
  };
  useEffect(() => {
    const go = () => start();
    window.addEventListener("ember:timer-start", go);
    return () => window.removeEventListener("ember:timer-start", go);
  });
  const toggle = () => {
    if (!st) return start();
    if (st.endsAt) setSt({ ...st, endsAt: null, left });
    else setSt({ ...st, endsAt: Date.now() + st.left * 1000 });
  };

  if (!st) return null;

  const total = LENGTH[st.phase];
  const frac = 1 - left / total;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const R = 7.5;
  const C = 2 * Math.PI * R;

  return (
    <motion.button
      className={`timer-pill ${st.phase} ${st.endsAt ? "running" : "paused"}`}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      whileTap={{ scale: 0.95 }}
      title={st.endsAt ? "Pause (right-click for more)" : "Resume (right-click for more)"}
      onClick={toggle}
      onContextMenu={(e) =>
        openMenu(e, [
          { label: st.endsAt ? "Pause" : "Resume", icon: st.endsAt ? <Pause size={15} /> : <Play size={15} />, onClick: toggle },
          { label: "Restart focus", icon: <RotateCcw size={15} />, onClick: start },
          { label: "Take a break now", icon: <Coffee size={15} />, onClick: () => setSt({ ...st, phase: "break", endsAt: Date.now() + LENGTH.break * 1000, left: LENGTH.break }) },
          "sep",
          { label: "Stop timer", danger: true, onClick: () => setSt(null) },
        ])
      }
    >
      <svg width="18" height="18" viewBox="0 0 18 18" className="ring">
        <circle cx="9" cy="9" r={R} className="track" />
        <circle cx="9" cy="9" r={R} className="fill" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
      </svg>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={`${mm}:${ss}`} className="t" initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
          {mm}:{ss}
        </motion.span>
      </AnimatePresence>
      {st.phase === "break" && <Coffee size={13} />}
      {!st.endsAt && <Pause size={12} />}
    </motion.button>
  );
}
