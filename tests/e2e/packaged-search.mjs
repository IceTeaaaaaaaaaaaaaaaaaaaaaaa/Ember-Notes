// Checks that image OCR and PDF text search work in a packaged build:
// node tests/e2e/packaged-search.mjs release/win-unpacked/Ember.exe <scratch dir>
import { _electron as electron } from "playwright";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
const [exe, scratch] = process.argv.slice(2);
rmSync(scratch, { recursive: true, force: true });
mkdirSync(path.join(scratch, "cfg"), { recursive: true });
writeFileSync(path.join(scratch, "cfg/config.json"), JSON.stringify({ vaultPath: path.join(scratch, "vault"), httpEnabled: false, autoUpdate: false }));
const app = await electron.launch({ executablePath: exe, env: { ...process.env, EMBER_CONFIG_DIR: path.join(scratch, "cfg") } });
const win = await app.firstWindow();
await win.waitForSelector(".ember-editor", { timeout: 30000 });
const png = await win.evaluate(() => { const c = document.createElement("canvas"); c.width = 800; c.height = 200; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 800, 200); x.fillStyle = "#000"; x.font = "bold 64px Arial"; x.fillText("PACKAGED 7781", 40, 120); return Array.from(atob(c.toDataURL("image/png").split(",")[1]), (ch) => ch.charCodeAt(0)); });
await win.evaluate((b) => window.ember["att:save"]("p.png", new Uint8Array(b)), png);
const pdf = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 50>>stream\nBT /F1 24 Tf 72 700 Td (Packaged walrus) Tj ET\nendstream\nendobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";
await win.evaluate((t) => window.ember["att:save"]("p.pdf", new TextEncoder().encode(t)), pdf);
await win.evaluate(() => window.ember["index:run"]());
let img = null, doc = null;
for (let i = 0; i < 90 && !(img && doc); i++) {
  await new Promise((r) => setTimeout(r, 1500));
  img ??= (await win.evaluate(() => window.ember["notes:search"]("7781"))).find((h) => h.kind === "image");
  doc ??= (await win.evaluate(() => window.ember["notes:search"]("walrus"))).find((h) => h.kind === "pdf");
}
console.log("image OCR:", !!img, "| pdf text:", !!doc);
await app.close();
