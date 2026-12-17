// Background themes ("scenes"): glow colors plus an animated canvas layer (contour lines, snow,
// leaves, bats, petals…). "auto" follows the real season. Drawn by components/Backdrop.tsx.

export type SceneId =
  | "glow"
  | "contours"
  | "winter"
  | "autumn"
  | "halloween"
  | "spring"
  | "summer"
  | "aurora"
  | "night"
  | "rain"
  | "ocean"
  | "synthwave";

export interface SceneInfo {
  id: SceneId;
  name: string;
  blurb: string;
  /** glow colors (r, g, b) for the three drifting lights; null = the accent color */
  glow: [string | null, string | null, string | null];
  /** dark-mode base gradient, top → bottom */
  base: [string, string];
  /** light-mode base gradient */
  baseLight: [string, string];
  /** small preview swatch for Settings */
  preview: string;
}

export const SCENES: SceneInfo[] = [
  { id: "glow", name: "Glow", blurb: "Soft light drifting behind the glass", glow: [null, null, "255, 122, 26"], base: ["#000", "#000"], baseLight: ["#ececf0", "#ececf0"], preview: "radial-gradient(circle at 30% 70%, rgba(var(--accent-rgb),.8), transparent 60%), #000" },
  { id: "contours", name: "Contours", blurb: "Flowing map lines that change with each page and follow your cursor", glow: [null, "120, 90, 255", null], base: ["#050507", "#000"], baseLight: ["#f2f2f5", "#e9e9ee"], preview: "repeating-radial-gradient(circle at 40% 60%, transparent 0 6px, rgba(255,255,255,.35) 6px 7px), #0b0b10" },
  { id: "winter", name: "Winter", blurb: "Cozy snowfall, fairy lights and a warm fire glow", glow: ["255, 150, 60", "120, 170, 255", "255, 190, 120"], base: ["#07101f", "#000"], baseLight: ["#eef4fb", "#e3ebf5"], preview: "radial-gradient(circle at 50% 100%, rgba(255,150,60,.7), transparent 55%), linear-gradient(#0c1a33, #000)" },
  { id: "autumn", name: "Autumn", blurb: "Falling leaves in warm amber light", glow: ["255, 120, 30", "200, 60, 20", "255, 180, 60"], base: ["#140904", "#000"], baseLight: ["#f8efe6", "#f1e3d4"], preview: "radial-gradient(circle at 30% 70%, rgba(255,120,30,.8), transparent 60%), #1a0b04" },
  { id: "halloween", name: "Halloween", blurb: "A harvest moon, bats and drifting fog", glow: ["150, 60, 255", "255, 110, 0", "90, 20, 160"], base: ["#0c0614", "#000"], baseLight: ["#f1ecf6", "#e8e0f0"], preview: "radial-gradient(circle at 70% 30%, rgba(255,140,40,.9) 0 14%, transparent 15%), radial-gradient(circle at 30% 70%, rgba(150,60,255,.7), transparent 60%), #0c0614" },
  { id: "spring", name: "Spring", blurb: "Cherry blossom petals on a fresh breeze", glow: ["255, 120, 180", "120, 220, 150", "255, 180, 210"], base: ["#0d0a10", "#000"], baseLight: ["#fbf1f5", "#eef7f0"], preview: "radial-gradient(circle at 30% 60%, rgba(255,120,180,.75), transparent 60%), radial-gradient(circle at 80% 30%, rgba(120,220,150,.5), transparent 55%), #0d0a10" },
  { id: "summer", name: "Summer", blurb: "Warm sun, shimmering waves and floating light", glow: ["255, 190, 40", "0, 200, 220", "255, 120, 60"], base: ["#06121a", "#000"], baseLight: ["#fff8ea", "#e9f6f8"], preview: "radial-gradient(circle at 75% 20%, rgba(255,200,60,.95) 0 12%, rgba(255,190,40,.4) 30%, transparent 55%), linear-gradient(transparent 60%, rgba(0,200,220,.5)), #06121a" },
  { id: "aurora", name: "Aurora", blurb: "Northern lights rippling over a starry sky", glow: ["40, 255, 160", "120, 80, 255", "0, 200, 255"], base: ["#020a10", "#000"], baseLight: ["#eef8f6", "#ecebfa"], preview: "linear-gradient(160deg, transparent 30%, rgba(40,255,160,.6) 45%, rgba(120,80,255,.5) 60%, transparent 75%), #020a10" },
  { id: "night", name: "Night sky", blurb: "Twinkling stars and the odd shooting star", glow: ["90, 110, 255", "160, 90, 255", null], base: ["#04040c", "#000"], baseLight: ["#eff0f8", "#e7e8f3"], preview: "radial-gradient(1px 1px at 20% 30%, #fff, transparent), radial-gradient(1px 1px at 60% 20%, #fff, transparent), radial-gradient(1.5px 1.5px at 80% 60%, #fff, transparent), radial-gradient(1px 1px at 35% 75%, #fff, transparent), linear-gradient(#0a0a24, #000)" },
  { id: "rain", name: "Rain", blurb: "A calm rainy evening for focused writing", glow: ["80, 140, 255", "40, 80, 160", "255, 170, 80"], base: ["#050a12", "#000"], baseLight: ["#eef2f7", "#e3e9f1"], preview: "repeating-linear-gradient(100deg, transparent 0 9px, rgba(150,190,255,.35) 9px 10px), linear-gradient(#0a1628, #000)" },
  { id: "ocean", name: "Ocean", blurb: "Deep blue water with rising bubbles", glow: ["0, 160, 255", "0, 220, 200", "20, 60, 200"], base: ["#011020", "#000"], baseLight: ["#eaf5fb", "#dff0f7"], preview: "radial-gradient(circle at 50% 0%, rgba(0,200,255,.6), transparent 60%), linear-gradient(#012340, #000)" },
  { id: "synthwave", name: "Synthwave", blurb: "A neon sunset over an endless grid", glow: ["255, 40, 160", "120, 40, 255", "255, 140, 40"], base: ["#0e0218", "#000"], baseLight: ["#f8ecf6", "#ede6fa"], preview: "radial-gradient(circle at 50% 55%, #ff9a3c 0 14%, #ff2fa0 22%, transparent 23%), repeating-linear-gradient(transparent 0 8px, rgba(255,40,200,.45) 8px 9px) bottom/100% 35% no-repeat, #0e0218" },
];

