// E2E for background themes: Settings picker, every scene draws on the canvas, contour lines
// react to the pointer and the page, glow strength, and the phone bottom bar.
// Run: npx electron-vite build && node tests/e2e/themes.mjs <scratch dir>
import { _electron as electron } from "playwright";
import { mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import path from "node:path";

const scratch = path.resolve(process.argv[2] || ".e2e-themes");
const cfgDir = path.join(scratch, "cfg");
const vaultDir = path.join(scratch, "vault");
const shots = path.join(scratch, "shots");
rmSync(scratch, { recursive: true, force: true });
mkdirSync(cfgDir, { recursive: true });
mkdirSync(shots, { recursive: true });
mkdirSync(path.join(vaultDir, "Boards"), { recursive: true });
writeFileSync(path.join(vaultDir, "Soup.md"), "Warm soup. #recipe\n");
writeFileSync(path.join(cfgDir, "config.json"), JSON.stringify({ vaultPath: vaultDir, httpPort: 27198, token: "t", httpEnabled: false, reminders: false, quickCapture: false }));

let pass = 0;
let fail = 0;
const check = (name, ok, extra = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`);
};
const app = await electron.launch({ args: ["."], env: { ...process.env, EMBER_CONFIG_DIR: cfgDir } });
const win = await app.firstWindow();
const errors = [];
win.on("pageerror", (e) => errors.push(String(e)));
await win.waitForSelector(".sidebar");
await win.setViewportSize({ width: 1300, height: 820 });

// Count lit pixels on the scene canvas (sampled).
const lit = () =>
  win.evaluate(() => {
    const c = document.querySelector(".scene-canvas");
    if (!c || !c.width) return -1;
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4 * 37) if (d[i] > 8) n++;
    return n;
  });
const sceneOf = () => win.locator(".backdrop").getAttribute("data-scene");
const openSettings = async () => {
  if ((await win.locator(".scene-grid").count()) === 0) {
    await win.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: ",", ctrlKey: true })));
    await win.waitForSelector(".scene-grid");
    await win.waitForTimeout(300);
  }
};
const tile = async (name) => {
  await openSettings();
  await win.locator(".scene-tile", { hasText: new RegExp("^" + name + "$") }).click();
};
const pickAndClose = async (name) => {
  await tile(name);
  await win.keyboard.press("Escape");
  await win.waitForTimeout(1300);
};

const month = new Date().getMonth();
const expected = month === 11 || month <= 1 ? "winter" : month <= 4 ? "spring" : month <= 7 ? "summer" : month === 9 || month === 10 ? null : "autumn";
const first = await sceneOf();
check("default theme follows the season", expected ? first === expected : ["autumn", "halloween", "winter"].includes(first), first);

await openSettings();
const tiles = await win.locator(".scene-tile").count();
check("settings lists Auto plus 12 themes", tiles === 13, String(tiles));
await win.screenshot({ path: path.join(shots, "picker.png") });

for (const name of ["Contours", "Winter", "Autumn", "Halloween", "Spring", "Summer", "Aurora", "Night sky", "Rain", "Ocean", "Synthwave"]) {
  await tile(name);
  await win.waitForTimeout(900);
  const n = await lit();
  check(`${name} theme draws`, n > 5, `${await sceneOf()} lit=${n}`);
}
await tile("Glow");
await win.waitForTimeout(300);
check("Glow theme clears the animation layer", (await lit()) <= 0);

await win.locator(".seg-inline button", { hasText: "Strong" }).click();
await win.waitForTimeout(300);
const k = await win.locator(".backdrop").evaluate((el) => el.style.getPropertyValue("--glow-k"));
check("Strong glow raises the glow level", k === "1.45", k);
const saved = JSON.parse(readFileSync(path.join(cfgDir, "config.json"), "utf8"));
check("theme choice is saved", saved.scene === "glow" && saved.glow === "strong", `${saved.scene}/${saved.glow}`);

await pickAndClose("Contours");
const snap = () => win.evaluate(() => document.querySelector(".scene-canvas").toDataURL("image/png"));
await win.mouse.move(100, 100);
await win.waitForTimeout(1200);
const a = await snap();
await win.mouse.move(1200, 760);
await win.waitForTimeout(1200);
const b = await snap();
check("contour lines move with the cursor", a !== b);
await win.screenshot({ path: path.join(shots, "contours-note.png") });
await win.locator(".side-nav .item", { hasText: "Calendar" }).click();
await win.waitForTimeout(1600);
await win.screenshot({ path: path.join(shots, "contours-calendar.png") });
check("contour lines change with the page", (await snap()) !== b);

for (const sc of ["Winter", "Halloween", "Summer", "Aurora", "Synthwave", "Spring", "Autumn"]) {
  await pickAndClose(sc);
  await win.screenshot({ path: path.join(shots, `${sc.toLowerCase()}.png`) });
}

await win.setViewportSize({ width: 400, height: 820 });
await win.waitForTimeout(600);
check("phone shows the bottom bar", await win.locator(".bottom-nav").isVisible());
await win.locator(".bottom-nav button", { hasText: "Search" }).click();
await win.waitForTimeout(400);
check("bottom bar Search opens search", (await win.locator(".palette").count()) === 1);
await win.keyboard.press("Escape");
await win.waitForTimeout(300);
await win.screenshot({ path: path.join(shots, "phone.png") });
await win.setViewportSize({ width: 1300, height: 820 });
await win.waitForTimeout(300);
check("desktop hides the bottom bar", !(await win.locator(".bottom-nav").isVisible()));

check("no page errors", errors.length === 0, errors.join(" | "));
await app.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
