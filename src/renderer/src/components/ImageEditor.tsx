// Image tools: crop, rotate, flip, resize, annotate (pen, arrow, box, text) and tags.
// Opened from the "Edit" button in an image block's toolbar.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Crop, RotateCw, FlipHorizontal2, Pencil, MoveUpRight, Square, Type, Undo2, X, Tag, Save, CopyPlus, MousePointer2, Check } from "lucide-react";
import { api, vaultUrl } from "../api";
import { useStore, errText } from "../store";

type Tool = "select" | "crop" | "pen" | "arrow" | "rect" | "text";
type Annot =
  | { k: "pen"; c: string; w: number; p: number[] }
  | { k: "arrow" | "rect"; c: string; w: number; x1: number; y1: number; x2: number; y2: number }
  | { k: "text"; c: string; w: number; x: number; y: number; t: string };

interface Snap {
  bmp: HTMLCanvasElement;
  annots: Annot[];
}

const mimeOf = (p: string) => {
  const e = p.split(".").pop()?.toLowerCase() ?? "";
  return e === "jpg" || e === "jpeg" ? "image/jpeg" : e === "svg" ? "image/svg+xml" : `image/${e || "png"}`;
};

const COLORS = ["#ff9f0a", "#ff5a4e", "#ffd166", "#7bd88f", "#6cb6ff", "#ffffff", "#1a1a1a"];

