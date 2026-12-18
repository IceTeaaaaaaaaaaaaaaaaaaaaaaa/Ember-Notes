// End-to-end checks for the v0.4 features: node tests/e2e/features.mjs <scratchDir>
// Templates, version history, tabs, split view, graph, calendar, due dates & reminders, bug boards,
// game-dev blocks, asset paste, web clipper, image/PDF text search, quick capture and export.
import { _electron as electron } from "playwright";
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const scratch = path.resolve(process.argv[2] ?? "e2e-features");
const cfgDir = path.join(scratch, "cfg");
const V = path.join(scratch, "vault");
const shots = path.join(scratch, "shots");
const out = path.join(scratch, "exports");
rmSync(scratch, { recursive: true, force: true });
for (const d of [cfgDir, shots, out]) mkdirSync(d, { recursive: true });
writeFileSync(path.join(cfgDir, "config.json"), JSON.stringify({ vaultPath: V, httpPort: 27198, token: "e2e-token", httpEnabled: false, autoUpdate: false, theme: process.env.THEME || "dark" }));

const results = [];
const check = (name, ok, extra = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`);
const read = (p) => readFileSync(path.join(V, p), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, "0");
const iso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const waitFor = async (fn, ms = 10000, step = 250) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* retry */
    }
    await sleep(step);
  }
  return null;
};

const app = await electron.launch({ args: ["."], env: { ...process.env, EMBER_CONFIG_DIR: cfgDir } });
const win = await app.firstWindow();
const errors = [];
win.on("pageerror", (e) => errors.push("pageerror: " + String(e)));
win.on("console", (m) => m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text()) && errors.push("console: " + m.text()));
const shot = (n) => win.screenshot({ path: path.join(shots, n + ".png") });
const ipc = (ch, ...a) => win.evaluate(([c, args]) => window.ember[c](...args), [ch, a]);
const palette = async (text) => {
  await win.keyboard.press("Control+k");
  await win.waitForSelector(".palette input");
  await sleep(150);
  await win.keyboard.type(text);
  await sleep(250);
  await win.keyboard.press("Enter");
  await sleep(500);
};

let server;
try {
  await win.waitForSelector(".ember-editor", { timeout: 20000 });
  await sleep(1200);
  // Export dialogs and "show in folder" are stubbed so the test never blocks on native UI.
  await app.evaluate(({ dialog, shell }, dir) => {
    let n = 0;
    dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: `${dir}/export-${++n}.${(o.filters?.[0]?.extensions?.[0]) || "bin"}` });
    shell.showItemInFolder = () => {};
  }, out.replace(/\\/g, "/"));

  // ---------- templates ----------
  await win.click('.topbar button[title="More"]');
  await win.click('.menu-item:has-text("New from a template")');
  await win.waitForSelector(".tpl-win .tpl-card");
  const cats = await win.$$eval(".tpl-cats button", (b) => b.map((x) => x.textContent));
  check("template gallery has categories", ["School", "Game dev", "Home & life"].every((c) => cats.includes(c)), cats.join(", "));
  const names = await win.$$eval(".tpl-card b", (b) => b.map((x) => x.textContent));
  check("built-in templates include homework, game design, recipe", ["Homework", "Game design doc", "Recipe", "Meeting", "Book notes"].every((n) => names.includes(n)), `${names.length} cards`);
  await shot("01-templates");
  await win.click('.tpl-card:has(b:text-is("Homework"))');
  await sleep(1200);
  const hwPath = `Homework ${iso()}.md`;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  check("new note from the Homework template", existsSync(path.join(V, hwPath)) && read(hwPath).includes("## Assignment") && read(hwPath).includes(`📅 ${iso(tomorrow)}`));
  const title = await win.inputValue(".title-input");
  check("…and it opens with the filled-in title", title === `Homework ${iso()}`, title);

  // /template inserts into the open note
  await win.click(".ember-editor .bn-block-content >> nth=-1");
  await win.keyboard.press("Control+End");
  await win.keyboard.press("Enter");
  await win.keyboard.type("/template");
  await sleep(400);
  await win.keyboard.press("Enter");
  await win.waitForSelector(".tpl-win");
  await win.click('.tpl-card:has(b:text-is("Recipe"))');
  const inserted = await waitFor(() => read(hwPath).includes("## Ingredients"), 6000);
  check("/template inserts a template into the note", !!inserted);

  // ---------- version history ----------
  await sleep(600);
  await win.keyboard.press("Control+Shift+H");
  await win.waitForSelector(".hist-win");
  const versions = await waitFor(async () => (await win.$$(".hist-item")).length, 4000);
  check("version history lists earlier versions", versions >= 1, `${versions}`);
  const diffShown = await waitFor(async () => (await win.$$(".hist-diff pre .add")).length, 4000);
  check("history shows what changed", diffShown > 0);
  await shot("02-history");
  await win.click("text=Restore this version");
  const restored = await waitFor(() => !read(hwPath).includes("## Ingredients"), 5000);
  check("restoring a version brings back the old text", !!restored);
  const afterRestore = await waitFor(async () => !(await win.$("text=## Ingredients")) && (await win.$$eval(".ember-editor h2", (h) => h.map((x) => x.textContent))).every((t) => t !== "Ingredients"), 4000);
  check("…and the editor shows it", !!afterRestore);
  const hist2 = await ipc("history:list", hwPath);
  check("the replaced version is kept too", hist2.length >= 2, `${hist2.length}`);

  // ---------- tabs ----------
  await win.keyboard.press("Control+t");
  await sleep(400);
  check("Ctrl+T opens a new tab", (await win.$$(".tab")).length === 2);
  await win.click('.sidebar .item:has(.label:text-is("Welcome"))');
  await sleep(700);
  const tabTitles = await win.$$eval(".tab span", (t) => t.map((x) => x.textContent));
  check("the new tab shows the note picked in it", tabTitles.join("|") === `Homework ${iso()}|Welcome`, tabTitles.join("|"));
  await win.click(".tab >> nth=0");
  await sleep(600);
  check("switching tabs shows that tab's note", (await win.inputValue(".title-input")) === `Homework ${iso()}`);
  await win.keyboard.press("Control+w");
  await sleep(400);
  check("Ctrl+W closes the tab", (await win.$$(".tab")).length === 0 && (await win.inputValue(".title-input")) === "Welcome");
  await win.click('.sidebar .item:has(.label:text-is("Connecting AI agents"))', { modifiers: ["Control"] });
  await sleep(600);
  check("Ctrl+click opens a note in a new tab", (await win.$$(".tab")).length === 2);
  await shot("03-tabs");

  // ---------- split view ----------
  await win.click('.sidebar .item:has(.label:text-is("Welcome"))', { button: "right" });
  await win.click('.menu-item:has-text("Open in split view")');
  await sleep(900);
  const editors = await win.$$(".ember-editor");
  check("split view shows two notes side by side", !!(await win.$(".split-pane .ember-editor")) && editors.length === 2);
  await shot("04-split");
  await win.click('.split-head button[title="Close split view"]');
  await sleep(500);
  check("closing the split leaves one pane", !(await win.$(".split-pane")));

  // ---------- due dates, calendar, reminders ----------
  const now = new Date(Date.now() - 60_000);
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  await ipc("notes:write", "Plans.md", `- [ ] Pay the server bill 📅 ${iso()}\n- [ ] Stretch 📅 ${iso()} ⏰ ${hhmm}\n- [x] Done thing 📅 ${iso()}\n`);
  const due = await ipc("due:list");
  check("due items are found (open tasks only)", due.filter((d) => d.path === "Plans.md").length === 2, JSON.stringify(due.map((d) => d.text)));
  await win.keyboard.press("Control+Shift+C");
  await win.waitForSelector(".cal-grid");
  await sleep(600);
  const calItems = await win.$$eval(".cal-day.today .cal-item", (x) => x.map((e) => e.textContent));
  check("calendar shows today's due items", calItems.some((t) => t.includes("Pay the server bill")), calItems.join(" | "));
  check("upcoming list shows them too", (await win.$$(".cal-up")).length >= 2);
  await shot("05-calendar");
  await win.click(".cal-day.today .cal-num");
  await sleep(1000);
  check("clicking a day opens its daily note", existsSync(path.join(V, `Daily/${iso()}.md`)) && (await win.inputValue(".title-input")) === iso());
  const reminded = await waitFor(() => existsSync(path.join(V, ".ember/reminders.json")) && read(".ember/reminders.json").includes("Stretch"), 45000, 1000);
  check("a reminder notification fired for the timed task", !!reminded);

  // ---------- bug & feature board ----------
  await palette("New bug & feature tracker");
  await win.waitForSelector(".tpl-win .tpl-card");
  await win.click('.tpl-card:has(b:text-is("Bug & feature tracker"))');
  await win.waitForSelector(".dialog input");
  await win.fill(".dialog input", "Game bugs");
  await win.keyboard.press("Enter");
  await win.waitForSelector(".board-col");
  const cols = await win.$$eval(".board-col-title, .col-title, .board-col h3, .board-col header", (x) => x.map((e) => e.textContent.trim()));
  const boardNote = read("Boards/Game bugs.md");
  check("bug tracker board has the five lists", ["Bugs", "To do", "Doing", "Testing", "Live"].every((c) => boardNote.includes(c)), cols.join(","));
  const card = await ipc("boards:addCard", "Game bugs", "Players fall through the lobby floor");
  const cardText = read(card.path);
  check("new cards get priority, type and steps to reproduce", /priority: Medium/.test(cardText) && /type: Bug/.test(cardText) && cardText.includes("## Steps to reproduce"));
  await ipc("notes:setFrontmatter", card.path, { due: iso(), priority: "High", place: "Lobby" });
  await sleep(1200);
  const chips = await win.$$eval(".kcard .chip", (x) => x.map((e) => e.className + ":" + e.textContent));
  check("cards show priority, type, place and due chips", chips.some((c) => c.includes("prio-high")) && chips.some((c) => c.includes("type-bug")) && chips.some((c) => c.includes("Lobby")) && chips.some((c) => c.includes("due now")), chips.join(" | "));
  await shot("06-bug-board");
  const dueBoard = await ipc("due:list");
  check("card due dates appear in the calendar data", dueBoard.some((d) => d.kind === "note" && d.text === "Players fall through the lobby floor"));
  // export the board
  await win.click('.toolbar button[title="More"]');
  await win.click("text=Export as PDF");
  const boardPdf = await waitFor(() => readdirSync(out).find((f) => f.endsWith(".pdf")), 15000);
  check("board exports as a PDF", !!boardPdf && readFileSync(path.join(out, boardPdf)).subarray(0, 4).toString() === "%PDF");

  // ---------- game-dev blocks ----------
  const calcData = { columns: [{ name: "Weapon" }, { name: "Damage" }, { name: "Fire Rate" }, { name: "DPS", formula: "Damage * [Fire Rate]" }], rows: [["Pistol", "12", "3", ""], ["Rifle", "18", "6", ""]] };
  const marker = (o) => `<!-- ember:${JSON.stringify(o)} -->`;
  const gameNote = [
    "Intro line.",
    "",
    marker({ type: "palette", props: { title: "UI colors", colors: JSON.stringify([{ hex: "#ff9f0a", name: "Primary" }, { hex: "#1c1c1e", name: "Dark" }, { hex: "#30d158", name: "Good" }]) } }),
    "🎨 **UI colors:** #FF9F0A Primary · #1C1C1E Dark · #30D158 Good",
    "",
    marker({ type: "calcTable", props: { title: "Weapons", data: JSON.stringify(calcData) } }),
    "**Weapons**",
    "",
    "| Weapon | Damage | Fire Rate | DPS (= Damage * [Fire Rate]) |",
    "| --- | --- | --- | --- |",
    "| Pistol | 12 | 3 | 36 |",
    "| Rifle | 18 | 6 | 108 |",
    "",
    marker({ type: "robloxAsset", props: { assetId: "1818", name: "Classic Crossroads", assetType: "Place", creator: "Roblox", note: "Map reference" } }),
    "[Classic Crossroads · Place · rbxassetid://1818](https://create.roblox.com/store/asset/1818) — Map reference",
    "",
    "Last line.",
    "",
  ].join("\n");
  await ipc("notes:write", "Game dev.md", gameNote);
  await ipc("notes:write", "Index.md", "See [[Game dev]] and [[Plans]] and [[Welcome]].\n");
  await sleep(1000);
  await win.keyboard.press("Control+k");
  await win.waitForSelector(".palette input");
  await win.keyboard.type("Game dev");
  await sleep(300);
  await win.keyboard.press("Enter");
  await win.waitForSelector(".ember-calc");
  await sleep(1500);
  check("opening the game note doesn't rewrite it", read("Game dev.md") === gameNote);
  check("palette block shows its swatches", (await win.$$(".pal-swatch:not(.add)")).length === 3);
  const dps = await win.$$eval(".ember-calc td.f", (x) => x.map((e) => e.textContent));
  check("balance table computes formulas", dps.join(",") === "36,108", dps.join(","));
  check("asset card shows the saved asset", (await win.textContent(".ember-asset .asset-name")) === "Classic Crossroads");
  await win.click('.ember-calc button:has-text("Copy as Luau")');
  await sleep(300);
  const luau = await app.evaluate(({ clipboard }) => clipboard.readText());
  check("balance table copies as a Luau module", luau.includes('["Pistol"] = { Damage = 12, FireRate = 3, DPS = 36 }') && luau.trim().endsWith("}"), luau.split("\n")[2]);
  // edit a value: the formula updates and the note is saved
  const dmg = await win.$(".ember-calc tbody tr >> nth=0 >> td >> nth=1 >> input");
  await dmg.click();
  await dmg.fill("20");
  await win.keyboard.press("Enter");
  await sleep(1200);
  const dps2 = await win.$$eval(".ember-calc td.f", (x) => x.map((e) => e.textContent));
  check("editing a value recomputes and saves", dps2[0] === "60" && read("Game dev.md").includes("| Pistol | 20 | 3 | 60 |"), dps2.join(","));
  await shot("07-game-blocks");
  // slash menu inserts a balance table; pasting rbxassetid makes an asset card
  await win.click(".ember-editor .bn-block-content:has-text('Last line.')");
  await win.keyboard.press("End");
  await win.keyboard.press("Enter");
  await win.keyboard.type("/balance");
  await sleep(400);
  await win.keyboard.press("Enter");
  await sleep(800);
  check("/balance inserts a balance table", (await win.$$(".ember-calc")).length === 2);
  await win.click(".ember-editor .bn-block-content:has-text('Intro line.')");
  await win.keyboard.press("End");
  await win.keyboard.press("Enter");
  await app.evaluate(({ clipboard }) => clipboard.writeText("rbxassetid://1818"));
  await win.keyboard.press("Control+v");
  await sleep(1500);
  const assets = (await win.$$(".ember-asset")).length;
  check("pasting rbxassetid:// creates an asset card", assets === 2, `${assets}`);
  const savedGame = await waitFor(() => (read("Game dev.md").match(/"type":"robloxAsset"/g) ?? []).length === 2 && (read("Game dev.md").match(/"type":"calcTable"/g) ?? []).length === 2, 5000);
  check("new blocks are saved to the note", !!savedGame);
  const fetched = await waitFor(async () => (await win.$$eval(".ember-asset .asset-name", (x) => x.map((e) => e.textContent))).filter((t) => t && !t.startsWith("Asset ")).length === 2, 8000);
  check("pasted asset fetched its details from Roblox (network)", !!fetched, fetched ? "" : "offline or Roblox API unavailable");
  // export the note
  await win.click('.toolbar button[title="More"]');
  await win.click("text=Export as web page");
  const htmlFile = await waitFor(() => readdirSync(out).find((f) => f.endsWith(".html")), 8000);
  const html = htmlFile ? readFileSync(path.join(out, htmlFile), "utf8") : "";
  check("note exports as a standalone web page", html.includes("<h1 class=\"doc-title\">Game dev</h1>") && html.includes("UI colors") && html.includes("<table"));
  await win.click('.toolbar button[title="More"]');
  await win.click("text=Export as PDF");
  const pdfs = await waitFor(() => readdirSync(out).filter((f) => f.endsWith(".pdf")).length === 2, 15000);
  check("note exports as a PDF", !!pdfs);

  // ---------- graph ----------
  await win.keyboard.press("Control+Shift+G");
  await win.waitForSelector(".graph-canvas");
  await sleep(2500);
  const legend = await win.textContent(".graph-legend");
  const g = await ipc("graph:get");
  check("graph has notes and links", g.edges.length >= 3 && /\d+ notes/.test(legend), legend);
  await shot("08-graph");

  // ---------- web clipper ----------
  const png = await win.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 360;
    const x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.fillRect(0, 0, 900, 360);
    x.fillStyle = "#000";
    x.font = "bold 64px Arial";
    x.fillText("RECEIPT TOTAL 4242", 40, 140);
    x.font = "48px Arial";
    x.fillText("Coffee beans and milk", 40, 250);
    return c.toDataURL("image/png").split(",")[1];
  });
  const pngBytes = Buffer.from(png, "base64");
  server = http.createServer((req, res) => {
    if (req.url === "/pic.png") return res.writeHead(200, { "content-type": "image/png" }).end(pngBytes);
    res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html><head><title>How to build a lobby | Dev Blog</title><meta name="author" content="Sam Builder"></head><body>
<nav>Home · Blog · About</nav><article><h1>How to build a lobby</h1>
<p>${"A good lobby teaches players where to go without a single word of text. ".repeat(8)}</p>
<img src="/pic.png" alt="Lobby sketch">
<h2>Lighting</h2><p>${"Use warm lights near the portals and cooler lights at the edges so the eye is pulled toward the play area. ".repeat(6)}</p>
<pre><code class="language-lua">local Lighting = game:GetService("Lighting")</code></pre></article><footer>© Dev Blog</footer></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/lobby`;
  await palette(url);
  const clipPath = await waitFor(() => existsSync(path.join(V, "Clippings")) && readdirSync(path.join(V, "Clippings"))[0], 15000);
  const clip = clipPath ? read(`Clippings/${clipPath}`) : "";
  check("web clipper saves the article as a note", clipPath === "How to build a lobby.md" && clip.includes("## Lighting") && clip.includes(`source: "${url}"`) && clip.includes('author: "Sam Builder"'), clipPath || "no file");
  check("…without the page's menu and footer", !clip.includes("Home · Blog") && !clip.includes("© Dev Blog"));
  check("…with its image downloaded into attachments", /!\[Lobby sketch\]\(attachments\/pic[^)]*\.png\)/.test(clip));
  check("…and code blocks kept", clip.includes("```lua\nlocal Lighting"));
  await sleep(800);
  check("the clipped note opens", (await win.inputValue(".title-input")) === "How to build a lobby");
  await shot("09-clipping");

  // ---------- text in images and PDFs ----------
  await ipc("att:save", "receipt.png", new Uint8Array(pngBytes));
  const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 58>>stream
