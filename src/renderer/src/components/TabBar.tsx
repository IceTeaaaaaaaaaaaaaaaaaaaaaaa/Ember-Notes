// Tabs above the content. Drag to reorder, drag onto the right half to open side by side,
// middle-click or × to close.
import { useState } from "react";
import { X, Plus, FileText, SquareKanban, Network, CalendarDays, Sparkles, Columns2, Hash, Trash2 } from "lucide-react";
import { useStore, viewTitle, View } from "../store";
import { openMenu } from "./ContextMenu";

export const viewIcon = (v: View, size = 13) =>
  v.kind === "note" ? <FileText size={size} /> : v.kind === "board" ? <SquareKanban size={size} /> : v.kind === "graph" ? <Network size={size} /> : v.kind === "calendar" ? <CalendarDays size={size} /> : v.kind === "tags" ? <Hash size={size} /> : v.kind === "trash" ? <Trash2 size={size} /> : <Sparkles size={size} />;

/** Data type used when a tab is dragged, so the content area can offer the split drop zone. */
export const TAB_DRAG = "application/x-ember-tab";

export function TabBar() {
  const s = useStore();
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  if (s.tabs.length < 2) return null;
  return (
    <div className="tabbar">
      {s.tabs.map((t, i) => (
        <div
          key={i}
          className={`tab ${i === s.activeTab && s.activePane === "main" ? "on" : i === s.activeTab ? "cur" : ""} ${over === i && drag !== null && drag !== i ? "drop" : ""}`}
          draggable
          onDragStart={(e) => {
            setDrag(i);
            e.dataTransfer.setData(TAB_DRAG, String(i));
            e.dataTransfer.effectAllowed = "move";
          }}
          onDragEnd={() => (setDrag(null), setOver(null))}
          onDragOver={(e) => {
            if (drag === null) return;
            e.preventDefault();
            setOver(i);
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (drag !== null && drag !== i) s.moveTab(drag, i);
            setDrag(null);
            setOver(null);
          }}
          onMouseDown={(e) => {
            if (e.button === 1) {
              e.preventDefault();
              s.closeTab(i);
            }
          }}
          onClick={() => s.selectTab(i)}
          onContextMenu={(e) =>
            openMenu(e, [
              { label: "Open in split view", icon: <Columns2 size={15} />, onClick: () => s.openInSplit(t) },
              "sep",
              { label: "Close tab", onClick: () => s.closeTab(i) },
              {
                label: "Close other tabs",
                onClick: () => {
                  for (let j = s.tabs.length - 1; j >= 0; j--) if (j !== i) s.closeTab(j);
                },
              },
            ])
          }
          title={t.kind === "note" ? t.path : viewTitle(t)}
        >
          {viewIcon(t)}
          <span>{viewTitle(t)}</span>
          <button
            className="tab-x"
            title="Close tab (Ctrl W)"
            onClick={(e) => {
              e.stopPropagation();
              s.closeTab(i);
            }}
          >
            <X size={12} />
          </button>
        </div>
      ))}
      <button className="icon-btn sm tab-new" title="New tab (Ctrl T)" onClick={() => s.openInNewTab()}>
        <Plus size={14} />
      </button>
    </div>
  );
}
