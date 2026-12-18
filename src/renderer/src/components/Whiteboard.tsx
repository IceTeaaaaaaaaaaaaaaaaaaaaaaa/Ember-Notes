// Free-form whiteboard for a board: cards, stickies, text, sections, images, links and arrows on an
// infinite dotted canvas. Saved as an Obsidian .canvas (JSON Canvas) file next to the board note.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  MousePointer2,
  Hand,
  StickyNote,
  Type,
  Group,
  Spline,
  ImagePlus,
  Link2,
  Minus,
  Plus,
  Maximize,
  Trash2,
  FileText,
  Copy,
  ArrowUpToLine,
  ArrowDownToLine,
  Pencil,
  X,
  CheckSquare,
} from "lucide-react";
import { useStore, errText } from "../store";
import { api, vaultUrl, Canvas, CanvasNode, CanvasEdge, CanvasSide, Whiteboard as WB, LinkPreview } from "../api";
import { openMenu, MenuItem } from "./ContextMenu";
import { MOD } from "../lib/platform";

type Tool = "select" | "hand" | "sticky" | "text" | "section" | "connect";
interface View {
  x: number;
  y: number;
  zoom: number;
}
type Gesture =
  | { kind: "pan"; sx: number; sy: number; vx: number; vy: number }
  | { kind: "move"; sx: number; sy: number; start: Map<string, { x: number; y: number }>; moved: boolean }
  | { kind: "resize"; id: string; sx: number; sy: number; w: number; h: number; moved: boolean }
  | { kind: "marquee"; x0: number; y0: number; base: Set<string> }
  | { kind: "connect"; from: string; fromSide?: CanvasSide };

/** Obsidian's preset colors, in Apple's palette. */
export const WB_COLORS: Record<string, string> = { "1": "#ff453a", "2": "#ff9f0a", "3": "#ffd60a", "4": "#30d158", "5": "#64d2ff", "6": "#bf5af2" };
const colorOf = (c?: string) => (c ? (WB_COLORS[c] ?? c) : undefined);
const IMAGE_RE = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 3;
const newId = () => Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10);
const clone = (c: Canvas): Canvas => ({ nodes: c.nodes.map((n) => ({ ...n })), edges: c.edges.map((e) => ({ ...e })) });
const previews = new Map<string, Promise<LinkPreview | null>>();

function sidePoint(n: CanvasNode, side: CanvasSide) {
  if (side === "top") return { x: n.x + n.width / 2, y: n.y };
  if (side === "bottom") return { x: n.x + n.width / 2, y: n.y + n.height };
  if (side === "left") return { x: n.x, y: n.y + n.height / 2 };
  return { x: n.x + n.width, y: n.y + n.height / 2 };
}
function bestSides(a: CanvasNode, b: CanvasNode): [CanvasSide, CanvasSide] {
  const dx = b.x + b.width / 2 - (a.x + a.width / 2);
  const dy = b.y + b.height / 2 - (a.y + a.height / 2);
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? ["right", "left"] : ["left", "right"];
  return dy > 0 ? ["bottom", "top"] : ["top", "bottom"];
}
const NORMAL: Record<CanvasSide, [number, number]> = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
function edgePath(p: { x: number; y: number }, ps: CanvasSide, q: { x: number; y: number }, qs?: CanvasSide) {
  const d = Math.max(40, Math.hypot(q.x - p.x, q.y - p.y) / 2.5);
  const c1 = { x: p.x + NORMAL[ps][0] * d, y: p.y + NORMAL[ps][1] * d };
  const c2 = qs ? { x: q.x + NORMAL[qs][0] * d, y: q.y + NORMAL[qs][1] * d } : q;
  return `M${p.x},${p.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${q.x},${q.y}`;
}

