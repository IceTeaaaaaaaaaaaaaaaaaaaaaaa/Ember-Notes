// Unified macOS-style toolbar above the content: title, view controls and actions.
import { createPortal } from "react-dom";
import { useEffect, useState, ReactNode } from "react";
import { Maximize2, Minimize2, Pin, ExternalLink, Trash2, FolderOpen, MoreHorizontal, ListTree, Link2, Copy, Heading, History, FileDown, Globe, LayoutTemplate, Columns2, SquarePlus } from "lucide-react";
import { useStore, errText } from "../store";
import { noteToHtml } from "../lib/exporter";
import { api } from "../api";
import { MOD } from "../lib/platform";
import { openMenu } from "./ContextMenu";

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
  const title = s.view.kind === "note" ? parts[parts.length - 1] : s.view.kind === "board" ? s.view.name : s.view.kind === "graph" ? "Graph" : s.view.kind === "calendar" ? "Calendar" : s.view.kind === "tags" ? (s.view.tag ? `#${s.view.tag}` : "Tags") : s.view.kind === "trash" ? "Trash" : "";
  const sub = s.view.kind === "note" ? parts.slice(0, -1).join(" › ") || s.vaultName : s.view.kind === "board" ? "Board" : s.view.kind === "graph" ? "Notes and their links" : s.view.kind === "calendar" ? "Daily notes and due dates" : s.view.kind === "tags" ? "Notes grouped by tag" : s.view.kind === "trash" ? "Deleted notes you can bring back" : "";
  const exportAs = async (format: "pdf" | "html") => {
    if (!notePath) return;
    try {
      const { html, title: t } = await noteToHtml(notePath);
      const out = await api.exportDoc(html, t, format);
      if (out) s.toast(`Exported ${format === "pdf" ? "PDF" : "web page"}`, "ok");
    } catch (e) {
      s.toast(`Export failed: ${errText(e)}`, "err");
    }
  };

  const more = (e: React.MouseEvent) => {
    if (!notePath) return;
    openMenu(e, [
      { label: "Version history", icon: <History size={15} />, onClick: () => s.setHistoryFor(notePath) },
      "sep",
      { label: "Open in new tab", icon: <SquarePlus size={15} />, onClick: () => s.openInNewTab({ kind: "note", path: notePath }) },
      { label: "Open in split view", icon: <Columns2 size={15} />, onClick: () => s.openInSplit({ kind: "note", path: notePath }) },
      "sep",
      { label: "Export as PDF", icon: <FileDown size={15} />, onClick: () => exportAs("pdf") },
      { label: "Export as web page", icon: <Globe size={15} />, onClick: () => exportAs("html") },
      {
        label: "Save as template",
        icon: <LayoutTemplate size={15} />,
        onClick: async () => {
          await api.saveAsTemplate(notePath);
          await s.refresh();
          s.toast(`“${title}” is now a template`, "ok");
        },
      },
      "sep",
      {
        label: "Copy link",
        icon: <Link2 size={15} />,
        onClick: () => {
          void navigator.clipboard.writeText(`[[${title}]]`);
          s.toast(`Copied [[${title}]]`, "ok");
        },
      },
      {
        label: "Duplicate",
        icon: <Copy size={15} />,
        onClick: async () => {
          const n = await api.readNote(notePath);
          const folder = notePath.includes("/") ? notePath.slice(0, notePath.lastIndexOf("/")) : "";
          const copy = await api.createNote(`${title} copy`, n.content, folder);
          await s.refresh();
          s.openNote(copy.path);
        },
      },
      "sep",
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

  // Jump to any heading in the open note.
  const outline = (e: React.MouseEvent) => {
    const hs = [...document.querySelectorAll<HTMLElement>('.ember-editor .bn-block-content[data-content-type="heading"]')];
    if (!hs.length) return openMenu(e, [{ label: "No headings in this note", onClick: () => {} }]);
    openMenu(
      e,
      hs.slice(0, 40).map((h) => {
        const level = Number(h.getAttribute("data-level") || 1);
        return {
          label: `${"\u2003".repeat(level - 1)}${h.textContent?.trim() || "Untitled heading"}`,
          icon: <Heading size={14} />,
          onClick: () => h.scrollIntoView({ behavior: "smooth", block: "start" }),
        };
      }),
    );
  };

  return (
    <header className={`toolbar drag ${s.sidebarOpen ? "" : "solo"}`} onDoubleClick={(e) => e.target === e.currentTarget && api.windowControl("maximize")}>
      {title && !notePath && (
        <div className="tb-title">
          <b>{title}</b>
          {sub && <span>{sub}</span>}
        </div>
      )}
      <div className="spacer" />
      <div id="toolbar-slot" className="tb-group" />
      {notePath && (
        <div className="tb-group lq">
          <button className={`icon-btn ${s.focus ? "on" : ""}`} title={`${s.focus ? "Leave" : "Enter"} focus mode (${MOD}Shift+F)`} onClick={() => s.setFocus(!s.focus)}>
            {s.focus ? <Minimize2 size={16} strokeWidth={1.75} /> : <Maximize2 size={16} strokeWidth={1.75} />}
          </button>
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
          <button className="icon-btn" title="Outline" onClick={outline}>
            <ListTree size={16} strokeWidth={1.75} />
          </button>
          <button className="icon-btn" title="More" onClick={more}>
            <MoreHorizontal size={17} strokeWidth={1.75} />
          </button>
        </div>
      )}
    </header>
  );
}