/** The season (northern hemisphere) for a date; Halloween covers mid-October to 2 November. */
export function seasonFor(d = new Date()): SceneId {
  const m = d.getMonth();
  const day = d.getDate();
  if ((m === 9 && day >= 15) || (m === 10 && day <= 2)) return "halloween";
  if (m === 11 || m <= 1) return "winter";
  if (m <= 4) return "spring";
  if (m <= 7) return "summer";
  return "autumn";
}

export const resolveScene = (id: string | undefined): SceneId =>
  id === "auto" || !id ? seasonFor() : SCENES.some((s) => s.id === id) ? (id as SceneId) : "glow";

export const sceneInfo = (id: SceneId) => SCENES.find((s) => s.id === id) ?? SCENES[0];

// ---------------------------------------------------------------------------------------------
// Canvas animation

export interface FrameCtx {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  t: number; // seconds
  dt: number;
  mx: number; // eased pointer, -1..1
  my: number;
  light: boolean;
  accent: [number, number, number];
  page: string; // current view, e.g. "note", "board"
}

export interface Animator {
  draw(f: FrameCtx): void;
  resize?(w: number, h: number): void;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

// Value noise for contour fields.
function makeNoise(seed: number) {
  const p = new Uint8Array(512);
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const grad = (h: number, x: number, y: number) => ((h & 1 ? -x : x) + (h & 2 ? -y : y));
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a: number, b: number, t: number) => a + t * (b - a);
  return (x: number, y: number) => {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    x -= Math.floor(x);
    y -= Math.floor(y);
    const u = fade(x);
    const v = fade(y);
    const a = p[X] + Y;
    const b = p[X + 1] + Y;
    return lerp(lerp(grad(p[a], x, y), grad(p[b], x - 1, y), u), lerp(grad(p[a + 1], x, y - 1), grad(p[b + 1], x - 1, y - 1), u), v);
  };
}

/** Page → hue shift and seed, so every view gets its own map. */
const PAGE_LOOK: Record<string, { seed: number; colors: [number, number, number][] }> = {
  note: { seed: 11, colors: [] }, // accent
  board: { seed: 23, colors: [[90, 130, 255], [170, 90, 255]] },
  calendar: { seed: 37, colors: [[0, 200, 190], [80, 160, 255]] },
  graph: { seed: 41, colors: [[190, 90, 255], [255, 80, 170]] },
  tags: { seed: 53, colors: [[255, 90, 150], [255, 160, 60]] },
  trash: { seed: 67, colors: [[255, 80, 70], [255, 150, 90]] },
  empty: { seed: 79, colors: [] },
};

