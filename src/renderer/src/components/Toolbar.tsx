// Unified macOS-style toolbar above the content: title, view controls and actions.
import { createPortal } from "react-dom";
import { useEffect, useState, ReactNode } from "react";
import { PanelLeft, Pin, Search, ExternalLink, Trash2, FolderOpen, MoreHorizontal, SquarePen } from "lucide-react";
import { useStore } from "../store";
import { api } from "../api";
import { openMenu } from "./ContextMenu";
import { MOD } from "../lib/platform";

/** Views put their own controls in the toolbar with <ToolbarSlot>. */
export function ToolbarSlot({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => setEl(document.getElementById("toolbar-slot")), []);
  return el ? createPortal(children, el) : null;
}

export function Toolbar() {
  const s = useStore();
  const notePath = s.view.kind === "note" ? s.view.path : null;
  const pinned = notePath ? s.vaultState.pinned.includes(notePath) : false;
  const parts = notePath ? notePath.replace(/\.md$/, "").split("/") : [];
  const title = s.view.kind === "note" ? parts[parts.length - 1] : s.view.kind === "board" ? s.view.name : "";
  const sub = s.view.kind === "note" ? parts.slice(0, -1).join(" › ") || s.vaultName : s.view.kind === "board" ? "Board" : "";

  const more = (e: React.MouseEvent) => {
    if (!notePath) return;
    openMenu(e, [
      { label: "Open in Obsidian", icon: <ExternalLink size={15} />, onClick: () => api.openInObsidian(notePath) },
      { label: "Show in folder", icon: <FolderOpen size={15} />, onClick: () => api.showFile(notePath) },
      "sep",
      {
        label: "Move to Trash",
        icon: <Trash2 size={15} />,
        danger: true,
        onClick: async () => {
          if (!(await s.confirm("Move this note to the Trash?", { message: "It goes to the vault's .trash folder and can be restored from there.", confirmLabel: "Move to Trash", danger: true }))) return;
          await api.deleteNote(notePath);
          s.setView({ kind: "empty" });
          await s.refresh();
          s.toast("Moved to Trash", "ok");
        },
      },
    ]);
  };

  return (
    <header className={`toolbar drag ${s.sidebarOpen ? "" : "solo"}`} onDoubleClick={(e) => e.target === e.currentTarget && api.windowControl("maximize")}>
      {!s.sidebarOpen && (
        <>
          <button className="icon-btn" title={`Show sidebar (${MOD}\\)`} onClick={() => s.setSidebarOpen(true)}>
            <PanelLeft size={17} strokeWidth={1.75} />
          </button>
          <button className="icon-btn" title={`New note (${MOD}N)`} onClick={() => s.newNote()}>
            <SquarePen size={17} strokeWidth={1.75} />
          </button>
        </>
      )}
      {title && (
        <div className="tb-title">
          <b>{title}</b>
          {sub && <span>{sub}</span>}
        </div>
      )}
      <div className="spacer" />
      <div id="toolbar-slot" className="tb-group" />
      {notePath && (
        <div className="tb-group">
          <button
            className={`icon-btn ${pinned ? "on" : ""}`}
            title={pinned ? "Unpin" : "Pin"}
            onClick={async () => {
              await api.pin(notePath, !pinned);
              await s.refresh();
            }}
          >
            <Pin size={16} strokeWidth={1.75} fill={pinned ? "currentColor" : "none"} />
          </button>
          <button className="icon-btn" title="More" onClick={more}>
            <MoreHorizontal size={17} strokeWidth={1.75} />
          </button>
        </div>
      )}
      <div className="tb-sep" />
      <button className="icon-btn" title={`Search (${MOD}K)`} onClick={() => s.setPaletteOpen(true)}>
        <Search size={16} strokeWidth={1.75} />
      </button>
    </header>
  );
}
