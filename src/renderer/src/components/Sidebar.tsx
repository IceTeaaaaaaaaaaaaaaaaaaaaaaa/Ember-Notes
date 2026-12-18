import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Home,
  SquarePen,
  Pin,
  SquareKanban as Kanban,
  Folder,
  FolderOpen,
  FileText,
  ChevronDown,
  Plus,
  Trash2,
  Pencil,
  PinOff,
  FolderPlus,
  ExternalLink,
  CalendarDays,
  Network,
  SquarePlus,
  Columns2,
  LayoutTemplate,
  Hash,
} from "lucide-react";
import { useStore, errText, View } from "../store";
import { api, NoteMeta } from "../api";
import { openMenu } from "./ContextMenu";
import { MOD } from "../lib/platform";

const HIDDEN_FOLDERS = new Set(["attachments"]);

interface TreeNode {
  name: string;
  path: string;
  folders: TreeNode[];
  notes: NoteMeta[];
}

function buildTree(folders: string[], notes: NoteMeta[]): TreeNode {
  const root: TreeNode = { name: "", path: "", folders: [], notes: [] };
  const byPath = new Map<string, TreeNode>([["", root]]);
  const ensure = (p: string): TreeNode => {
    if (byPath.has(p)) return byPath.get(p)!;
    const parent = ensure(p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
    const node: TreeNode = { name: p.split("/").pop()!, path: p, folders: [], notes: [] };
    parent.folders.push(node);
    byPath.set(p, node);
    return node;
  };
  for (const f of folders) if (!HIDDEN_FOLDERS.has(f.split("/")[0])) ensure(f);
  for (const n of notes) {
    if (HIDDEN_FOLDERS.has(n.folder.split("/")[0])) continue;
    ensure(n.folder).notes.push(n);
  }
  const sort = (n: TreeNode) => {
    n.folders.sort((a, b) => a.name.localeCompare(b.name));
    n.notes.sort((a, b) => a.title.localeCompare(b.title));
    n.folders.forEach(sort);
  };
  sort(root);
  return root;
}

function Section({ id, title, children, onAdd }: { id: string; title: string; icon?: React.ReactNode; children: React.ReactNode; onAdd?: () => void }) {
  const [open, setOpen] = useState(() => localStorage.getItem(`ember.sec.${id}`) !== "0");
  const toggle = () => {
    setOpen(!open);
    localStorage.setItem(`ember.sec.${id}`, open ? "0" : "1");
  };
  return (
    <div className="section">
      <div className={`section-head ${open ? "" : "closed"}`} onClick={toggle}>
        {title}
        <span className="spacer" />
        {onAdd && (
          <button
            className="icon-btn sm add"
            title={`New ${title.toLowerCase().replace(/s$/, "")}`}
            onClick={(e) => {
              e.stopPropagation();
              onAdd();
            }}
          >
            <Plus size={14} />
          </button>
        )}
        <ChevronDown size={13} className="chev" style={{ marginLeft: 0 }} />
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
            style={{ overflow: "hidden" }}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Sidebar() {
  const s = useStore();
  const tree = useMemo(() => buildTree(s.folders, s.notes), [s.folders, s.notes]);
  const byPath = useMemo(() => new Map(s.notes.map((n) => [n.path, n])), [s.notes]);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const activePath = s.view.kind === "note" ? s.view.path : null;

  const rename = async (n: NoteMeta) => {
    const name = await s.prompt("Rename note", { value: n.title, confirmLabel: "Rename" });
    if (!name || name === n.title) return;
    try {
      const meta = await api.moveNote(n.path, (n.folder ? n.folder + "/" : "") + name + ".md");
      await s.refresh();
      if (activePath === n.path) s.openNote(meta.path);
    } catch (e) {
      s.toast(errText(e), "err");
    }
  };

  const noteMenu = (e: React.MouseEvent, n: NoteMeta) => {
    const pinned = s.vaultState.pinned.includes(n.path);
    openMenu(e, [
      { label: "Open in new tab", icon: <SquarePlus size={16} />, onClick: () => s.openInNewTab({ kind: "note", path: n.path }) },
      { label: "Open in split view", icon: <Columns2 size={16} />, onClick: () => s.openInSplit({ kind: "note", path: n.path }) },
      "sep",
      { label: "Rename", icon: <Pencil size={16} />, onClick: () => rename(n) },
      {
        label: pinned ? "Unpin" : "Pin",
        icon: pinned ? <PinOff size={16} /> : <Pin size={16} />,
        onClick: async () => {
          await api.pin(n.path, !pinned);
          await s.refresh();
        },
      },
      { label: "Open in Obsidian", icon: <ExternalLink size={16} />, onClick: () => api.openInObsidian(n.path) },
      "sep",
      {
        label: "Move to trash",
        icon: <Trash2 size={16} />,
        danger: true,
        onClick: async () => {
          if (!(await s.confirm(`Move “${n.title}” to trash?`, { message: "It goes to the vault's .trash folder.", confirmLabel: "Move to trash", danger: true }))) return;
          await api.deleteNote(n.path);
          if (activePath === n.path) s.setView({ kind: "empty" });
          await s.refresh();
        },
      },
    ]);
  };

  const folderMenu = (e: React.MouseEvent, folder: string) =>
    openMenu(e, [
      { label: "New note here", icon: <SquarePen size={16} />, onClick: () => s.newNote(folder) },
      { label: "New from template…", icon: <LayoutTemplate size={16} />, onClick: () => s.openTemplates("new", folder) },
      {
        label: "New folder",
        icon: <FolderPlus size={16} />,
        onClick: async () => {
          const name = await s.prompt("New folder", { placeholder: "Folder name", confirmLabel: "Create" });
          if (!name) return;
          await api.createFolder((folder ? folder + "/" : "") + name.replace(/[\\/:*?"<>|]/g, " ").trim());
          await s.refresh();
        },
      },
    ]);

  const dropOn = async (folder: string, e: React.DragEvent) => {
    e.preventDefault();
    setDropTarget(null);
    const p = e.dataTransfer.getData("application/x-ember-note");
    if (!p) return;
    const n = byPath.get(p);
    if (!n || n.folder === folder) return;
    try {
      const meta = await api.moveNote(p, (folder ? folder + "/" : "") + n.title + ".md");
      await s.refresh();
      if (activePath === p) s.openNote(meta.path);
      s.toast(`Moved to ${folder || "vault root"}`, "ok");
    } catch (err) {
      s.toast(errText(err), "err");
    }
  };

  const NoteItem = ({ n, icon }: { n: NoteMeta; icon?: React.ReactNode }) => (
    <div
      className={`item ${activePath === n.path ? "active" : ""}`}
      onClick={(e) => (e.ctrlKey || e.metaKey ? s.openInNewTab({ kind: "note", path: n.path }) : s.openNote(n.path))}
      onMouseDown={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          s.openInNewTab({ kind: "note", path: n.path });
        }
      }}
      onContextMenu={(e) => noteMenu(e, n)}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-ember-note", n.path);
        e.dataTransfer.effectAllowed = "move";
      }}
      title={n.path}
    >
      {icon ?? <FileText size={16} />}
      <span className="label">{n.title}</span>
    </div>
  );

  const FolderItem = ({ node }: { node: TreeNode }) => {
    const [open, setOpen] = useState(() => localStorage.getItem(`ember.f.${node.path}`) === "1");
    const toggle = () => {
      setOpen(!open);
      localStorage.setItem(`ember.f.${node.path}`, open ? "0" : "1");
    };
    return (
      <>
        <div
          className={`item ${dropTarget === node.path ? "drop-target" : ""}`}
          onClick={toggle}
          onContextMenu={(e) => folderMenu(e, node.path)}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("application/x-ember-note")) {
              e.preventDefault();
              setDropTarget(node.path);
            }
          }}
          onDragLeave={() => setDropTarget((t) => (t === node.path ? null : t))}
          onDrop={(e) => dropOn(node.path, e)}
        >
          {open ? <FolderOpen size={16} /> : <Folder size={16} />}
          <span className="label">{node.name}</span>
          <span className="count">{countNotes(node)}</span>
        </div>
        {open && (
          <div className="tree-children">
            <TreeBody node={node} />
          </div>
        )}
      </>
    );
  };

  const TreeBody = ({ node }: { node: TreeNode }) => (
    <>
      {node.folders.map((f) => (
        <FolderItem key={f.path} node={f} />
      ))}
      {node.notes.map((n) => (
        <NoteItem key={n.path} n={n} />
      ))}
    </>
  );

  const pinned = s.vaultState.pinned.map((p) => byPath.get(p)).filter(Boolean) as NoteMeta[];

  const http = s.mcp?.http.running;
  const tunnelOn = s.mcp?.tunnel.state === "on";

  return (
    <aside className="sidebar">
      <div className="sidebar-scroll">
        <div className="side-nav">
          {(
            [
              ["empty", "Home", Home],
              ["calendar", "Calendar", CalendarDays],
              ["graph", "Graph", Network],
              ["tags", "Tags", Hash],
              ["trash", "Trash", Trash2],
            ] as const
          ).map(([kind, label, Icon]) => {
            const on = s.view.kind === kind;
            return (
              <button key={kind} className={`item nav-row ${on ? "active" : ""}`} onClick={() => s.setView({ kind } as View)}>
                {on && <motion.span layoutId="nav-glide" className="glide lq" transition={{ type: "spring", stiffness: 480, damping: 38 }} />}
                <Icon size={17} strokeWidth={1.9} />
                <span className="label">{label}</span>
              </button>
            );
          })}
        </div>
        {pinned.length > 0 && (
          <Section id="pinned" title="Pinned" icon={<Pin size={11} />}>
            {pinned.map((n) => (
              <NoteItem key={n.path} n={n} icon={<Pin size={16} />} />
            ))}
          </Section>
        )}
        {s.boards.length > 0 && (
        <Section id="boards" title="Boards" icon={<Kanban size={11} />} onAdd={() => s.newBoard()}>
          {s.boards.map((b) => (
            <div
              key={b.path}
              className={`item ${s.view.kind === "board" && s.view.name === b.name ? "active" : ""}`}
              onClick={(e) => (e.ctrlKey || e.metaKey ? s.openInNewTab({ kind: "board", name: b.name }) : s.openBoard(b.name))}
              onContextMenu={(e) =>
                openMenu(e, [
                  { label: "Open in new tab", icon: <SquarePlus size={16} />, onClick: () => s.openInNewTab({ kind: "board", name: b.name }) },
                  { label: "Open in split view", icon: <Columns2 size={16} />, onClick: () => s.openInSplit({ kind: "board", name: b.name }) },
                ])
              }
            >
              <Kanban size={16} />
              <span className="label">{b.name}</span>
            </div>
          ))}
        </Section>
        )}
        <Section id="folders" title={s.vaultName || "Notes"} icon={<Folder size={11} />} onAdd={() => s.newNote()}>
          <div
            onContextMenu={(e) => e.target === e.currentTarget && folderMenu(e, "")}
            onDragOver={(e) => {
              if (e.target === e.currentTarget && e.dataTransfer.types.includes("application/x-ember-note")) e.preventDefault();
            }}
            onDrop={(e) => e.target === e.currentTarget && dropOn("", e)}
            style={{ paddingBottom: 30 }}
          >
            <TreeBody node={tree} />
          </div>
        </Section>
      </div>
      <div className="sidebar-foot">
        <div className="ai-chip lq" onClick={() => s.openSettings("Connect AI")} title="Connect AI agents">
          <span key={s.mcpPulse} className={`dot ${tunnelOn ? "warn" : http ? "live" : ""} ${s.mcpPulse ? "pulse" : ""}`} />
          {tunnelOn ? "AI connected · public tunnel" : http ? "AI ready · MCP" : "MCP off"}
        </div>
      </div>
    </aside>
  );
}

function countNotes(n: TreeNode): number {
  return n.notes.length + n.folders.reduce((a, f) => a + countNotes(f), 0);
}