/** Revolut-style topographic lines: rendered once per page, then moved with the pointer. */
function contours(): Animator {
  let layer: HTMLCanvasElement | null = null;
  let prev: HTMLCanvasElement | null = null;
  let fade = 1;
  let key = "";
  let size = "";
  const render = (w: number, h: number, page: string, accent: [number, number, number], light: boolean) => {
    const look = PAGE_LOOK[page] ?? PAGE_LOOK.empty;
    const pad = 80;
    const W = w + pad * 2;
    const H = h + pad * 2;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    const noise = makeNoise(look.seed);
    const step = 10;
    const cols = Math.ceil(W / step) + 1;
    const rows = Math.ceil(H / step) + 1;
    const field = new Float32Array(cols * rows);
    const sc = 1 / 520;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const x = i * step * sc;
        const y = j * step * sc;
        field[j * cols + i] = noise(x, y) * 0.75 + noise(x * 2.1 + 9, y * 2.1 + 3) * 0.25 + (j / rows) * 0.35;
      }
    const cA = look.colors[0] ?? accent;
    const cB = look.colors[1] ?? [Math.min(255, accent[0] + 60), Math.max(0, accent[1] - 40), Math.min(255, accent[2] + 120)];
    const levels = 22;
    g.lineWidth = 1.25;
    for (let L = 0; L < levels; L++) {
      const iso = -0.45 + (L / levels) * 1.25;
      const t = L / (levels - 1);
      const col = cA.map((v, k) => Math.round(v + (cB[k] - v) * t));
      const alpha = light ? 0.22 + 0.16 * Math.sin(t * Math.PI) : 0.2 + 0.32 * Math.sin(t * Math.PI);
      g.strokeStyle = `rgba(${col.join(",")},${alpha})`;
      g.beginPath();
      for (let j = 0; j < rows - 1; j++)
        for (let i = 0; i < cols - 1; i++) {
          const a = field[j * cols + i];
          const b = field[j * cols + i + 1];
          const cc = field[(j + 1) * cols + i + 1];
          const d = field[(j + 1) * cols + i];
          const idx = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (cc > iso ? 2 : 0) | (d > iso ? 1 : 0);
          if (idx === 0 || idx === 15) continue;
          const x = i * step;
          const y = j * step;
          const lerpP = (va: number, vb: number) => (iso - va) / (vb - va);
          const top = [x + step * lerpP(a, b), y];
          const right = [x + step, y + step * lerpP(b, cc)];
          const bottom = [x + step * lerpP(d, cc), y + step];
          const left = [x, y + step * lerpP(a, d)];
          const seg = (p: number[], q: number[]) => {
            g.moveTo(p[0], p[1]);
            g.lineTo(q[0], q[1]);
          };
          switch (idx) {
            case 1: case 14: seg(left, bottom); break;
            case 2: case 13: seg(bottom, right); break;
            case 3: case 12: seg(left, right); break;
            case 4: case 11: seg(top, right); break;
            case 5: seg(left, top); seg(bottom, right); break;
            case 6: case 9: seg(top, bottom); break;
            case 7: case 8: seg(left, top); break;
            case 10: seg(left, bottom); seg(top, right); break;
          }
        }
      g.stroke();
    }
    return c;
  };
  return {
    draw(f) {
      const k = `${f.page}|${f.accent.join()}|${f.light}`;
      const sz = `${f.w}x${f.h}`;
      if (k !== key || sz !== size || !layer) {
        prev = sz === size ? layer : null;
        layer = render(f.w, f.h, f.page, f.accent, f.light);
        fade = prev ? 0 : 1;
        key = k;
        size = sz;
      }
      fade = Math.min(1, fade + f.dt * 1.8);
      const { ctx } = f;
      // Lines drift slowly and lean away from the pointer (parallax).
      const ox = -80 + f.mx * -34 + Math.sin(f.t * 0.07) * 14;
      const oy = -80 + f.my * -26 + Math.cos(f.t * 0.05) * 10;
      ctx.save();
      ctx.translate(f.w / 2, f.h / 2);
      ctx.rotate(f.mx * 0.012);
      ctx.scale(1 + Math.sin(f.t * 0.09) * 0.01, 1 + Math.sin(f.t * 0.09) * 0.01);
      ctx.translate(-f.w / 2, -f.h / 2);
      if (prev && fade < 1) {
        ctx.globalAlpha = 1 - fade;
        ctx.drawImage(prev, ox, oy);
      }
      ctx.globalAlpha = fade;
      ctx.drawImage(layer, ox, oy);
      ctx.restore();
      ctx.globalAlpha = 1;
      // A soft light under the cursor brightens the nearby lines.
      const cx = f.w / 2 + f.mx * f.w * 0.5;
      const cy = f.h / 2 + f.my * f.h * 0.5;
      const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(f.w, f.h) * 0.35);
      gr.addColorStop(0, `rgba(${f.accent.join(",")},${f.light ? 0.06 : 0.09})`);
      gr.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, f.w, f.h);
    },
  };
}

interface P {
  x: number;
  y: number;
  z: number; // depth 0.3..1 (parallax, size, speed)
  r: number;
  vx: number;
  vy: number;
  a: number; // angle
  va: number;
  ph: number; // phase
  c: number; // color index
}

