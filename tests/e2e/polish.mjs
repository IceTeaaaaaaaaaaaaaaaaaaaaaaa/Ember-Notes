// E2E for the 0.5 features: Tags view, Trash restore, focus mode, focus timer, word count,
// palette commands, and the phone layout at a narrow size.
// Run: npx electron-vite build && node tests/e2e/polish.mjs <scratch dir>
import { _electron as electron } from "playwright";
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import path from "node:path";

const scratch = path.resolve(process.argv[2] || ".e2e-polish");
const cfgDir = path.join(scratch, "cfg");
const vaultDir = path.join(scratch, "vault");
const shots = path.join(scratch, "shots");
rmSync(scratch, { recursive: true, force: true });
mkdirSync(cfgDir, { recursive: true });
mkdirSync(shots, { recursive: true });
mkdirSync(path.join(vaultDir, "Recipes"), { recursive: true });
writeFileSync(path.join(vaultDir, "Recipes", "Pasta.md"), "---\ntags: [recipe, quick]\n---\nBoil water. Add pasta. #dinner\n");
writeFileSync(path.join(vaultDir, "Soup.md"), "A warm soup for winter evenings. #recipe #winter\n\nOne two three four five six seven eight nine ten.\n");
writeFileSync(path.join(cfgDir, "config.json"), JSON.stringify({ vaultPath: vaultDir, httpPort: 27199, token: "t", httpEnabled: false, reminders: false, quickCapture: false }));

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

// Tags
await win.locator(".side-nav .item", { hasText: "Tags" }).click();
await win.waitForSelector(".tag-chip");
const chips = await win.locator(".tag-chip").allInnerTexts();
check("tags view lists every tag", ["recipe", "quick", "dinner", "winter"].every((t) => chips.some((c) => c.includes(t))), chips.join(" | "));
await win.locator(".tag-chip", { hasText: "recipe" }).click();
await win.waitForSelector(".tag-note");
const tagged = await win.locator(".tag-note").allInnerTexts();
check("picking a tag shows its notes", tagged.length === 2 && tagged.some((t) => t.includes("Pasta")) && tagged.some((t) => t.includes("Soup")), tagged.join(" | "));
await win.locator(".tags-search input").fill("win");
check("tag filter narrows the cloud", (await win.locator(".tag-chip").count()) === 1);
await win.waitForTimeout(300);
await win.screenshot({ path: path.join(shots, "tags.png") });
await win.locator(".tag-note", { hasText: "Soup" }).click();
await win.waitForSelector(".ember-editor .bn-editor");

// Word count (NoteView's own)
await win.waitForTimeout(800);
const wc = await win.locator(".word-count").innerText();
check("word count shows for a note", /\d+ words/.test(wc), wc);

// Focus mode
await win.keyboard.press("Control+Shift+F");
await win.waitForTimeout(500);
check("focus mode hides the sidebar", (await win.locator(".focus-mode").count()) === 1 && (await win.locator(".sidebar-shell").count()) === 0);
await win.screenshot({ path: path.join(shots, "focus.png") });
await win.keyboard.press("Escape");
await win.waitForTimeout(500);
check("Esc leaves focus mode", (await win.locator(".focus-mode").count()) === 0 && (await win.locator(".sidebar-shell").count()) === 1);

// Trash: delete Soup, restore it
await win.locator(".toolbar [title='More']").click();
await win.locator(".menu-item", { hasText: "Move to Trash" }).click();
await win.locator(".dialog .btn", { hasText: "Move to Trash" }).click();
await win.waitForTimeout(400);
check("note left the vault", !existsSync(path.join(vaultDir, "Soup.md")));
await win.locator(".side-nav .item", { hasText: "Trash" }).click();
await win.waitForSelector(".trash-item");
const ti = await win.locator(".trash-item").first().innerText();
check("trash lists the deleted note with a preview", ti.includes("Soup") && ti.includes("warm soup"), ti.replace(/\n/g, " / "));
await win.screenshot({ path: path.join(shots, "trash.png") });
await win.locator(".trash-item .btn", { hasText: "Restore" }).click();
await win.waitForTimeout(600);
check("restore puts it back", existsSync(path.join(vaultDir, "Soup.md")) && (await win.locator(".trash-item").count()) === 0);

// Palette commands
await win.keyboard.press("Control+k");
await win.keyboard.type("random note");
await win.waitForTimeout(200);
check("palette has the random note command", (await win.locator(".palette-item.sel").innerText()).includes("random note"));
check("palette selection pill renders", (await win.locator(".palette-item .sel-bg").count()) === 1);
await win.keyboard.press("Enter");
await win.waitForTimeout(500);
check("random note opened a note", (await win.locator(".ember-editor").count()) >= 1);

// Focus timer
await win.locator(".topbar [title='More']").click();
await win.locator(".menu-item", { hasText: "Start focus timer" }).click();
await win.waitForSelector(".timer-pill");
const t1 = await win.locator(".timer-pill .t").innerText();
check("timer starts at 25:00", /^2[45]:\d\d$/.test(t1), t1);
await win.waitForTimeout(1600);
const t2 = await win.locator(".timer-pill .t").innerText();
check("timer counts down", t2 !== "25:00", t2);
await win.locator(".timer-pill").click();
check("timer pauses", (await win.locator(".timer-pill.paused").count()) === 1);
await win.screenshot({ path: path.join(shots, "timer.png") });
await win.locator(".timer-pill").click({ button: "right" });
await win.locator(".menu-item", { hasText: "Stop timer" }).click();
check("timer stops", (await win.locator(".timer-pill").count()) === 0);

// Phone width: sidebar becomes a drawer
await win.setViewportSize({ width: 400, height: 820 });
await win.waitForTimeout(400);
if ((await win.locator(".sidebar-shell").count()) === 0) await win.locator(".topbar [title*='sidebar']").click();
await win.waitForTimeout(400);
const box = await win.locator(".sidebar-shell").boundingBox();
check("narrow: sidebar opens as a drawer over the content", !!box && box.width < 400 && (await win.locator(".drawer-scrim").count()) === 1);
await win.screenshot({ path: path.join(shots, "narrow-drawer.png") });
await win.locator(".sidebar .item", { hasText: "Soup" }).first().click();
await win.waitForTimeout(500);
check("narrow: opening a note closes the drawer", (await win.locator(".sidebar-shell").count()) === 0);
await win.screenshot({ path: path.join(shots, "narrow-note.png") });

check("no page errors", errors.length === 0, errors.join(" | "));
await app.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
