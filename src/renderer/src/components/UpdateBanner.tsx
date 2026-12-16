// Slim bar under the toolbar when a new version is ready (or, on macOS, available to download).
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Download, RotateCw, X } from "lucide-react";
import { api } from "../api";
import { useUpdate } from "../lib/useUpdate";

export function UpdateBanner() {
  const u = useUpdate();
  const [dismissed, setDismissed] = useState("");
  const show = (u.state === "ready" || u.state === "available") && dismissed !== u.version;
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="update-banner"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 38, opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 40 }}
        >
          <span className="dot warn" />
          <span>
            {u.state === "ready" ? (
              <>
                <b>Ember {u.version}</b> is ready. Restart to finish updating.
              </>
            ) : (
              <>
                <b>Ember {u.version}</b> is available.
              </>
            )}
          </span>
          <div className="spacer" />
          <button className="btn primary" onClick={() => api.installUpdate()}>
            {u.state === "ready" ? <RotateCw size={13} /> : <Download size={13} />}
            {u.state === "ready" ? "Restart Now" : "Download"}
          </button>
          <button className="icon-btn sm" title="Later" onClick={() => setDismissed(u.version)}>
            <X size={14} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