function particles(count: number, spawn: (p: P, w: number, h: number, fresh: boolean) => void, step: (p: P, f: FrameCtx) => void, paint: (p: P, f: FrameCtx, x: number, y: number) => void, parallax = 22): Animator {
  let ps: P[] = [];
  let W = 0;
  let H = 0;
  const make = (fresh: boolean) => {
    const p: P = { x: 0, y: 0, z: rand(0.3, 1), r: 1, vx: 0, vy: 0, a: rand(0, TAU), va: rand(-1, 1), ph: rand(0, TAU), c: Math.floor(rand(0, 4)) };
    spawn(p, W, H, fresh);
    return p;
  };
  return {
    resize(w, h) {
      W = w;
      H = h;
      const n = Math.round(count * Math.min(1.4, Math.max(0.45, (w * h) / (1400 * 900))));
      ps = Array.from({ length: n }, () => make(true)).sort((a, b) => a.z - b.z);
    },
    draw(f) {
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        step(p, f);
        if (p.y > H + 40 || p.y < -60 || p.x < -60 || p.x > W + 60) {
          ps[i] = make(false);
          continue;
        }
        paint(p, f, p.x + f.mx * -parallax * p.z, p.y + f.my * -parallax * 0.6 * p.z);
      }
    },
  };
}

function snow(): Animator {
  const flakes = particles(
    150,
    (p, w, h, fresh) => {
      p.x = rand(0, w);
      p.y = fresh ? rand(0, h) : rand(-40, -10);
      p.r = 0.8 + p.z * 2.6;
      p.vy = 14 + p.z * 34;
    },
    (p, f) => {
      p.y += p.vy * f.dt;
      p.x += (Math.sin(f.t * 0.6 + p.ph) * 10 + 6) * f.dt * p.z;
    },
    (p, f, x, y) => {
      const { ctx } = f;
      ctx.fillStyle = f.light ? `rgba(120,150,190,${0.25 + p.z * 0.35})` : `rgba(255,255,255,${0.25 + p.z * 0.6})`;
      ctx.beginPath();
      ctx.arc(x, y, p.r, 0, TAU);
      ctx.fill();
    },
    30,
  );
  let lights: { x: number; y: number; c: string; ph: number }[] = [];
  let W = 0;
  let H = 0;
  return {
    resize(w, h) {
      W = w;
      H = h;
      flakes.resize!(w, h);
      const cols = ["255,80,80", "255,200,60", "80,200,120", "90,160,255", "255,140,220"];
      lights = Array.from({ length: Math.ceil(w / 46) }, (_, i) => ({ x: i * 46 + 20, y: 0, c: cols[i % cols.length], ph: rand(0, TAU) }));
    },
    draw(f) {
      const { ctx } = f;
      // snow drifts at the bottom
      ctx.fillStyle = f.light ? "rgba(255,255,255,0.85)" : "rgba(220,232,255,0.08)";
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 20) ctx.lineTo(x, H - 26 - Math.sin(x / 180 + 1) * 14 - Math.sin(x / 67) * 5);
      ctx.lineTo(W, H);
      ctx.fill();
      flakes.draw(f);
      // fairy lights in December
      if (new Date().getMonth() === 11) {
        ctx.strokeStyle = f.light ? "rgba(60,60,60,0.35)" : "rgba(255,255,255,0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const l of lights) {
          const y = 8 + Math.sin(l.x / 46) * 0 + 10 * Math.sin((l.x / W) * Math.PI * 6) ** 2;
          l.y = y;
          if (l === lights[0]) ctx.moveTo(l.x, y);
          else ctx.lineTo(l.x, y);
        }
        ctx.stroke();
        for (const l of lights) {
          const on = 0.55 + 0.45 * Math.sin(f.t * 2 + l.ph);
          const g = ctx.createRadialGradient(l.x, l.y + 6, 0, l.x, l.y + 6, 14);
          g.addColorStop(0, `rgba(${l.c},${0.9 * on})`);
          g.addColorStop(1, `rgba(${l.c},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(l.x - 14, l.y - 8, 28, 28);
          ctx.fillStyle = `rgba(${l.c},${0.6 + 0.4 * on})`;
          ctx.beginPath();
          ctx.ellipse(l.x, l.y + 6, 2.4, 3.4, 0, 0, TAU);
          ctx.fill();
        }
      }
    },
  };
}

function leaves(): Animator {
  const cols = ["232,110,30", "200,60,30", "245,170,50", "150,80,30"];
  return particles(
    38,
    (p, w, h, fresh) => {
      p.x = rand(-40, w);
      p.y = fresh ? rand(0, h) : rand(-50, -20);
      p.r = 6 + p.z * 9;
      p.vy = 18 + p.z * 30;
      p.va = rand(-1.2, 1.2);
    },
    (p, f) => {
      p.y += p.vy * f.dt;
      p.x += (Math.sin(f.t * 0.8 + p.ph) * 30 + 14) * f.dt * p.z;
      p.a += p.va * f.dt;
    },
    (p, f, x, y) => {
      const { ctx } = f;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.a);
      ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(f.t * 1.4 + p.ph)));
      ctx.fillStyle = `rgba(${cols[p.c]},${0.45 + p.z * 0.45})`;
      ctx.beginPath();
      const r = p.r;
      // simple maple-ish leaf: five lobes
      for (let k = 0; k <= 10; k++) {
        const ang = (k / 10) * TAU - Math.PI / 2;
        const rr = k % 2 === 0 ? r : r * 0.45;
        ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(${cols[p.c]},0.9)`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.2);
      ctx.lineTo(0, r * 1.3);
      ctx.stroke();
      ctx.restore();
    },
  );
}

