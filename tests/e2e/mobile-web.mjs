// Runs the Android build's web layer (dist-mobile) in Chromium at phone size. Capacitor's web
// Filesystem (IndexedDB) stands in for the phone's storage, so this checks the vault bridge, the
// starter vault, editing, tags, trash and the phone layout without an Android device.
// Run: npx vite build -c vite.mobile.config.ts && node tests/e2e/mobile-web.mjs <shots dir>
import { chromium } from "playwright";
import http from "node:http";
import { readFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve("dist-mobile");
const shots = path.resolve(process.argv[2] || ".e2e-mobile");
mkdirSync(shots, { recursive: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png", ".wasm": "application/wasm" };
const server = http.createServer((req, res) => {
  let p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!existsSync(p) || statSync(p).isDirectory()) p = path.join(root, "index.html");
  res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" });
  res.end(readFileSync(p));
});
await new Promise((r) => server.listen(4318, r));

let pass = 0;
let fail = 0;
const check = (name, ok, extra = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`);
};

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/favicon|ERR_|net::|ember:\/\//.test(m.text()) && errors.push(m.text()));
await page.goto("http://localhost:4318/");
await page.waitForSelector(".topbar", { timeout: 30000 });
check("app boots on the phone build", (await page.locator("#boot").count()) === 0);
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(shots, "1-start.png") });

// Starter vault was seeded; open the drawer and find Welcome.
await page.locator(".topbar [title*='sidebar']").click();
await page.waitForSelector(".sidebar-shell");
const items = await page.locator(".sidebar .item").allInnerTexts();
check("starter notes were created", items.some((t) => t.includes("Welcome")), items.slice(0, 8).join(" | "));
await page.screenshot({ path: path.join(shots, "2-drawer.png") });
await page.locator(".sidebar .item", { hasText: "Welcome" }).first().click();
await page.waitForSelector(".ember-editor .bn-editor");
await page.waitForTimeout(500);
check("drawer closes after opening a note", (await page.locator(".sidebar-shell").count()) === 0);
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(shots, "3-note.png") });

// New note, type, and it persists through a reload (IndexedDB).
await page.locator(".topbar [title^='New note']").click();
await page.waitForTimeout(800);
await page.keyboard.type("Groceries");
await page.keyboard.press("Enter");
await page.waitForTimeout(300);
await page.locator(".ember-editor [contenteditable=true]").first().click();
await page.keyboard.press("Control+End");
await page.keyboard.type("Milk and eggs #shopping");
await page.waitForTimeout(1800);
await page.reload();
await page.waitForSelector(".topbar", { timeout: 30000 });
await page.locator(".topbar [title*='sidebar']").click();
await page.waitForSelector(".sidebar-shell");
const after = await page.locator(".sidebar .item").allInnerTexts();
check("a new note survives a restart", after.some((t) => t.includes("Groceries")), after.slice(0, 8).join(" | "));
await page.locator(".sidebar .item", { hasText: "Groceries" }).first().click();
await page.waitForTimeout(800);
const body = await page.locator(".ember-editor").innerText();
check("its text was saved", body.includes("Milk and eggs"), body.slice(0, 80));

// Tags
await page.locator(".topbar [title*='sidebar']").click();
await page.locator(".side-nav .item", { hasText: "Tags" }).click();
await page.waitForSelector(".tag-chip", { timeout: 10000 });
const tags = await page.locator(".tag-chip").allInnerTexts();
check("tags view finds #shopping", tags.some((t) => t.includes("shopping")), tags.join(" | "));
await page.screenshot({ path: path.join(shots, "4-tags.png") });

// Trash and restore
await page.locator(".tag-chip", { hasText: "shopping" }).click();
await page.locator(".tag-note", { hasText: "Groceries" }).click();
await page.waitForTimeout(600);
await page.locator(".toolbar [title='More']").click();
await page.locator(".menu-item", { hasText: "Move to Trash" }).click();
await page.locator(".dialog .btn", { hasText: "Move to Trash" }).click();
await page.waitForTimeout(500);
await page.locator(".topbar [title*='sidebar']").click();
await page.locator(".side-nav .item", { hasText: "Trash" }).click();
await page.waitForSelector(".trash-item");
await page.screenshot({ path: path.join(shots, "5-trash.png") });
await page.locator(".trash-item .btn", { hasText: "Restore" }).click();
await page.waitForTimeout(600);
await page.locator(".topbar [title*='sidebar']").click();
const back = await page.locator(".sidebar .item").allInnerTexts();
check("restore brings the note back", back.some((t) => t.includes("Groceries")));
await page.locator(".drawer-scrim").click({ position: { x: 380, y: 420 } });
await page.waitForTimeout(400);

// Boards and search on the phone
await page.locator(".bottom-nav button", { hasText: "Search" }).click();
await page.keyboard.type("milk");
await page.waitForTimeout(500);
check("search finds note contents", (await page.locator(".palette-item").allInnerTexts()).some((t) => t.includes("Groceries")));
await page.screenshot({ path: path.join(shots, "6-search.png") });
await page.keyboard.press("Escape");

// Light mode
await page.locator(".bottom-nav button", { hasText: "Search" }).click();
await page.keyboard.type("toggle light");
await page.locator(".palette-item", { hasText: "Toggle light" }).click();
await page.waitForTimeout(900);
check("light mode switches", await page.evaluate(() => document.documentElement.classList.contains("light")));
await page.screenshot({ path: path.join(shots, "7-light.png") });

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
server.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
