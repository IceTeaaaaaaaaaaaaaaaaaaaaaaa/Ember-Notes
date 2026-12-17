// Builds the Android app's web layer: the normal Ember UI plus src/mobile/bridge.ts, with Node
// modules swapped for phone versions. Output goes to dist-mobile/, which Capacitor copies into the APK.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(resolve(__dirname, "package.json"), "utf8"));
const m = (f: string) => resolve(__dirname, "src/mobile", f);

export default defineConfig({
  root: resolve(__dirname, "src/mobile"),
  base: "./",
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: {
    alias: [
      { find: /^node:fs\/promises$/, replacement: m("fs-promises.ts") },
      { find: /^(node:)?fs$/, replacement: m("fs.ts") },
      { find: /^(node:)?path$/, replacement: "path-browserify" },
      { find: /^(node:)?os$/, replacement: m("os.ts") },
      { find: /^(node:)?crypto$/, replacement: m("crypto.ts") },
      { find: /^electron$/, replacement: m("electron.ts") },
    ],
  },
  build: {
    outDir: resolve(__dirname, "dist-mobile"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
});
