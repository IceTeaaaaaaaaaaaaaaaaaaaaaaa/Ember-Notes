import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "../store";
import { Logo } from "./Logo";

export function Dialog() {
  const s = useStore();
  const d = s.dialog;
  const [value, setValue] = useState("");
  useEffect(() => setValue(d?.value ?? ""), [d]);

  const ok = () => s.closeDialog(d?.kind === "prompt" ? value.trim() || null : true);
  return (
    <AnimatePresence>
      {d && (
        <>
          <motion.div className="scrim" style={{ zIndex: 59 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => s.closeDialog(null)} />
          <motion.div
            className="dialog glass glass-strong"
            initial={{ opacity: 0, scale: 1.08 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 520, damping: 32 }}
            onKeyDown={(e) => {
              if (e.key === "Escape") s.closeDialog(null);
              if (e.key === "Enter") ok();
            }}
          >
            <div className="alert-icon">
              <Logo size={52} tile />
            </div>
            <h3>{d.title}</h3>
            {d.message && <p>{d.message}</p>}
            {d.kind === "prompt" && (
              <input
                className="text-input"
                style={{ width: "100%" }}
                autoFocus
                value={value}
                type={d.inputType ?? "text"}
                placeholder={d.placeholder}
                onChange={(e) => setValue(e.target.value)}
                onFocus={(e) => e.target.select()}
              />
            )}
            <div className="actions">
              <button className="btn" onClick={() => s.closeDialog(null)}>
                Cancel
              </button>
              <button className={`btn ${d.danger ? "danger-fill" : "primary"}`} autoFocus={d.kind === "confirm"} onClick={ok}>
                {d.confirmLabel ?? "OK"}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