function cloneCanvas(src: HTMLCanvasElement | HTMLImageElement, w?: number, h?: number) {
  const c = document.createElement("canvas");
  c.width = w ?? (src as HTMLCanvasElement).width ?? (src as HTMLImageElement).naturalWidth;
  c.height = h ?? (src as HTMLCanvasElement).height ?? (src as HTMLImageElement).naturalHeight;
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

function drawAnnots(ctx: CanvasRenderingContext2D, annots: Annot[], scaleHint: number) {
  for (const a of annots) {
    ctx.strokeStyle = a.c;
    ctx.fillStyle = a.c;
    ctx.lineWidth = a.w * scaleHint;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (a.k === "pen") {
      ctx.beginPath();
      ctx.moveTo(a.p[0], a.p[1]);
      for (let i = 2; i < a.p.length; i += 2) ctx.lineTo(a.p[i], a.p[i + 1]);
      ctx.stroke();
    } else if (a.k === "rect") {
      ctx.beginPath();
      ctx.roundRect(Math.min(a.x1, a.x2), Math.min(a.y1, a.y2), Math.abs(a.x2 - a.x1), Math.abs(a.y2 - a.y1), 6 * scaleHint);
      ctx.stroke();
    } else if (a.k === "arrow") {
      const ang = Math.atan2(a.y2 - a.y1, a.x2 - a.x1);
      const head = Math.max(14, a.w * 4) * scaleHint;
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      ctx.lineTo(a.x2 - Math.cos(ang) * head * 0.6, a.y2 - Math.sin(ang) * head * 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(a.x2, a.y2);
      ctx.lineTo(a.x2 - head * Math.cos(ang - 0.45), a.y2 - head * Math.sin(ang - 0.45));
      ctx.lineTo(a.x2 - head * Math.cos(ang + 0.45), a.y2 - head * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    } else if (a.k === "text") {
      const size = Math.max(14, a.w * 7) * scaleHint;
      ctx.font = `650 ${size}px Inter Variable, Segoe UI, sans-serif`;
      ctx.textBaseline = "top";
      ctx.lineWidth = size / 6;
      ctx.strokeStyle = a.c === "#1a1a1a" ? "rgba(255,255,255,0.85)" : "rgba(0,0,0,0.55)";
      ctx.strokeText(a.t, a.x, a.y);
      ctx.fillText(a.t, a.x, a.y);
    }
  }
}

export function ImageEditor() {
  const s = useStore();
  const [target, setTarget] = useState<{ blockId: string; url: string } | null>(null);
  const [hist, setHist] = useState<Snap[]>([]);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(4);
  const [scale, setScale] = useState(100);
  const [crop, setCrop] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [draft, setDraft] = useState<Annot | null>(null);
  const [textAt, setTextAt] = useState<{ x: number; y: number; sx: number; sy: number } | null>(null);
  const [textVal, setTextVal] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [desc, setDesc] = useState("");
  const [usage, setUsage] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cur = hist[hist.length - 1];

  useEffect(() => {
    const open = (e: Event) => setTarget((e as CustomEvent).detail);
    window.addEventListener("ember:edit-image", open);
    return () => window.removeEventListener("ember:edit-image", open);
  }, []);

  const filePath = target?.url.replace(/#v\d+$/, "") ?? "";
  const isLocal = !!target && !/^[a-z]+:/i.test(filePath);

  useEffect(() => {
    if (!target) return;
    setHist([]);
    setCrop(null);
    setScale(100);
    setTool("pen");
    // Load via bytes -> blob: URL so the canvas is never "tainted" and can be exported.
    let objectUrl = "";
    const img = new Image();
    img.onload = () => {
      setHist([{ bmp: cloneCanvas(img, img.naturalWidth, img.naturalHeight), annots: [] }]);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    img.onerror = () => s.toast("Couldn't load this image", "err");
    if (isLocal) {
      api
        .readAttachmentBytes(filePath)
        .then((bytes) => {
          objectUrl = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeOf(filePath) }));
          img.src = objectUrl;
        })
        .catch(() => s.toast("Couldn't load this image", "err"));
    } else {
      img.crossOrigin = "anonymous";
      img.src = filePath;
    }
    if (isLocal) {
      api.mediaIndex().then((idx) => {
        setTags(idx[filePath]?.tags ?? []);
        setDesc(idx[filePath]?.description ?? "");
      });
      api.mediaUsage(filePath).then(setUsage);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // Redraw whenever state changes.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !cur) return;
    cv.width = cur.bmp.width;
    cv.height = cur.bmp.height;
    const ctx = cv.getContext("2d")!;
    ctx.drawImage(cur.bmp, 0, 0);
    const hint = Math.max(1, cur.bmp.width / 1000);
    drawAnnots(ctx, draft ? [...cur.annots, draft] : cur.annots, hint);
    if (crop) {
      const x = Math.min(crop.x1, crop.x2);
      const y = Math.min(crop.y1, crop.y2);
      const w = Math.abs(crop.x2 - crop.x1);
      const h = Math.abs(crop.y2 - crop.y1);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.beginPath();
      ctx.rect(0, 0, cv.width, cv.height);
      ctx.rect(x, y + h, w, -h); // hole (counter-clockwise)
      ctx.fill("evenodd");
      ctx.strokeStyle = "#ff9f0a";
      ctx.lineWidth = 2 * hint;
      ctx.setLineDash([8 * hint, 6 * hint]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
    }
  }, [cur, draft, crop]);

  const push = (snap: Snap) => setHist((h) => [...h.slice(-24), snap]);
  const bake = (): HTMLCanvasElement => {
    const c = cloneCanvas(cur.bmp);
    drawAnnots(c.getContext("2d")!, cur.annots, Math.max(1, c.width / 1000));
    return c;
  };

  const toImg = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * cur.bmp.width, y: ((e.clientY - r.top) / r.height) * cur.bmp.height, sx: e.clientX - r.left, sy: e.clientY - r.top };
  };

  const down = (e: React.PointerEvent) => {
    if (!cur) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    const { x, y, sx, sy } = toImg(e);
    if (tool === "crop") setCrop({ x1: x, y1: y, x2: x, y2: y });
    else if (tool === "pen") setDraft({ k: "pen", c: color, w: width, p: [x, y] });
    else if (tool === "arrow" || tool === "rect") setDraft({ k: tool, c: color, w: width, x1: x, y1: y, x2: x, y2: y });
    else if (tool === "text") {
      setTextAt({ x, y, sx, sy });
      setTextVal("");
    }
  };
  const move = (e: React.PointerEvent) => {
    if (e.buttons !== 1 || !cur) return;
    const { x, y } = toImg(e);
    if (tool === "crop" && crop) setCrop({ ...crop, x2: Math.max(0, Math.min(cur.bmp.width, x)), y2: Math.max(0, Math.min(cur.bmp.height, y)) });
    else if (draft?.k === "pen") setDraft({ ...draft, p: [...draft.p, x, y] });
    else if (draft && (draft.k === "arrow" || draft.k === "rect")) setDraft({ ...draft, x2: x, y2: y });
  };
  const up = () => {
    if (draft) {
      push({ bmp: cur.bmp, annots: [...cur.annots, draft] });
      setDraft(null);
    }
  };

  const commitText = () => {
    if (textAt && textVal.trim()) push({ bmp: cur.bmp, annots: [...cur.annots, { k: "text", c: color, w: width, x: textAt.x, y: textAt.y, t: textVal.trim() }] });
    setTextAt(null);
  };

  const applyCrop = () => {
    if (!crop) return;
    const x = Math.round(Math.min(crop.x1, crop.x2));
    const y = Math.round(Math.min(crop.y1, crop.y2));
    const w = Math.round(Math.abs(crop.x2 - crop.x1));
    const h = Math.round(Math.abs(crop.y2 - crop.y1));
    if (w < 4 || h < 4) return setCrop(null);
    const base = bake();
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d")!.drawImage(base, x, y, w, h, 0, 0, w, h);
    push({ bmp: c, annots: [] });
    setCrop(null);
    setTool("select");
  };

  const rotate = () => {
    const base = bake();
    const c = document.createElement("canvas");
    c.width = base.height;
    c.height = base.width;
    const ctx = c.getContext("2d")!;
    ctx.translate(c.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(base, 0, 0);
    push({ bmp: c, annots: [] });
  };
  const flip = () => {
    const base = bake();
    const c = document.createElement("canvas");
    c.width = base.width;
    c.height = base.height;
    const ctx = c.getContext("2d")!;
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(base, 0, 0);
    push({ bmp: c, annots: [] });
  };

  const exportBytes = async (mime: string) => {
    const base = bake();
    const f = scale / 100;
    const out = f === 1 ? base : cloneCanvas(base, Math.max(1, Math.round(base.width * f)), Math.max(1, Math.round(base.height * f)));
    const blob = await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error("export failed"))), mime, 0.92));
    return new Uint8Array(await blob.arrayBuffer());
  };

  const ext = filePath.split(".").pop()?.toLowerCase() ?? "png";
  const keepFormat = ["png", "jpg", "jpeg", "webp"].includes(ext);
  const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";

  const save = async (asCopy: boolean) => {
    if (!target) return;
    setBusy(true);
    try {
      let newUrl: string;
      if (!asCopy && isLocal && keepFormat) {
        await api.overwriteAttachment(filePath, await exportBytes(mime));
        newUrl = `${filePath}#v${Date.now()}`;
      } else {
        const base = (filePath.split("/").pop() ?? "image").replace(/\.[^.]+$/, "");
        newUrl = await api.saveAttachment(`${base}-edited.${keepFormat ? ext : "png"}`, await exportBytes(keepFormat ? mime : "image/png"));
      }
      if (isLocal && (tags.length || desc)) await api.tagMedia(newUrl.replace(/#v\d+$/, ""), tags, desc);
      window.dispatchEvent(new CustomEvent("ember:image-saved", { detail: { blockId: target.blockId, url: newUrl } }));
      s.toast(asCopy ? "Saved as a new image" : "Image saved", "ok");
      setTarget(null);
    } catch (e) {
      s.toast(errText(e), "err");
    } finally {
      setBusy(false);
    }
  };

  const saveTags = useCallback(async () => {
    if (!isLocal) return;
    await api.tagMedia(filePath, tags, desc);
    s.toast("Tags saved", "ok");
  }, [filePath, tags, desc, isLocal, s]);

  const addTag = () => {
    const t = tagInput.trim().toLowerCase().replace(/^#/, "");
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagInput("");
  };

  const tools: [Tool, React.ReactNode, string][] = [
    ["select", <MousePointer2 size={16} key="s" />, "Move around"],
    ["crop", <Crop size={16} key="c" />, "Crop"],
    ["pen", <Pencil size={16} key="p" />, "Pen"],
    ["arrow", <MoveUpRight size={16} key="a" />, "Arrow"],
    ["rect", <Square size={16} key="r" />, "Box"],
    ["text", <Type size={16} key="t" />, "Text"],
  ];

  return createPortal(
    <AnimatePresence>
      {target && (
        <>
          <motion.div className="scrim" style={{ zIndex: 70 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setTarget(null)} />
          <motion.div
            className="imgedit glass glass-strong"
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape" && !textAt) setTarget(null);
              if ((e.ctrlKey || e.metaKey) && e.key === "z" && hist.length > 1) setHist((h) => h.slice(0, -1));
            }}
            tabIndex={-1}
          >
            <div className="ie-toolbar">
              {tools.map(([t, icon, label]) => (
                <button key={t} className={`icon-btn ${tool === t ? "on" : ""}`} title={label} onClick={() => (setTool(t), t !== "crop" && setCrop(null))}>
                  {icon}
                </button>
              ))}
              <span className="tb-sep" />
              <button className="icon-btn" title="Rotate 90°" onClick={rotate} disabled={!cur}>
                <RotateCw size={16} />
              </button>
              <button className="icon-btn" title="Flip" onClick={flip} disabled={!cur}>
                <FlipHorizontal2 size={16} />
              </button>
              <button className="icon-btn" title="Undo (Ctrl+Z)" onClick={() => setHist((h) => h.slice(0, -1))} disabled={hist.length < 2}>
                <Undo2 size={16} />
              </button>
              <span className="tb-sep" />
              {COLORS.map((c) => (
                <button key={c} className={`swatch ${color === c ? "on" : ""}`} style={{ background: c }} onClick={() => setColor(c)} />
              ))}
              <input type="range" min={1} max={14} value={width} onChange={(e) => setWidth(Number(e.target.value))} className="ie-range" title="Stroke width" />
              <div className="spacer" />
              {crop && tool === "crop" && (
                <button className="btn primary" style={{ height: 30 }} onClick={applyCrop}>
                  <Check size={14} /> Apply crop
                </button>
              )}
              <button className="icon-btn" onClick={() => setTarget(null)} title="Close">
                <X size={17} />
              </button>
            </div>
            <div className="ie-main">
              <div className="ie-stage">
                {cur ? (
                  <div style={{ position: "relative", display: "inline-flex" }}>
                    <canvas ref={canvasRef} className={`ie-canvas tool-${tool}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} />
                    {textAt && (
                      <input
                        className="ie-text"
                        autoFocus
                        style={{ left: textAt.sx, top: textAt.sy, color }}
                        value={textVal}
                        placeholder="Type, then Enter"
                        onChange={(e) => setTextVal(e.target.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") commitText();
                          if (e.key === "Escape") setTextAt(null);
                        }}
                        onBlur={commitText}
                      />
                    )}
                  </div>
                ) : (
                  <div className="hint">Loading…</div>
                )}
              </div>
              <aside className="ie-side">
                <div className="ie-group">
                  <h6>Size</h6>
                  <div className="row">
                    <input type="range" min={10} max={100} value={scale} onChange={(e) => setScale(Number(e.target.value))} style={{ flex: 1 }} className="ie-range" />
                    <span className="hint" style={{ width: 40, textAlign: "right" }}>
                      {scale}%
                    </span>
                  </div>
                  {cur && (
                    <div className="hint">
                      {Math.round((cur.bmp.width * scale) / 100)} × {Math.round((cur.bmp.height * scale) / 100)} px
                    </div>
                  )}
                </div>
                {isLocal && (
                  <div className="ie-group">
                    <h6>
                      <Tag size={12} /> Tags
                    </h6>
                    <div className="chips">
                      {tags.map((t) => (
                        <span key={t} className="chip" onClick={() => setTags(tags.filter((x) => x !== t))} title="Remove">
                          #{t} <X size={11} />
                        </span>
                      ))}
                      <input
                        className="chip-input"
                        placeholder={tags.length ? "add…" : "add a tag…"}
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter" || e.key === ",") {
                            e.preventDefault();
                            addTag();
                          }
                          if (e.key === "Backspace" && !tagInput && tags.length) setTags(tags.slice(0, -1));
                        }}
                        onBlur={addTag}
                      />
                    </div>
                    <textarea className="text-input ie-desc" placeholder="Description (AI agents can fill this in over MCP)" value={desc} onChange={(e) => setDesc(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
                    <button className="btn" style={{ height: 30 }} onClick={saveTags}>
                      <Tag size={13} /> Save tags
                    </button>
                    <div className="hint" style={{ marginTop: 8 }}>
                      {filePath}
                      <br />
                      Used in {usage.length} note{usage.length === 1 ? "" : "s"}
                    </div>
                  </div>
                )}
                <div className="spacer" />
                <div className="ie-actions">
                  <button className="btn" onClick={() => save(true)} disabled={busy || !cur}>
                    <CopyPlus size={14} /> Save copy
                  </button>
                  <button className="btn primary" onClick={() => save(false)} disabled={busy || !cur || !isLocal || !keepFormat} title={!keepFormat ? "This format can only be saved as a copy" : ""}>
                    <Save size={14} /> Save
                  </button>
                </div>
              </aside>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}
