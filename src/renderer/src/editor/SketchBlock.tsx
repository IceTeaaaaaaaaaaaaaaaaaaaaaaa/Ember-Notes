// Sketch block: freehand vector drawing saved as an SVG file in attachments/.
// The SVG embeds its stroke data, so it stays editable in Ember and renders as an image in Obsidian.
import { useEffect, useRef, useState } from "react";
import { Pencil, Highlighter, Eraser, Undo2, Trash2, Check, PenLine } from "lucide-react";
import { api, vaultUrl } from "../api";

const W = 1000;
const H = 600;
const BG = "#1d1d20";
const COLORS = ["#ff9f0a", "#ffd2a8", "#ecebe7", "#8e8c88", "#ff6b5e", "#ffd166", "#7bd88f", "#6cb6ff", "#c49bff"];
const SIZES = [2.5, 5, 10];

type Tool = "pen" | "marker" | "eraser";
interface Stroke {
  c: string;
  w: number;
  o: number;
  p: number[]; // flat x,y list
}

function pathFor(p: number[]): string {
  if (p.length < 4) return p.length === 2 ? `M${p[0]} ${p[1]}l0.01 0` : "";
  let d = `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2;
    const my = (p[i + 1] + p[i + 3]) / 2;
    d += ` Q${p[i].toFixed(1)} ${p[i + 1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  d += ` L${p[p.length - 2].toFixed(1)} ${p[p.length - 1].toFixed(1)}`;
  return d;
}

function toSvg(strokes: Stroke[]): string {
  const paths = strokes
    .map((s) => `<path d="${pathFor(s.p)}" fill="none" stroke="${s.c}" stroke-width="${s.w}" stroke-opacity="${s.o}" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join("\n  ");
  const data = JSON.stringify(strokes).replace(/--/g, "- -");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" rx="18" fill="${BG}"/>
  ${paths}
  <metadata id="ember-sketch"><![CDATA[${data}]]></metadata>
</svg>
`;
}

function fromSvg(svg: string): Stroke[] {
  const m = svg.match(/<metadata id="ember-sketch"><!\[CDATA\[([\s\S]*?)\]\]><\/metadata>/);
  if (!m) return [];
  try {
    return JSON.parse(m[1]);
  } catch {
    return [];
  }
}

interface Props {
  block: { id: string; props: { src: string; caption: string } };
  editor: { updateBlock: (id: string, u: unknown) => void; isEditable: boolean };
}

export function SketchBlockView({ block, editor }: Props) {
  const { src } = block.props;
  const [editing, setEditing] = useState(!src);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(SIZES[1]);
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const drawing = useRef<Stroke | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    if (editing && src) api.readAttachmentText(src).then((t) => setStrokes(fromSvg(t))).catch(() => {});
  }, [editing, src]);

  const pt = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };

  const eraseAt = (x: number, y: number) => {
    setStrokes((ss) =>
      ss.filter((s) => {
        for (let i = 0; i < s.p.length; i += 2) if (Math.hypot(s.p[i] - x, s.p[i + 1] - y) < 14 + s.w / 2) return false;
        return true;
      }),
    );
  };

  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    const [x, y] = pt(e);
    if (tool === "eraser") return eraseAt(x, y);
    drawing.current = tool === "marker" ? { c: color, w: size * 3.2, o: 0.38, p: [x, y] } : { c: color, w: size, o: 1, p: [x, y] };
    force((n) => n + 1);
  };
  const move = (e: React.PointerEvent) => {
    if (e.buttons !== 1) return;
    const [x, y] = pt(e);
    if (tool === "eraser") return eraseAt(x, y);
    const d = drawing.current;
    if (!d) return;
    const lx = d.p[d.p.length - 2];
    const ly = d.p[d.p.length - 1];
    if (Math.hypot(x - lx, y - ly) < 1.5) return;
    d.p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    force((n) => n + 1);
  };
  const up = () => {
    const d = drawing.current;
    drawing.current = null;
    if (d) setStrokes((ss) => [...ss, d]);
  };

  const save = async () => {
    setSaving(true);
    try {
      const bytes = new TextEncoder().encode(toSvg(strokes));
      if (src) await api.overwriteAttachment(src, bytes);
      else {
        const p = await api.saveAttachment(`sketch-${new Date().toISOString().slice(0, 10)}.svg`, bytes);
        editor.updateBlock(block.id, { props: { src: p } });
      }
      setVersion((v) => v + 1);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <div className="ember-sketch view" contentEditable={false}>
        <img src={`${vaultUrl(src)}?v=${version}`} alt="sketch" draggable={false} onDoubleClick={() => editor.isEditable && setEditing(true)} />
        {editor.isEditable && (
          <button className="sketch-edit btn" onClick={() => setEditing(true)}>
            <PenLine size={14} /> Edit sketch
          </button>
        )}
      </div>
    );
  }

  const live = drawing.current;
  return (
    <div className="ember-sketch editing" contentEditable={false} onKeyDown={(e) => e.stopPropagation()}>
      <div className="sketch-toolbar">
        {(
          [
            ["pen", <Pencil size={15} key="p" />, "Pen"],
            ["marker", <Highlighter size={15} key="m" />, "Marker"],
            ["eraser", <Eraser size={15} key="e" />, "Eraser"],
          ] as const
        ).map(([t, icon, label]) => (
          <button key={t} className={`icon-btn sm ${tool === t ? "on" : ""}`} title={label} onClick={() => setTool(t)}>
            {icon}
          </button>
        ))}
        <span className="tb-sep" />
        {COLORS.map((c) => (
          <button key={c} className={`swatch ${color === c ? "on" : ""}`} style={{ background: c }} onClick={() => (setColor(c), tool === "eraser" && setTool("pen"))} />
        ))}
        <span className="tb-sep" />
        {SIZES.map((s) => (
          <button key={s} className={`icon-btn sm ${size === s ? "on" : ""}`} title={`Size ${s}`} onClick={() => setSize(s)}>
            <span style={{ width: s + 2, height: s + 2, borderRadius: "50%", background: "currentColor" }} />
          </button>
        ))}
        <div className="spacer" />
        <button className="icon-btn sm" title="Undo" onClick={() => setStrokes((ss) => ss.slice(0, -1))} disabled={!strokes.length}>
          <Undo2 size={15} />
        </button>
        <button className="icon-btn sm" title="Clear" onClick={() => setStrokes([])} disabled={!strokes.length}>
          <Trash2 size={15} />
        </button>
        {src && (
          <button className="btn ghost" style={{ height: 28 }} onClick={() => setEditing(false)}>
            Cancel
          </button>
        )}
        <button className="btn primary" style={{ height: 28 }} onClick={save} disabled={saving}>
          <Check size={14} /> Done
        </button>
      </div>
      <svg
        ref={svgRef}
        className={`sketch-canvas tool-${tool}`}
        viewBox={`0 0 ${W} ${H}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <rect width={W} height={H} fill={BG} />
        {strokes.map((s, i) => (
          <path key={i} d={pathFor(s.p)} fill="none" stroke={s.c} strokeWidth={s.w} strokeOpacity={s.o} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {live && <path d={pathFor(live.p)} fill="none" stroke={live.c} strokeWidth={live.w} strokeOpacity={live.o} strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
    </div>
  );
}