function halloween(): Animator {
  const bats = particles(
    9,
    (p, w, h) => {
      p.x = -30;
      p.y = rand(h * 0.08, h * 0.55);
      p.vx = rand(40, 90);
      p.r = 7 + p.z * 9;
      p.ph = rand(0, TAU);
      if (Math.random() < 0.5) {
        p.x = rand(0, w);
      }
    },
    (p, f) => {
      p.x += p.vx * f.dt;
      p.y += Math.sin(f.t * 2 + p.ph) * 18 * f.dt;
    },
    (p, f, x, y) => {
      const { ctx } = f;
      const flap = Math.sin(f.t * 12 + p.ph);
      const r = p.r;
      ctx.fillStyle = f.light ? `rgba(40,20,60,${0.5 + p.z * 0.4})` : `rgba(10,4,16,${0.75 + p.z * 0.2})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x - r * 0.6, y - r * (0.4 + flap * 0.6), x - r * 1.4, y - r * flap * 0.5);
      ctx.quadraticCurveTo(x - r * 0.9, y + r * 0.1, x - r * 0.5, y + r * 0.25);
      ctx.quadraticCurveTo(x, y + r * 0.1, x + r * 0.5, y + r * 0.25);
      ctx.quadraticCurveTo(x + r * 0.9, y + r * 0.1, x + r * 1.4, y - r * flap * 0.5);
      ctx.quadraticCurveTo(x + r * 0.6, y - r * (0.4 + flap * 0.6), x, y);
      ctx.fill();
    },
    30,
  );
  const sparks = particles(
    40,
    (p, w, h, fresh) => {
      p.x = rand(0, w);
      p.y = fresh ? rand(0, h) : h + 10;
      p.vy = -rand(10, 30);
      p.r = rand(0.8, 2);
    },
    (p, f) => {
      p.y += p.vy * f.dt;
      p.x += Math.sin(f.t + p.ph) * 8 * f.dt;
    },
    (p, f, x, y) => {
      f.ctx.fillStyle = `rgba(255,${120 + p.c * 20},40,${0.3 + 0.5 * Math.abs(Math.sin(f.t * 2 + p.ph))})`;
      f.ctx.beginPath();
      f.ctx.arc(x, y, p.r, 0, TAU);
      f.ctx.fill();
    },
  );
  let W = 0;
  let H = 0;
  return {
    resize(w, h) {
      W = w;
      H = h;
      bats.resize!(w, h);
      sparks.resize!(w, h);
    },
    draw(f) {
      const { ctx } = f;
      // harvest moon
      const mx = W * 0.8 + f.mx * -12;
      const my = H * 0.2 + f.my * -8;
      const R = Math.min(W, H) * 0.09;
      const halo = ctx.createRadialGradient(mx, my, R * 0.8, mx, my, R * 3.2);
      halo.addColorStop(0, "rgba(255,160,60,0.22)");
      halo.addColorStop(1, "rgba(255,160,60,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(mx - R * 3.2, my - R * 3.2, R * 6.4, R * 6.4);
      const moon = ctx.createRadialGradient(mx - R * 0.3, my - R * 0.3, R * 0.1, mx, my, R);
      moon.addColorStop(0, f.light ? "rgba(255,200,120,0.9)" : "rgba(255,214,150,0.95)");
      moon.addColorStop(1, "rgba(240,130,40,0.85)");
      ctx.fillStyle = moon;
      ctx.beginPath();
      ctx.arc(mx, my, R, 0, TAU);
      ctx.fill();
      // fog bands
      for (let k = 0; k < 3; k++) {
        const y = H * (0.7 + k * 0.1);
        const g = ctx.createLinearGradient(0, y - 60, 0, y + 60);
        const a = f.light ? 0.18 : 0.07;
        g.addColorStop(0, "rgba(200,180,255,0)");
        g.addColorStop(0.5, `rgba(200,180,255,${a})`);
        g.addColorStop(1, "rgba(200,180,255,0)");
        ctx.fillStyle = g;
        ctx.save();
        ctx.translate(Math.sin(f.t * 0.1 + k) * 80, 0);
        ctx.fillRect(-100, y - 60, W + 200, 120);
        ctx.restore();
      }
      sparks.draw(f);
      bats.draw(f);
      // pumpkins on the ground
      const pump = (x: number, s: number) => {
        const y = H - s * 0.9;
        ctx.fillStyle = f.light ? "rgba(230,110,20,0.75)" : "rgba(230,110,20,0.55)";
        for (const dx of [-0.45, 0, 0.45]) {
          ctx.beginPath();
          ctx.ellipse(x + dx * s, y, s * 0.55, s * 0.8, 0, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(255,220,90,0.85)";
        ctx.beginPath();
        ctx.moveTo(x - s * 0.35, y - s * 0.1);
        ctx.lineTo(x - s * 0.15, y - s * 0.35);
        ctx.lineTo(x - s * 0.05, y - s * 0.1);
        ctx.moveTo(x + s * 0.35, y - s * 0.1);
        ctx.lineTo(x + s * 0.15, y - s * 0.35);
        ctx.lineTo(x + s * 0.05, y - s * 0.1);
        ctx.fill();
        ctx.fillRect(x - s * 0.35, y + s * 0.2, s * 0.7, s * 0.12);
      };
      pump(W * 0.12, 26);
      pump(W * 0.19, 18);
    },
  };
}

function petals(): Animator {
  const cols = ["255,183,213", "255,205,225", "255,150,195", "250,235,245"];
  return particles(
    55,
    (p, w, h, fresh) => {
      p.x = rand(-40, w);
      p.y = fresh ? rand(0, h) : rand(-40, -10);
      p.r = 3 + p.z * 5;
      p.vy = 16 + p.z * 22;
    },
    (p, f) => {
      p.y += p.vy * f.dt;
      p.x += (Math.sin(f.t * 0.9 + p.ph) * 26 + 20) * f.dt * p.z;
      p.a += p.va * 1.5 * f.dt;
    },
    (p, f, x, y) => {
      const { ctx } = f;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.a);
      ctx.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(f.t * 1.6 + p.ph)));
      ctx.fillStyle = `rgba(${cols[p.c]},${(f.light ? 0.75 : 0.55) + p.z * 0.3})`;
      ctx.beginPath();
      ctx.moveTo(0, -p.r);
      ctx.quadraticCurveTo(p.r, -p.r * 0.2, 0, p.r);
      ctx.quadraticCurveTo(-p.r, -p.r * 0.2, 0, -p.r);
      ctx.fill();
      ctx.restore();
    },
  );
}

function summer(): Animator {
  const motes = particles(
    45,
    (p, w, h, fresh) => {
      p.x = rand(0, w);
      p.y = fresh ? rand(0, h) : h + 10;
      p.vy = -rand(6, 18);
      p.r = 1 + p.z * 3;
    },
    (p, f) => {
      p.y += p.vy * f.dt;
      p.x += Math.sin(f.t * 0.5 + p.ph) * 10 * f.dt;
    },
    (p, f, x, y) => {
      const a = 0.25 + 0.35 * Math.abs(Math.sin(f.t * 1.2 + p.ph));
      const g = f.ctx.createRadialGradient(x, y, 0, x, y, p.r * 3);
      g.addColorStop(0, `rgba(255,220,120,${a})`);
      g.addColorStop(1, "rgba(255,220,120,0)");
      f.ctx.fillStyle = g;
      f.ctx.fillRect(x - p.r * 3, y - p.r * 3, p.r * 6, p.r * 6);
    },
  );
  let W = 0;
  let H = 0;
  return {
    resize(w, h) {
      W = w;
      H = h;
      motes.resize!(w, h);
    },
    draw(f) {
      const { ctx } = f;
      // sun with slowly turning rays
      const sx = W * 0.78 + f.mx * -18;
      const sy = H * 0.14 + f.my * -10;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(f.t * 0.03);
      for (let k = 0; k < 14; k++) {
        ctx.rotate(TAU / 14);
        const g = ctx.createLinearGradient(0, 0, 0, Math.max(W, H) * 0.6);
        g.addColorStop(0, `rgba(255,210,90,${f.light ? 0.16 : 0.1})`);
        g.addColorStop(1, "rgba(255,210,90,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-8, 0);
        ctx.lineTo(8, 0);
        ctx.lineTo(60, Math.max(W, H) * 0.6);
        ctx.lineTo(-60, Math.max(W, H) * 0.6);
        ctx.fill();
      }
      ctx.restore();
      const sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, 70);
      sun.addColorStop(0, "rgba(255,236,170,0.95)");
      sun.addColorStop(0.45, "rgba(255,200,70,0.55)");
      sun.addColorStop(1, "rgba(255,180,40,0)");
      ctx.fillStyle = sun;
      ctx.fillRect(sx - 70, sy - 70, 140, 140);
      // waves
      for (let k = 0; k < 4; k++) {
        const base = H - 18 - k * 16;
        ctx.strokeStyle = `rgba(0,${190 + k * 12},${210 + k * 10},${(f.light ? 0.35 : 0.22) - k * 0.04})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 8) ctx.lineTo(x, base + Math.sin(x / 70 + f.t * (0.8 + k * 0.2) + k) * (5 + k));
        ctx.stroke();
      }
      motes.draw(f);
    },
  };
}

