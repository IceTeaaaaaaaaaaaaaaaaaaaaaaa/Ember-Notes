// Graph view: every note as a dot, every [[link]] as a line. Drag to pan, scroll to zoom,
// click a dot to open the note. Orphans (no links) float around the edge.
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Unlink, Crosshair } from "lucide-react";
import { api, GraphData } from "../api";
import { useStore } from "../store";
import { ToolbarSlot } from "./Toolbar";

interface Node {
  path: string;
  title: string;
  folder: string;
  degree: number;
  board?: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fixed?: boolean;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function GraphView({ pane = "main" }: { pane?: "main" | "split" }) {
  const s = useStore();
  const [data, setData] = useState<GraphData | null>(null);
  const [query, setQuery] = useState("");
  const [hideOrphans, setHideOrphans] = useState(() => localStorage.getItem("ember.graph.orphans") === "0");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const state = useRef({ nodes: [] as Node[], edges: [] as [Node, Node][], cam: { x: 0, y: 0, k: 1 }, hover: null as Node | null, drag: null as Node | null, alpha: 1 });

  useEffect(() => {
    void api.graph().then(setData);
  }, [s.changeTick.n]);

  // Build the simulation, keeping positions of notes that were already on screen.
  useEffect(() => {
    if (!data) return;
    const st = state.current;
    const prev = new Map(st.nodes.map((n) => [n.path, n]));
    const nodes: Node[] = data.nodes
      .filter((n) => !hideOrphans || n.degree > 0)
      .map((n, i) => {
        const p = prev.get(n.path);
        const a = i * 2.399963;
        const r = 30 * Math.sqrt(i + 1);
        return { ...n, x: p?.x ?? Math.cos(a) * r, y: p?.y ?? Math.sin(a) * r, vx: 0, vy: 0 };
      });
    const byPath = new Map(nodes.map((n) => [n.path, n]));
    st.nodes = nodes;
    st.edges = data.edges.map((e) => [byPath.get(e.from)!, byPath.get(e.to)!] as [Node, Node]).filter(([a, b]) => a && b);
    st.alpha = 1;
  }, [data, hideOrphans]);

  const counts = useMemo(() => {
    if (!data) return { notes: 0, links: 0, orphans: 0 };
    return { notes: data.nodes.length, links: data.edges.length, orphans: data.nodes.filter((n) => n.degree === 0).length };
  }, [data]);

  // Simulation + drawing loop.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;
    const st = state.current;
    const tick = () => {
      const { nodes, edges } = st;
      if (st.alpha > 0.005) {
        const a = st.alpha;
        // repulsion (grid-bucketed so big vaults stay fast)
        const cell = 160;
        const grid = new Map<string, Node[]>();
        for (const n of nodes) {
          const k = `${Math.floor(n.x / cell)},${Math.floor(n.y / cell)}`;
          (grid.get(k) ?? grid.set(k, []).get(k)!).push(n);
        }
        for (const n of nodes) {
          const gx = Math.floor(n.x / cell);
          const gy = Math.floor(n.y / cell);
          for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++)
              for (const m of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
                if (m === n) continue;
                let ddx = n.x - m.x;
                let ddy = n.y - m.y;
                let d2 = ddx * ddx + ddy * ddy;
                if (d2 < 0.01) (ddx = Math.random() - 0.5), (ddy = Math.random() - 0.5), (d2 = 0.5);
                if (d2 > cell * cell) continue;
                const f = (2600 * a) / d2;
                n.vx += ddx * f * 0.05;
                n.vy += ddy * f * 0.05;
              }
        }
        for (const [s1, t1] of edges) {
          const dx = t1.x - s1.x;
          const dy = t1.y - s1.y;
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const f = ((d - 110) / d) * 0.04 * a;
          s1.vx += dx * f;
          s1.vy += dy * f;
          t1.vx -= dx * f;
          t1.vy -= dy * f;
        }
        for (const n of nodes) {
          // gentle pull to the center; orphans get less so they ring the edge
          const g = n.degree ? 0.012 : 0.004;
          n.vx -= n.x * g * a;
          n.vy -= n.y * g * a;
          if (n === st.drag || n.fixed) {
            n.vx = n.vy = 0;
            continue;
          }
          n.vx *= 0.6;
          n.vy *= 0.6;
          n.x += Math.max(-30, Math.min(30, n.vx));
          n.y += Math.max(-30, Math.min(30, n.vy));
        }
        st.alpha *= 0.985;
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const { cam, hover } = st;
      ctx.translate(w / 2 + cam.x, h / 2 + cam.y);
      ctx.scale(cam.k, cam.k);
      const fg = css("--fg") || "255, 255, 255";
      const accent = css("--accent-rgb") || "255, 159, 10";
      const q = query.trim().toLowerCase();
      const near = new Set<Node>();
      if (hover) for (const [a, b] of st.edges) if (a === hover || b === hover) (near.add(a), near.add(b));
      ctx.lineWidth = 1 / cam.k;
      for (const [a, b] of st.edges) {
        const hot = hover && (a === hover || b === hover);
        ctx.strokeStyle = hot ? `rgba(${accent}, 0.8)` : `rgba(${fg}, ${hover ? 0.06 : 0.16})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      const current = s.view.kind === "note" ? s.view.path : "";
      for (const n of st.nodes) {
        const r = 3.2 + Math.sqrt(n.degree) * 1.8;
        const match = q && n.title.toLowerCase().includes(q);
        const dim = (hover && !near.has(n) && n !== hover) || (q && !match);
        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = n === hover || match || n.path === current ? `rgb(${accent})` : n.board ? `rgba(${accent}, ${dim ? 0.25 : 0.7})` : `rgba(${fg}, ${dim ? 0.15 : n.degree ? 0.7 : 0.35})`;
        ctx.fill();
        const showLabel = cam.k > 0.9 || n === hover || near.has(n) || match || n.degree > 4;
        if (showLabel && !(dim && !match)) {
          ctx.font = `${n === hover ? 600 : 450} ${12 / Math.max(cam.k, 0.6)}px Inter Variable, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.fillStyle = `rgba(${fg}, ${n === hover ? 0.95 : 0.6})`;
          ctx.fillText(n.title.length > 32 ? n.title.slice(0, 30) + "…" : n.title, n.x, n.y + r + 13 / Math.max(cam.k, 0.6));
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [query, s.view]);

  // Pointer: hover, drag nodes, pan, zoom, click to open.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const st = state.current;
    const toWorld = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left - r.width / 2 - st.cam.x) / st.cam.k, y: (e.clientY - r.top - r.height / 2 - st.cam.y) / st.cam.k };
    };
    const pick = (e: PointerEvent) => {
      const p = toWorld(e);
      let best: Node | null = null;
      let bd = Infinity;
      for (const n of st.nodes) {
        const d = (n.x - p.x) ** 2 + (n.y - p.y) ** 2;
        const r = 6 + Math.sqrt(n.degree) * 1.8;
        if (d < (r / Math.min(st.cam.k, 1)) ** 2 + 30 && d < bd) (best = n), (bd = d);
      }
      return best;
    };
    let pan: { x: number; y: number; cx: number; cy: number } | null = null;
    let moved = false;
    const down = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      moved = false;
      const n = pick(e);
      if (n) {
        st.drag = n;
        st.alpha = Math.max(st.alpha, 0.3);
      } else pan = { x: e.clientX, y: e.clientY, cx: st.cam.x, cy: st.cam.y };
    };
    const move = (e: PointerEvent) => {
      if (st.drag) {
        const p = toWorld(e);
        st.drag.x = p.x;
        st.drag.y = p.y;
        st.alpha = Math.max(st.alpha, 0.2);
        moved = true;
      } else if (pan) {
        st.cam.x = pan.cx + e.clientX - pan.x;
        st.cam.y = pan.cy + e.clientY - pan.y;
        if (Math.abs(e.clientX - pan.x) + Math.abs(e.clientY - pan.y) > 3) moved = true;
      } else {
        const h = pick(e);
        if (h !== st.hover) {
          st.hover = h;
          canvas.style.cursor = h ? "pointer" : "grab";
        }
      }
    };
    const up = (e: PointerEvent) => {
      const n = st.drag;
      st.drag = null;
      pan = null;
      if (n && !moved) {
        if (e.ctrlKey || e.metaKey) s.openInNewTab({ kind: "note", path: n.path });
        else s.openNote(n.path);
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const mx = e.clientX - r.left - r.width / 2;
      const my = e.clientY - r.top - r.height / 2;
      const k = Math.min(4, Math.max(0.15, st.cam.k * Math.exp(-e.deltaY * 0.0015)));
      st.cam.x = mx - ((mx - st.cam.x) * k) / st.cam.k;
      st.cam.y = my - ((my - st.cam.y) * k) / st.cam.k;
      st.cam.k = k;
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("wheel", wheel);
    };
  }, [s]);

  const recenter = () => {
    state.current.cam = { x: 0, y: 0, k: 1 };
    state.current.alpha = 0.5;
  };

  const controls = (
    <div className="graph-controls">
      <div className="graph-search">
        <Search size={13} />
        <input value={query} placeholder="Highlight notes…" onChange={(e) => setQuery(e.target.value)} />
      </div>
      <button
        className={`icon-btn ${hideOrphans ? "on" : ""}`}
        title={hideOrphans ? "Show notes without links" : "Hide notes without links"}
        onClick={() => {
          localStorage.setItem("ember.graph.orphans", hideOrphans ? "1" : "0");
          setHideOrphans(!hideOrphans);
        }}
      >
        <Unlink size={15} />
      </button>
      <button className="icon-btn" title="Center" onClick={recenter}>
        <Crosshair size={15} />
      </button>
    </div>
  );

  return (
    <div className="graph-wrap dots" ref={wrapRef}>
      {pane === "main" ? <ToolbarSlot>{controls}</ToolbarSlot> : <div className="graph-float">{controls}</div>}
      <canvas ref={canvasRef} className="graph-canvas" />
      <div className="graph-legend">
        {counts.notes} notes · {counts.links} links · {counts.orphans} without links
      </div>
    </div>
  );
}
