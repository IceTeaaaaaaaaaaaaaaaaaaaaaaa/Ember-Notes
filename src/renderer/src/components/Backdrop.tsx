// The background behind the glass: theme colors and drifting glow (CSS), plus the theme's
// animated layer on a canvas (contour lines, snow, leaves…). See lib/scenes.ts.
import { useEffect, useRef } from "react";
import { useStore } from "../store";
import { isLight } from "../lib/theme";
import { makeAnimator, resolveScene, sceneInfo, FrameCtx } from "../lib/scenes";

const GLOW_K = { soft: 0.65, normal: 1, strong: 1.45 } as const;

export function Backdrop({ scene: forced }: { scene?: string } = {}) {
  const s = useStore();
  const cfg = s.config;
  const id = resolveScene(forced ?? cfg?.scene ?? "auto");
  const info = sceneInfo(id);
  const light = cfg ? isLight(cfg.theme) : false;
  const page = s.view.kind;
  const canvas = useRef<HTMLCanvasElement>(null);
  const pageRef = useRef(page);
  pageRef.current = page;
  const lightRef = useRef(light);
  lightRef.current = light;

  // Theme colors as CSS variables on the backdrop (null = the accent color).
  const accent = "var(--glow-rgb)";
  const [b0, b1] = light ? info.baseLight : info.base;
  const style = {
    "--g1": info.glow[0] ?? accent,
    "--g2": info.glow[1] ?? accent,
    "--g3": info.glow[2] ?? accent,
    "--glow-k": String(GLOW_K[(cfg?.glow as keyof typeof GLOW_K) ?? "normal"] ?? 1),
    background: `linear-gradient(180deg, ${b0}, ${b1})`,
  } as React.CSSProperties;

  // Lets the glass panels thin out while an animated theme is showing (see polish.css).
  useEffect(() => {
    if (forced) return;
    document.documentElement.dataset.scene = id;
  }, [id, forced]);

  useEffect(() => {
    const el = canvas.current;
    const anim = makeAnimator(id);
    if (!el) return;
    const ctx = el.getContext("2d")!;
    if (!anim) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let w = 0;
    let h = 0;
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      anim.resize?.(w, h);
    };
    resize();
    let tx = 0;
    let ty = 0;
    let mx = 0;
    let my = 0;
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / w) * 2 - 1;
      ty = (e.clientY / h) * 2 - 1;
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      tx = Math.max(-1, Math.min(1, e.gamma / 30));
      ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("deviceorientation", onTilt, { passive: true });
    window.addEventListener("resize", resize);
    const accentRgb = (): [number, number, number] => {
      const v = getComputedStyle(document.documentElement).getPropertyValue("--glow-rgb").split(",").map((x) => Number(x.trim()));
      return v.length === 3 && v.every((n) => !isNaN(n)) ? (v as [number, number, number]) : [255, 159, 10];
    };
    let raf = 0;
    let last = performance.now();
    const start = last;
    let acc = accentRgb();
    let accTick = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      mx += (tx - mx) * Math.min(1, dt * 3);
      my += (ty - my) * Math.min(1, dt * 3);
      if ((accTick += dt) > 1) {
        accTick = 0;
        acc = accentRgb();
      }
      ctx.clearRect(0, 0, w, h);
      const f: FrameCtx = { ctx, w, h, t: (now - start) / 1000, dt, mx, my, light: lightRef.current, accent: acc, page: pageRef.current };
      anim.draw(f);
      if (!reduce) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    // Pause while the window is hidden.
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduce) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("deviceorientation", onTilt);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [id]);

  return (
    <div className={`backdrop scene-${id}`} style={style} aria-hidden data-scene={id}>
      <div className="blob b1" />
      <div className="blob b2" />
      <div className="blob b3" />
      <canvas ref={canvas} className="scene-canvas" />
      <div className="grain" />
    </div>
  );
}