function stars(count = 160, shooting = true): Animator & { stars: { x: number; y: number; r: number; ph: number }[] } {
  let list: { x: number; y: number; r: number; ph: number }[] = [];
  let W = 0;
  let H = 0;
  let shoot: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
  const self = {
    stars: list,
    resize(w: number, h: number) {
      W = w;
      H = h;
      list = Array.from({ length: Math.round(count * Math.max(0.5, (w * h) / (1400 * 900))) }, () => ({ x: rand(0, w), y: rand(0, h * 0.85), r: rand(0.4, 1.5), ph: rand(0, TAU) }));
      self.stars = list;
    },
    draw(f: FrameCtx) {
      const { ctx } = f;
      for (const s of list) {
        const a = 0.35 + 0.65 * Math.abs(Math.sin(f.t * (0.6 + s.r * 0.4) + s.ph));
        ctx.fillStyle = f.light ? `rgba(70,80,140,${a * 0.5})` : `rgba(255,255,255,${a * 0.85})`;
        ctx.beginPath();
        ctx.arc(s.x + f.mx * -6 * s.r, s.y + f.my * -4 * s.r, s.r, 0, TAU);
        ctx.fill();
      }
      if (shooting) {
        if (!shoot && Math.random() < f.dt * 0.12) shoot = { x: rand(W * 0.1, W * 0.7), y: rand(0, H * 0.3), vx: rand(500, 800), vy: rand(150, 300), life: 1 };
        if (shoot) {
          shoot.x += shoot.vx * f.dt;
          shoot.y += shoot.vy * f.dt;
          shoot.life -= f.dt * 1.4;
          const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - shoot.vx * 0.18, shoot.y - shoot.vy * 0.18);
          g.addColorStop(0, `rgba(255,255,255,${Math.max(0, shoot.life)})`);
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.strokeStyle = g;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(shoot.x, shoot.y);
          ctx.lineTo(shoot.x - shoot.vx * 0.18, shoot.y - shoot.vy * 0.18);
          ctx.stroke();
          if (shoot.life <= 0) shoot = null;
        }
      }
    },
  };
  return self;
}

