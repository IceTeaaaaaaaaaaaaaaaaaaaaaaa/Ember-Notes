import { AnimatePresence, motion } from "motion/react";
import { Bot, CheckCircle2, AlertCircle, Info } from "lucide-react";
import { useStore } from "../store";

const ICONS = { ai: Bot, ok: CheckCircle2, err: AlertCircle, info: Info };

export function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="toasts">
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon = ICONS[t.icon ?? "info"];
          return (
            <motion.div
              key={t.id}
              layout
              className="toast glass glass-strong"
              initial={{ opacity: 0, y: 16, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 500, damping: 32 }}
            >
              <Icon size={16} style={t.icon === "err" ? { color: "var(--danger)" } : undefined} />
              {t.text}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
