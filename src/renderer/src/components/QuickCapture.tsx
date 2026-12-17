// The Quick capture popup (its own small window, opened by the global shortcut).
// Enter saves to today's daily note; Shift+Enter adds a line; Esc closes.
import { useEffect, useRef, useState } from "react";
import { CornerDownLeft } from "lucide-react";
import { api } from "../api";
import { applyAppearance } from "../lib/theme";
import { Logo } from "./Logo";

export function QuickCapture() {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    document.documentElement.classList.add("capture-mode");
    const theme = () =>
      void api.getConfig().then((c) => applyAppearance({ theme: c.theme, accent: c.accent, editorSize: c.editorSize, editorWidth: c.editorWidth }));
    theme();
    const off = api.onCaptureShow(() => {
      theme();
      setSaved(false);
      setTimeout(() => ref.current?.focus(), 20);
    });
    ref.current?.focus();
    return off;
  }, []);

  const save = async () => {
    if (!text.trim()) return void api.captureClose();
    await api.captureSave(text);
    setText("");
    setSaved(true);
  };

  return (
    <div className="capture glass glass-strong">
      <div className="capture-head">
        <Logo size={16} />
        <b>Quick capture</b>
        <span>{saved ? "Saved to today's note ✓" : "Goes to today's daily note"}</span>
      </div>
      <textarea
        ref={ref}
        value={text}
        placeholder="Type a thought, a task, a link…"
        onChange={(e) => (setText(e.target.value), setSaved(false))}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            void api.captureClose();
          } else if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void save();
          }
        }}
      />
      <div className="capture-foot">
        <span>
          <kbd>Shift</kbd>+<kbd>Enter</kbd> new line · <kbd>Esc</kbd> close
        </span>
        <button className="btn primary" onClick={save}>
          Save <CornerDownLeft size={13} />
        </button>
      </div>
    </div>
  );
}
