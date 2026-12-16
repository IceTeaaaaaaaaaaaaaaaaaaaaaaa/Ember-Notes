// Applies Appearance settings (light/dark, accent color, editor size/width) to the page.
export type ThemeMode = "dark" | "light" | "system";

export interface Accent {
  id: string;
  name: string;
  dark: string;
  light: string;
}

/** Apple system colors, in their dark- and light-mode variants. */
export const ACCENTS: Accent[] = [
  { id: "orange", name: "Orange", dark: "#ff9f0a", light: "#f08c00" },
  { id: "red", name: "Red", dark: "#ff453a", light: "#ff3b30" },
  { id: "pink", name: "Pink", dark: "#ff375f", light: "#ff2d55" },
  { id: "purple", name: "Purple", dark: "#bf5af2", light: "#af52de" },
  { id: "blue", name: "Blue", dark: "#0a84ff", light: "#007aff" },
  { id: "teal", name: "Teal", dark: "#40c8e0", light: "#20a4bc" },
  { id: "green", name: "Green", dark: "#30d158", light: "#28b446" },
  { id: "yellow", name: "Yellow", dark: "#ffd60a", light: "#e6b800" },
  { id: "graphite", name: "Graphite", dark: "#98989d", light: "#7c7c82" },
];

export const EDITOR_SIZES = { small: 14, medium: 15, large: 17 } as const;
export const EDITOR_WIDTHS = { narrow: 680, normal: 780, wide: 1000 } as const;
export type EditorSize = keyof typeof EDITOR_SIZES;
export type EditorWidth = keyof typeof EDITOR_WIDTHS;

export interface Appearance {
  theme: ThemeMode;
  accent: string; // an ACCENTS id or a #rrggbb custom color
  editorSize: EditorSize;
  editorWidth: EditorWidth;
}

export const DEFAULT_APPEARANCE: Appearance = { theme: "dark", accent: "orange", editorSize: "medium", editorWidth: "normal" };

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (c: number[]) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const luminance = ([r, g, b]: number[]) => {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

export function isLight(mode: ThemeMode): boolean {
  if (mode === "system") return window.matchMedia("(prefers-color-scheme: light)").matches;
  return mode === "light";
}

export function accentColor(accent: string, light: boolean): string {
  const preset = ACCENTS.find((a) => a.id === accent);
  if (preset) return light ? preset.light : preset.dark;
  return /^#[0-9a-f]{6}$/i.test(accent) ? accent : ACCENTS[0].dark;
}

export function applyAppearance(a: Appearance): boolean {
  const light = isLight(a.theme);
  const root = document.documentElement;
  root.classList.toggle("light", light);
  const base = rgb(accentColor(a.accent, light));
  // Text on accent fills: dark ink on bright colors, white on deep ones.
  const ink = luminance(base) > 0.4 ? mix(base, [0, 0, 0], 0.88) : [255, 255, 255];
  const vars: Record<string, string> = {
    "--accent": toHex(base),
    "--accent-rgb": base.join(", "),
    "--accent-2": toHex(mix(base, [255, 255, 255], 0.22)),
    "--accent-deep": toHex(mix(base, [0, 0, 0], 0.14)),
    "--accent-ink": toHex(ink),
    "--accent-ink-rgb": ink.map(Math.round).join(", "),
    "--accent-text": toHex(light ? mix(base, [0, 0, 0], 0.3) : mix(base, [255, 255, 255], 0.45)),
    "--glow-rgb": base.join(", "),
    "--editor-size": `${EDITOR_SIZES[a.editorSize] ?? 15}px`,
    "--editor-width": `${EDITOR_WIDTHS[a.editorWidth] ?? 780}px`,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  return light;
}