function aurora(): Animator {
  const sky = stars(120, false);
  let W = 0;
  let H = 0;
  return {
    resize(w, h) {
      W = w;
      H = h;
      sky.resize!(w, h);
    },
    draw(f) {
      sky.draw(f);
      const { ctx } = f;
      const bands: [string, number, number][] = [
        ["40,255,160", 0.3, 0],
        ["120,80,255", 0.42, 2],
        ["0,200,255", 0.36, 4],
      ];
      ctx.globalCompositeOperation = f.light ? "source-over" : "lighter";
      for (const [c, yy, off] of bands) {
        for (let x = 0; x <= W; x += 6) {
          const y = H * yy + Math.sin(x / 260 + f.t * 0.25 + off) * 50 + Math.sin(x / 90 + f.t * 0.6 + off) * 14 + f.my * -10;
          const hgt = 110 + Math.sin(x / 140 + f.t * 0.4 + off) * 60;
          const a = (0.06 + 0.05 * Math.sin(x / 70 + f.t + off)) * (f.light ? 1.4 : 1);
          const g = ctx.createLinearGradient(0, y - hgt, 0, y + 20);
          g.addColorStop(0, `rgba(${c},0)`);
          g.addColorStop(0.75, `rgba(${c},${a})`);
          g.addColorStop(1, `rgba(${c},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(x + f.mx * -14, y - hgt, 6.5, hgt + 20);
        }
      }
      ctx.globalCompositeOperation = "source-over";
    },
  };
}

function rain(): Animator {
  const drops = particles(
    140,
    (p, w, h, fresh) => {
      p.x = rand(-60, w);
      p.y = fresh ? rand(0, h) : rand(-60, -10);
      p.vy = 420 + p.z * 420;
      p.r = 8 + p.z * 16;
    },
    (p, f) => {
      p.y += p.vy * f.dt;
      p.x += p.vy * 0.12 * f.dt;
    },
    (p, f, x, y) => {
      const { ctx } = f;
      ctx.strokeStyle = f.light ? `rgba(60,90,140,${0.12 + p.z * 0.2})` : `rgba(170,200,255,${0.08 + p.z * 0.22})`;
      ctx.lineWidth = 0.6 + p.z;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - p.r * 0.12, y - p.r);
      ctx.stroke();
    },
    10,
  );
  return drops;
}

function ocean(): Animator {
  const bubbles = particles(
    45,
    (p, w, h, fresh) => {
      p.x = rand(0, w);
      p.y = fresh ? rand(0, h) : h + 20;
      p.vy = -(18 + p.z * 40);
      p.r = 1.5 + p.z * 5;
    },
    (p, f) => {
      p.y += p.vy * f.dt;
      p.x += Math.sin(f.t * 1.5 + p.ph) * 14 * f.dt;
    },
    (p, f, x, y) => {
      const { ctx } = f;
      ctx.strokeStyle = f.light ? `rgba(0,110,170,${0.2 + p.z * 0.3})` : `rgba(150,220,255,${0.15 + p.z * 0.35})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, p.r, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.beginPath();
      ctx.arc(x - p.r * 0.35, y - p.r * 0.35, p.r * 0.25, 0, TAU);
      ctx.fill();
    },
  );
  let W = 0;
  let H = 0;
  return {
    resize(w, h) {
      W = w;
      H = h;
      bubbles.resize!(w, h);
    },
    draw(f) {
      const { ctx } = f;
      // light rays from the surface
      for (let k = 0; k < 7; k++) {
        const x = (W / 7) * k + Math.sin(f.t * 0.2 + k) * 60 + f.mx * -20;
        const g = ctx.createLinearGradient(0, 0, 0, H * 0.8);
        g.addColorStop(0, `rgba(120,220,255,${f.light ? 0.14 : 0.08})`);
        g.addColorStop(1, "rgba(120,220,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x - 20, 0);
        ctx.lineTo(x + 40, 0);
        ctx.lineTo(x + 160, H * 0.8);
        ctx.lineTo(x + 40, H * 0.8);
        ctx.fill();
      }
      bubbles.draw(f);
    },
  };
}

function synthwave(): Animator {
  const sky = stars(70, false);
  let W = 0;
  let H = 0;
  return {
    resize(w, h) {
      W = w;
      H = h;
      sky.resize!(w, h * 0.55);
    },
    draw(f) {
      sky.draw(f);
      const { ctx } = f;
      const hz = H * 0.62 + f.my * -8;
      const sx = W / 2 + f.mx * -20;
      const R = Math.min(W, H) * 0.16;
      const sun = ctx.createLinearGradient(0, hz - R, 0, hz);
      sun.addColorStop(0, "rgba(255,210,80,0.9)");
      sun.addColorStop(1, "rgba(255,40,160,0.9)");
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, hz, R, Math.PI, 0);
      ctx.clip();
      ctx.fillStyle = sun;
      ctx.fillRect(sx - R, hz - R, R * 2, R);
      ctx.fillStyle = f.light ? "rgba(236,236,240,1)" : "rgba(14,2,24,1)";
      for (let k = 0; k < 6; k++) ctx.fillRect(sx - R, hz - R * 0.45 + k * R * 0.09, R * 2, 2 + k * 1.3);
      ctx.restore();
      // grid
      ctx.strokeStyle = `rgba(255,50,200,${f.light ? 0.4 : 0.35})`;
      ctx.lineWidth = 1;
      const scroll = (f.t * 0.35) % 1;
      for (let k = 0; k < 16; k++) {
        const z = (k + scroll) / 16;
        const y = hz + (H - hz) * z * z;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      for (let k = -16; k <= 16; k++) {
        ctx.beginPath();
        ctx.moveTo(sx + k * 14, hz);
        ctx.lineTo(sx + k * (W / 10) + f.mx * -40, H);
        ctx.stroke();
      }
    },
  };
}

export function makeAnimator(id: SceneId): Animator | null {
  switch (id) {
    case "contours":
      return contours();
    case "winter":
      return snow();
    case "autumn":
      return leaves();
    case "halloween":
      return halloween();
    case "spring":
      return petals();
    case "summer":
      return summer();
    case "aurora":
      return aurora();
    case "night":
      return stars();
    case "rain":
      return rain();
    case "ocean":
      return ocean();
    case "synthwave":
      return synthwave();
    default:
      return null;
  }
}