BT /F1 24 Tf 72 700 Td (Quarterly invoice zebra) Tj ET
endstream
endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF
`;
  await ipc("att:save", "invoice.pdf", new Uint8Array(Buffer.from(pdf, "latin1")));
  await ipc("index:run");
  const imgHit = await waitFor(async () => (await ipc("notes:search", "4242")).find((h) => h.kind === "image"), 120000, 1500);
  check("search finds text inside an image (OCR)", !!imgHit, imgHit ? imgHit.snippet : "not found");
  const pdfHit = await waitFor(async () => (await ipc("notes:search", "zebra")).find((h) => h.kind === "pdf"), 30000, 1000);
  check("search finds text inside a PDF", !!pdfHit, pdfHit ? pdfHit.snippet : "not found");
  await win.keyboard.press("Control+k");
  await win.keyboard.type("4242");
  await sleep(900);
  const groups = await win.$$eval(".palette-group", (x) => x.map((e) => e.textContent));
  check("search box shows image/PDF matches", groups.includes("Text in images and PDFs"), groups.join(","));
  await shot("10-image-search");
  await win.keyboard.press("Escape");

  // ---------- quick capture ----------
  await ipc("capture:open");
  const capWin = await waitFor(() => app.windows().find((w) => w.url().includes("#capture")), 8000);
  check("quick capture window opens", !!capWin);
  if (capWin) {
    await capWin.waitForSelector(".capture textarea");
    await capWin.fill(".capture textarea", "Idea: double jump pads in the lobby");
    await capWin.screenshot({ path: path.join(shots, "11-capture.png") });
    await capWin.press(".capture textarea", "Enter");
    const captured = await waitFor(() => read(`Daily/${iso()}.md`).includes("Idea: double jump pads in the lobby"), 5000);
    check("Enter saves the capture to today's daily note", !!captured);
  }
  const registered = await app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered("CommandOrControl+Shift+Space"));
  check("the global capture shortcut is registered", registered);

  // ---------- light mode pass ----------
  await ipc("config:set", { theme: "light" });
  await sleep(500);
  await win.click('.topbar button[title="More"]');
  await win.click('.menu-item:has-text("New from a template")');
  await win.waitForSelector(".tpl-win .tpl-card");
  await sleep(400);
  await shot("12-templates-light");
  await win.keyboard.press("Escape");
  await win.click(".scrim").catch(() => {});
  await win.keyboard.press("Control+Shift+C");
  await sleep(800);
  await shot("13-calendar-light");
  await ipc("config:set", { theme: "dark" });
} catch (e) {
  check("no exception during the run", false, String(e?.stack || e).split("\n").slice(0, 3).join(" "));
  await shot("zz-error").catch(() => {});
} finally {
  server?.close();
  check("no renderer errors", errors.length === 0, errors.slice(0, 3).join(" | "));
  await app.close().catch(() => {});
}

console.log(results.join("\n"));
console.log(`\n${results.filter((r) => r.startsWith("PASS")).length}/${results.length} passed`);