export function Whiteboard({ board }: { board: string }) {
  const s = useStore();
  const [wb, setWb] = useState<WB | null>(null);
  const [canvas, setCanvas] = useState<Canvas>({ nodes: [], edges: [] });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [tool, setTool] = useState<Tool>("select");
  const [view, setView] = useState<View | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(`ember.wbview.${board}`) ?? "null");
    } catch {
      return null;
    }
  });
  const [editing, setEditing] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [draft, setDraft] = useState<{ from: string; fromSide?: CanvasSide; x: number; y: number } | null>(null);
  const [space, setSpace] = useState(false);
  const [dropping, setDropping] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastSaved = useRef("");
  const pending = useRef<Canvas | null>(null);
  /** Nothing is saved until the file has been read, so an empty first render can't overwrite it. */
  const loaded = useRef(false);
  const history = useRef<{ past: Canvas[]; future: Canvas[] }>({ past: [], future: [] });
  const gesture = useRef<Gesture | null>(null);
  const live = useRef({ canvas, view, sel, tool, space, editing });
  live.current = { canvas, view, sel, tool, space, editing };
  const v = view ?? { x: 0, y: 0, zoom: 1 };

  // ---------- load + save ----------
  const load = useCallback(async () => {
    try {
      const w = await api.getWhiteboard(board);
      setWb(w);
      const json = JSON.stringify(w.canvas);
      if (!loaded.current || (json !== lastSaved.current && !pending.current)) {
        lastSaved.current = json;
        loaded.current = true;
        setCanvas(w.canvas);
      }
    } catch (e) {
      s.toast(errText(e), "err");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board]);
  useEffect(() => {
    void load();
  }, [load]);
  const tickAtMount = useRef(s.changeTick.n);
  useEffect(() => {
    if (gesture.current || s.changeTick.n === tickAtMount.current) return;
    if (s.changeTick.paths.some((p) => p.endsWith(".canvas") || p.startsWith("Boards/") || p.startsWith("attachments/"))) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.changeTick]);

  const flush = useCallback(() => {
    const c = pending.current;
    if (!c) return;
    pending.current = null;
    lastSaved.current = JSON.stringify(c);
    void api.saveWhiteboard(board, c).catch((e) => s.toast(errText(e), "err"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board]);
  useEffect(() => {
    if (!loaded.current || JSON.stringify(canvas) === lastSaved.current) return;
    pending.current = canvas;
    const t = setTimeout(flush, 350);
    return () => clearTimeout(t);
  }, [canvas, flush]);
  useEffect(() => () => flush(), [flush]);

  useEffect(() => {
    if (view) localStorage.setItem(`ember.wbview.${board}`, JSON.stringify(view));
  }, [view, board]);

  /** Apply a change, remembering the previous state for undo. */
  const commit = useCallback((next: Canvas) => {
    history.current.past.push(live.current.canvas);
    if (history.current.past.length > 100) history.current.past.shift();
    history.current.future = [];
    setCanvas(next);
  }, []);
  const undo = () => {
    const prev = history.current.past.pop();
    if (!prev) return;
    history.current.future.push(live.current.canvas);
    setCanvas(prev);
  };
  const redo = () => {
    const next = history.current.future.pop();
    if (!next) return;
    history.current.past.push(live.current.canvas);
    setCanvas(next);
  };

  // ---------- geometry ----------
  const toWorld = (cx: number, cy: number) => {
    const r = rootRef.current!.getBoundingClientRect();
    const cv = live.current.view ?? { x: 0, y: 0, zoom: 1 };
    return { x: (cx - r.left - cv.x) / cv.zoom, y: (cy - r.top - cv.y) / cv.zoom };
  };
  const fit = useCallback((c: Canvas = live.current.canvas) => {
    const el = rootRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!c.nodes.length) return setView({ x: r.width / 2 - 150, y: r.height / 2 - 100, zoom: 1 });
    const x0 = Math.min(...c.nodes.map((n) => n.x));
    const y0 = Math.min(...c.nodes.map((n) => n.y));
    const x1 = Math.max(...c.nodes.map((n) => n.x + n.width));
    const y1 = Math.max(...c.nodes.map((n) => n.y + n.height));
    const zoom = Math.min(1.2, Math.max(MIN_ZOOM, Math.min((r.width - 160) / (x1 - x0), (r.height - 200) / (y1 - y0))));
    setView({ zoom, x: (r.width - (x1 - x0) * zoom) / 2 - x0 * zoom, y: (r.height - 60 - (y1 - y0) * zoom) / 2 - y0 * zoom });
  }, []);
  // First visit: frame everything once the whiteboard has loaded.
  const fitted = useRef(!!view);
  useLayoutEffect(() => {
    if (fitted.current || !wb || !loaded.current) return;
    fitted.current = true;
    fit(canvas);
  }, [wb, canvas, fit]);
  const zoomBy = (factor: number, cx?: number, cy?: number) => {
    const r = rootRef.current!.getBoundingClientRect();
    const px = cx ?? r.left + r.width / 2;
    const py = cy ?? r.top + r.height / 2;
    setView((cur) => {
      const c = cur ?? { x: 0, y: 0, zoom: 1 };
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.zoom * factor));
      const k = zoom / c.zoom;
      return { zoom, x: px - r.left - (px - r.left - c.x) * k, y: py - r.top - (py - r.top - c.y) * k };
    });
  };

  // Wheel: pan, or zoom with Ctrl/⌘ (and trackpad pinch). Needs a non-passive listener.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest(".wb-edit")) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0025)), e.clientX, e.clientY);
      else setView((c) => ({ ...(c ?? { x: 0, y: 0, zoom: 1 }), x: (c?.x ?? 0) - (e.shiftKey ? e.deltaY : e.deltaX), y: (c?.y ?? 0) - (e.shiftKey ? 0 : e.deltaY) }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- creating things ----------
  const addNode = (node: Omit<CanvasNode, "id">, edit = false) => {
    const n = { id: newId(), ...node } as CanvasNode;
    commit({ ...live.current.canvas, nodes: [...live.current.canvas.nodes, n] });
    setSel(new Set([n.id]));
    if (edit) setEditing(n.id);
    setTool("select");
    return n;
  };
  const centerWorld = () => {
    const r = rootRef.current!.getBoundingClientRect();
    return toWorld(r.left + r.width / 2, r.top + r.height / 2);
  };
  const createAt = (t: Tool, at: { x: number; y: number }) => {
    const p = { x: Math.round(at.x), y: Math.round(at.y) };
    if (t === "sticky") addNode({ type: "text", text: "", color: "3", x: p.x - 100, y: p.y - 90, width: 200, height: 180 }, true);
    else if (t === "text") addNode({ type: "text", text: "", x: p.x - 10, y: p.y - 20, width: 240, height: 60 }, true);
    else if (t === "section") addNode({ type: "group", label: "Section", x: p.x - 200, y: p.y - 150, width: 400, height: 300 });
  };
  const addImageFiles = async (files: File[], at: { x: number; y: number }) => {
    let dx = 0;
    for (const f of files) {
      if (!f.type.startsWith("image/")) continue;
      const rel = await api.saveAttachment(f.name || "image.png", new Uint8Array(await f.arrayBuffer()));
      const dims = await new Promise<{ w: number; h: number }>((res) => {
        const img = new Image();
        img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => res({ w: 400, h: 300 });
        img.src = vaultUrl(rel);
      });
      const k = Math.min(1, 420 / Math.max(dims.w, dims.h));
      addNode({ type: "file", file: rel, x: at.x + dx, y: at.y, width: Math.round(dims.w * k), height: Math.round(dims.h * k) });
      dx += Math.round(dims.w * k) + 24;
    }
  };
  const addLink = async () => {
    const url = await s.prompt("Add a link", { placeholder: "https://…", confirmLabel: "Add" });
    if (!url) return;
    const href = /^https?:\/\//.test(url) ? url : `https://${url}`;
    const c = centerWorld();
    addNode({ type: "link", url: href, x: c.x - 160, y: c.y - 60, width: 320, height: 120 });
  };

  // ---------- editing selection ----------
  const deleteSelection = () => {
    const ids = live.current.sel;
    if (!ids.size) return;
    const isCard = (n: CanvasNode) => n.type === "file" && !!wb?.cards[n.file ?? ""];
    const cardHit = live.current.canvas.nodes.some((n) => ids.has(n.id) && isCard(n));
    const nodes = live.current.canvas.nodes.filter((n) => !ids.has(n.id) || isCard(n));
    const keep = new Set(nodes.map((n) => n.id));
    const edges = live.current.canvas.edges.filter((e) => !ids.has("e:" + e.id) && keep.has(e.fromNode) && keep.has(e.toNode));
    commit({ nodes, edges });
    setSel(new Set());
    if (cardHit) s.toast("Cards stay on the whiteboard while they're on the board. Right-click a card to remove it from the board.", "info");
  };
  const duplicateSelection = () => {
    const ids = live.current.sel;
    const copies = live.current.canvas.nodes
      .filter((n) => ids.has(n.id) && !(n.type === "file" && wb?.cards[n.file ?? ""]))
      .map((n) => ({ ...n, id: newId(), x: n.x + 30, y: n.y + 30 }));
    if (!copies.length) return;
    commit({ ...live.current.canvas, nodes: [...live.current.canvas.nodes, ...copies] });
    setSel(new Set(copies.map((c) => c.id)));
  };
  const patchNode = (id: string, patch: Partial<CanvasNode>) =>
    commit({ ...live.current.canvas, nodes: live.current.canvas.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) });
  const restack = (id: string, front: boolean) => {
    const n = live.current.canvas.nodes.find((x) => x.id === id);
    if (!n) return;
    const rest = live.current.canvas.nodes.filter((x) => x.id !== id);
    commit({ ...live.current.canvas, nodes: front ? [...rest, n] : [n, ...rest] });
  };

  // ---------- keyboard ----------
  useEffect(() => {
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e.target) || s.paletteOpen || s.settingsOpen || s.dialog) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === " ") {
        e.preventDefault();
        setSpace(true);
      } else if (e.key === "Delete" || e.key === "Backspace") deleteSelection();
      else if (e.key === "Escape") {
        setSel(new Set());
        setTool("select");
      } else if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && k === "y") redo();
      else if (mod && k === "a") {
        e.preventDefault();
        setSel(new Set(live.current.canvas.nodes.map((n) => n.id)));
      } else if (mod && k === "d") {
        e.preventDefault();
        duplicateSelection();
      } else if (mod && (k === "=" || k === "+")) {
        e.preventDefault();
        zoomBy(1.2);
      } else if (mod && k === "-") {
        e.preventDefault();
        zoomBy(1 / 1.2);
      } else if (mod && k === "0") {
        e.preventDefault();
        fit();
      } else if (!mod && e.key.startsWith("Arrow") && live.current.sel.size) {
        e.preventDefault();
        const step = e.shiftKey ? 20 : 2;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        commit({ ...live.current.canvas, nodes: live.current.canvas.nodes.map((n) => (live.current.sel.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)) });
      } else if (!mod) {
        const map: Record<string, Tool> = { v: "select", h: "hand", s: "sticky", t: "text", g: "section", c: "connect" };
        if (map[k]) setTool(map[k]);
      }
    };
    const up = (e: KeyboardEvent) => e.key === " " && setSpace(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  });

  // ---------- pointer gestures ----------
  const startGesture = (g: Gesture) => {
    gesture.current = g;
    const move = (e: PointerEvent) => {
      const cur = gesture.current;
      if (!cur) return;
      const z = live.current.view?.zoom ?? 1;
      if (cur.kind === "pan") setView((c) => ({ ...(c ?? { x: 0, y: 0, zoom: 1 }), x: cur.vx + e.clientX - cur.sx, y: cur.vy + e.clientY - cur.sy }));
      else if (cur.kind === "move") {
        const dx = (e.clientX - cur.sx) / z;
        const dy = (e.clientY - cur.sy) / z;
        if (!cur.moved && Math.hypot(dx, dy) * z < 3) return;
        if (!cur.moved) {
          cur.moved = true;
          history.current.past.push(live.current.canvas);
          history.current.future = [];
        }
        setCanvas((c) => ({ ...c, nodes: c.nodes.map((n) => (cur.start.has(n.id) ? { ...n, x: Math.round(cur.start.get(n.id)!.x + dx), y: Math.round(cur.start.get(n.id)!.y + dy) } : n)) }));
      } else if (cur.kind === "resize") {
        if (!cur.moved) {
          cur.moved = true;
          history.current.past.push(live.current.canvas);
          history.current.future = [];
        }
        const w = Math.max(80, Math.round(cur.w + (e.clientX - cur.sx) / z));
        const h = Math.max(40, Math.round(cur.h + (e.clientY - cur.sy) / z));
        setCanvas((c) => ({ ...c, nodes: c.nodes.map((n) => (n.id === cur.id ? { ...n, width: w, height: h } : n)) }));
      } else if (cur.kind === "marquee") {
        const p = toWorld(e.clientX, e.clientY);
        const m = { x0: cur.x0, y0: cur.y0, x1: p.x, y1: p.y };
        setMarquee(m);
        const [ax, bx] = [Math.min(m.x0, m.x1), Math.max(m.x0, m.x1)];
        const [ay, by] = [Math.min(m.y0, m.y1), Math.max(m.y0, m.y1)];
        const hit = live.current.canvas.nodes.filter((n) => n.x < bx && n.x + n.width > ax && n.y < by && n.y + n.height > ay && n.type !== "group");
        setSel(new Set([...cur.base, ...hit.map((n) => n.id)]));
      } else if (cur.kind === "connect") {
        const p = toWorld(e.clientX, e.clientY);
        setDraft({ from: cur.from, fromSide: cur.fromSide, x: p.x, y: p.y });
      }
    };
    const up = (e: PointerEvent) => {
      const cur = gesture.current;
      gesture.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setMarquee(null);
      if (cur?.kind === "connect") {
        setDraft(null);
        const target = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-node-id]")?.dataset.nodeId;
        const c = live.current.canvas;
        const a = c.nodes.find((n) => n.id === cur.from);
        const b = c.nodes.find((n) => n.id === target);
        if (a && b && a.id !== b.id) {
          const [fs, ts] = bestSides(a, b);
          const edge: CanvasEdge = { id: newId(), fromNode: a.id, fromSide: cur.fromSide ?? fs, toNode: b.id, toSide: ts, toEnd: "arrow" };
          commit({ ...c, edges: [...c.edges, edge] });
          setSel(new Set(["e:" + edge.id]));
        }
        if (live.current.tool === "connect") setTool("select");
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onBackgroundDown = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    setEditing(null);
    const t = live.current.tool;
    if (e.button === 1 || space || t === "hand") {
      e.preventDefault();
      return startGesture({ kind: "pan", sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y });
    }
    if (t === "sticky" || t === "text" || t === "section") return createAt(t, toWorld(e.clientX, e.clientY));
    const p = toWorld(e.clientX, e.clientY);
    const base = e.shiftKey ? new Set(sel) : new Set<string>();
    setSel(base);
    startGesture({ kind: "marquee", x0: p.x, y0: p.y, base });
  };

  const onNodeDown = (e: React.PointerEvent, n: CanvasNode) => {
    if (e.button === 2 || editing === n.id) return;
    e.stopPropagation();
    if (e.button === 1 || space || tool === "hand") return startGesture({ kind: "pan", sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y });
    if (tool === "connect") return startGesture({ kind: "connect", from: n.id });
    if (tool === "sticky" || tool === "text" || tool === "section") return createAt(tool, toWorld(e.clientX, e.clientY));
    setEditing(null);
    let next = sel;
    if (e.shiftKey) {
      next = new Set(sel);
      if (next.has(n.id)) next.delete(n.id);
      else next.add(n.id);
    } else if (!sel.has(n.id)) next = new Set([n.id]);
    setSel(next);
    // Moving a section carries everything inside it.
    const start = new Map<string, { x: number; y: number }>();
    for (const m of canvas.nodes) {
      if (!next.has(m.id)) continue;
      start.set(m.id, { x: m.x, y: m.y });
      if (m.type === "group")
        for (const inner of canvas.nodes)
          if (inner !== m && inner.x >= m.x && inner.y >= m.y && inner.x + inner.width <= m.x + m.width && inner.y + inner.height <= m.y + m.height) start.set(inner.id, { x: inner.x, y: inner.y });
    }
    startGesture({ kind: "move", sx: e.clientX, sy: e.clientY, start, moved: false });
  };

  // ---------- menus ----------
  const nodeMenu = (e: React.MouseEvent, n: CanvasNode) => {
    if (!sel.has(n.id)) setSel(new Set([n.id]));
    const card = n.type === "file" ? wb?.cards[n.file ?? ""] : undefined;
    const items: MenuItem[] = [];
    if (n.type === "file" && n.file?.endsWith(".md")) items.push({ label: "Open Note", icon: <FileText size={15} />, onClick: () => s.openNote(n.file!) });
    if (n.type === "text") items.push({ label: "Edit Text", icon: <Pencil size={15} />, onClick: () => setEditing(n.id) });
    if (n.type === "group")
      items.push({
        label: "Rename Section",
        icon: <Pencil size={15} />,
        onClick: async () => {
          const label = await s.prompt("Rename section", { value: n.label ?? "", confirmLabel: "Rename" });
          if (label !== null) patchNode(n.id, { label });
        },
      });
    if (n.type === "link" && n.url) items.push({ label: "Open Link", icon: <Link2 size={15} />, onClick: () => api.openExternal(n.url!) });
    items.push(
      { label: "Bring to Front", icon: <ArrowUpToLine size={15} />, onClick: () => restack(n.id, true) },
      { label: "Send to Back", icon: <ArrowDownToLine size={15} />, onClick: () => restack(n.id, false) },
    );
    if (!card) items.push({ label: "Duplicate", icon: <Copy size={15} />, onClick: duplicateSelection });
    items.push("sep");
    if (card)
      items.push({
        label: "Remove from Board",
        icon: <X size={15} />,
        onClick: async () => {
          await api.removeCard(n.file!);
          await load();
        },
      });
    else items.push({ label: "Delete", icon: <Trash2 size={15} />, danger: true, onClick: deleteSelection });
    openMenu(e, items);
  };
  const edgeMenu = (e: React.MouseEvent, edge: CanvasEdge) => {
    setSel(new Set(["e:" + edge.id]));
    openMenu(e, [
      {
        label: edge.label ? "Edit Label" : "Add Label",
        icon: <Pencil size={15} />,
        onClick: async () => {
          const label = await s.prompt("Arrow label", { value: edge.label ?? "", confirmLabel: "Save" });
          if (label === null) return;
          commit({ ...canvas, edges: canvas.edges.map((x) => (x.id === edge.id ? { ...x, label: label || undefined } : x)) });
        },
      },
      "sep",
      { label: "Delete Arrow", icon: <Trash2 size={15} />, danger: true, onClick: deleteSelection },
    ]);
  };

  // ---------- render ----------
  const byId = useMemo(() => new Map(canvas.nodes.map((n) => [n.id, n])), [canvas.nodes]);
  const ordered = useMemo(() => [...canvas.nodes.filter((n) => n.type === "group"), ...canvas.nodes.filter((n) => n.type !== "group")], [canvas.nodes]);
  const single = sel.size === 1 ? byId.get([...sel][0]) : undefined;
  const cursor = space || tool === "hand" ? "grab" : tool === "select" ? "default" : "crosshair";

  return (
    <div
      ref={rootRef}
      className={`wb ${dropping ? "dropping" : ""}`}
      style={{ cursor, "--dot-size": `${22 * v.zoom}px ${22 * v.zoom}px`, "--dot-pos": `${v.x}px ${v.y}px` } as React.CSSProperties}
      onPointerDown={onBackgroundDown}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("[data-node-id], .wb-tools, .wb-zoom, .wb-float")) return;
        createAt("sticky", toWorld(e.clientX, e.clientY));
      }}
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => {
        const t = e.dataTransfer.types;
        if (t.includes("Files") || t.includes("application/x-ember-note")) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDropping(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setDropping(false);
        const p = toWorld(e.clientX, e.clientY);
        const note = e.dataTransfer.getData("application/x-ember-note");
        if (note) return void addNode({ type: "file", file: note, x: p.x - 130, y: p.y - 70, width: 260, height: 140 });
        try {
          await addImageFiles([...e.dataTransfer.files], p);
        } catch (err) {
          s.toast(errText(err), "err");
        }
      }}
    >
      <div className="wb-world" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.zoom})` }}>
        <svg className="wb-edges" width="1" height="1">
          <defs>
            <marker id="wb-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="context-stroke" />
            </marker>
          </defs>
          {canvas.edges.map((edge) => {
            const a = byId.get(edge.fromNode);
            const b = byId.get(edge.toNode);
            if (!a || !b) return null;
            const [fs, ts] = bestSides(a, b);
            const fSide = edge.fromSide ?? fs;
            const tSide = edge.toSide ?? ts;
            const p = sidePoint(a, fSide);
            const q = sidePoint(b, tSide);
            const d = edgePath(p, fSide, q, tSide);
            const on = sel.has("e:" + edge.id);
            const stroke = on ? "var(--accent)" : (colorOf(edge.color) ?? "rgba(235,235,245,0.55)");
            return (
              <g key={edge.id}>
                <path
                  d={d}
                  className="wb-edge-hit"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSel(new Set(["e:" + edge.id]));
                  }}
                  onContextMenu={(e) => edgeMenu(e, edge)}
                />
                <path d={d} fill="none" stroke={stroke} strokeWidth={2} markerEnd={edge.toEnd === "none" ? undefined : "url(#wb-arrow)"} markerStart={edge.fromEnd === "arrow" ? "url(#wb-arrow)" : undefined} pointerEvents="none" />
                {edge.label && (
                  <foreignObject x={(p.x + q.x) / 2 - 80} y={(p.y + q.y) / 2 - 14} width="160" height="28" pointerEvents="none">
                    <div className="wb-edge-label">{edge.label}</div>
                  </foreignObject>
                )}
              </g>
            );
          })}
          {draft &&
            (() => {
              const a = byId.get(draft.from);
              if (!a) return null;
              const side = draft.fromSide ?? bestSides(a, { ...a, x: draft.x, y: draft.y, width: 0, height: 0 })[0];
              return <path d={edgePath(sidePoint(a, side), side, draft)} fill="none" stroke="var(--accent)" strokeWidth={2} strokeDasharray="6 5" markerEnd="url(#wb-arrow)" />;
            })()}
        </svg>

        {ordered.map((n) => (
          <WbNode
            key={n.id}
            n={n}
            wb={wb}
            selected={sel.has(n.id)}
            editing={editing === n.id}
            onDown={(e) => onNodeDown(e, n)}
            onMenu={(e) => nodeMenu(e, n)}
            onOpen={() => {
              if (n.type === "text") setEditing(n.id);
              else if (n.type === "file" && n.file?.endsWith(".md")) s.openNote(n.file);
              else if (n.type === "link" && n.url) void api.openExternal(n.url);
              else if (n.type === "group")
                void s.prompt("Rename section", { value: n.label ?? "", confirmLabel: "Rename" }).then((label) => label !== null && patchNode(n.id, { label }));
            }}
            onText={(text) => {
              setEditing(null);
              if (!text.trim() && !n.text) {
                commit({ ...canvas, nodes: canvas.nodes.filter((x) => x.id !== n.id) });
                setSel(new Set());
              } else if (text !== n.text) patchNode(n.id, { text });
            }}
            onResizeDown={(e) => {
              e.stopPropagation();
              startGesture({ kind: "resize", id: n.id, sx: e.clientX, sy: e.clientY, w: n.width, h: n.height, moved: false });
            }}
            onConnectDown={(e, side) => {
              e.stopPropagation();
              startGesture({ kind: "connect", from: n.id, fromSide: side });
            }}
          />
        ))}

        {marquee && (
          <div
            className="wb-marquee"
            style={{
              left: Math.min(marquee.x0, marquee.x1),
              top: Math.min(marquee.y0, marquee.y1),
              width: Math.abs(marquee.x1 - marquee.x0),
              height: Math.abs(marquee.y1 - marquee.y0),
            }}
          />
        )}
      </div>

      {/* color bar above a selected sticky, text or section */}
      {single && !editing && (single.type === "text" || single.type === "group") && !gesture.current && (
        <div
          className="wb-float glass"
          style={{ left: v.x + (single.x + single.width / 2) * v.zoom, top: v.y + single.y * v.zoom - 48 }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button className={`wb-swatch none ${!single.color ? "on" : ""}`} title="No color" onClick={() => patchNode(single.id, { color: undefined })} />
          {Object.entries(WB_COLORS).map(([k, c]) => (
            <button key={k} className={`wb-swatch ${single.color === k ? "on" : ""}`} style={{ background: c }} onClick={() => patchNode(single.id, { color: k })} />
          ))}
          <span className="wb-float-sep" />
          <button className="icon-btn sm" title="Delete" onClick={deleteSelection}>
            <Trash2 size={14} />
          </button>
        </div>
      )}

      {/* tool palette, Freeform-style */}
      <div className="wb-tools glass" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        {(
          [
            ["select", MousePointer2, "Select (V)"],
            ["hand", Hand, "Pan (H or hold Space)"],
            ["sticky", StickyNote, "Sticky note (S)"],
            ["text", Type, "Text (T)"],
            ["section", Group, "Section (G)"],
            ["connect", Spline, "Arrow (C)"],
          ] as const
        ).map(([t, Icon, label]) => (
          <button key={t} className={`wb-tool ${tool === t ? "on" : ""}`} title={label} onClick={() => setTool(t)}>
            <Icon size={18} strokeWidth={1.75} />
          </button>
        ))}
        <span className="wb-tools-sep" />
        <button className="wb-tool" title="Image" onClick={() => fileRef.current?.click()}>
          <ImagePlus size={18} strokeWidth={1.75} />
        </button>
        <button className="wb-tool" title="Link" onClick={addLink}>
          <Link2 size={18} strokeWidth={1.75} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={async (e) => {
            const c = centerWorld();
            await addImageFiles([...(e.target.files ?? [])], { x: c.x - 200, y: c.y - 150 }).catch((err) => s.toast(errText(err), "err"));
            e.target.value = "";
          }}
        />
      </div>

      <div className="wb-zoom glass" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        <button className="icon-btn sm" title={`Zoom out (${MOD}-)`} onClick={() => zoomBy(1 / 1.25)}>
          <Minus size={14} />
        </button>
        <button className="wb-zoom-pct" title="Reset to 100%" onClick={() => zoomBy(1 / v.zoom)}>
          {Math.round(v.zoom * 100)}%
        </button>
        <button className="icon-btn sm" title={`Zoom in (${MOD}+)`} onClick={() => zoomBy(1.25)}>
          <Plus size={14} />
        </button>
        <button className="icon-btn sm" title={`Fit everything (${MOD}0)`} onClick={() => fit()}>
          <Maximize size={13} />
        </button>
      </div>

      {canvas.nodes.length === 0 && wb && (
        <div className="wb-hint">
          Double-click anywhere for a sticky note, or drop images and notes here.
        </div>
      )}
    </div>
  );
}

// ---------- one item on the canvas ----------
function WbNode({
  n,
  wb,
  selected,
  editing,
  onDown,
  onMenu,
  onOpen,
  onText,
  onResizeDown,
  onConnectDown,
}: {
  n: CanvasNode;
  wb: WB | null;
  selected: boolean;
  editing: boolean;
  onDown: (e: React.PointerEvent) => void;
  onMenu: (e: React.MouseEvent) => void;
  onOpen: () => void;
  onText: (t: string) => void;
  onResizeDown: (e: React.PointerEvent) => void;
  onConnectDown: (e: React.PointerEvent, side: CanvasSide) => void;
}) {
  const color = colorOf(n.color);
  const card = n.type === "file" ? wb?.cards[n.file ?? ""] : undefined;
  const isSticky = n.type === "text" && !!color;
  const style: React.CSSProperties = { left: n.x, top: n.y, width: n.width, height: n.height };
  if (isSticky) style.background = color;
  if (n.type === "group" && color) {
    style.borderColor = color;
    style.background = `color-mix(in srgb, ${color} 7%, transparent)`;
  }
  const kind = n.type === "group" ? "group" : n.type === "text" ? (isSticky ? "sticky" : "text") : n.type === "link" ? "link" : card ? "card" : IMAGE_RE.test(n.file ?? "") ? "image" : "note";

  return (
    <div
      data-node-id={n.id}
      className={`wb-node wb-${kind} ${selected ? "sel" : ""}`}
      style={style}
      onPointerDown={onDown}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onContextMenu={(e) => {
        e.stopPropagation();
        onMenu(e);
      }}
    >
      {n.type === "group" && (
        <div className="wb-group-label" style={color ? { color } : undefined}>
          {n.label || "Section"}
        </div>
      )}
      {n.type === "text" &&
        (editing ? (
          <textarea
            className="wb-edit"
            autoFocus
            defaultValue={n.text ?? ""}
            placeholder={isSticky ? "Sticky note" : "Text"}
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={(e) => onText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) (e.target as HTMLTextAreaElement).blur();
            }}
          />
        ) : (
          <div className="wb-text">{renderText(n.text ?? "")}</div>
        ))}
      {kind === "card" && card && (
        <div className="wb-card-body">
          {card.cover && <div className="kcard-cover" style={{ backgroundImage: `url("${vaultUrl(card.cover)}")` }} />}
          <div className="wb-card-inner">
            <span className="pill accent">{card.status}</span>
            <div className="kcard-title">{card.title}</div>
            {card.preview && <div className="kcard-preview">{card.preview}</div>}
            {card.tasks && (
              <div className="kcard-meta">
                <CheckSquare size={12} /> {card.tasks.done}/{card.tasks.total}
              </div>
            )}
          </div>
        </div>
      )}
      {kind === "note" && (
        <div className="wb-card-inner">
          <span className="pill">
            <FileText size={11} /> Note
          </span>
          <div className="kcard-title">{n.file?.split("/").pop()?.replace(/\.md$/, "")}</div>
        </div>
      )}
      {kind === "image" && <img src={vaultUrl(n.file!)} alt="" draggable={false} />}
      {kind === "link" && <LinkNode url={n.url ?? ""} />}

      {selected && !editing && (
        <>
          {n.type !== "group" &&
            (["top", "right", "bottom", "left"] as const).map((side) => (
              <span key={side} className={`wb-port ${side}`} title="Drag to connect" onPointerDown={(e) => onConnectDown(e, side)} />
            ))}
          <span className="wb-resize" onPointerDown={onResizeDown} />
        </>
      )}
    </div>
  );
}

/** Light formatting for whiteboard text: "# " headings and "- " bullets. */
function renderText(t: string) {
  if (!t) return <span className="wb-placeholder">Empty</span>;
  return t.split("\n").map((line, i) =>
    line.startsWith("# ") ? (
      <div key={i} className="wb-h">
        {line.slice(2)}
      </div>
    ) : line.startsWith("- ") ? (
      <div key={i}>• {line.slice(2)}</div>
    ) : (
      <div key={i}>{line || " "}</div>
    ),
  );
}

function LinkNode({ url }: { url: string }) {
  const [p, setP] = useState<LinkPreview | null>(null);
  useEffect(() => {
    if (!previews.has(url)) previews.set(url, api.linkPreview(url).catch(() => null));
    void previews.get(url)!.then(setP);
  }, [url]);
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    /* keep raw */
  }
  return (
    <div className="wb-link">
      {p?.image && <div className="wb-link-img" style={{ backgroundImage: `url("${p.image}")` }} />}
      <div className="wb-card-inner">
        <div className="wb-link-host">
          {p?.favicon && <img src={p.favicon} alt="" width={14} height={14} />}
          {p?.siteName || host}
        </div>
        <div className="kcard-title">{p?.title || url}</div>
      </div>
    </div>
  );
}
