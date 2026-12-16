// Full end-to-end run on a throwaway vault: node tests/e2e/full.mjs <scratchDir>
// Drives the real app (Playwright + Electron) and talks to its MCP server like an agent would.
import { _electron as electron } from "playwright";
import { mkdirSync, writeFileSync, readFileSync, rmSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const scratch = path.resolve(process.argv[2] ?? "e2e-tmp");
const cfgDir = path.join(scratch, "cfg");
const V = path.join(scratch, "vault");
const shots = path.join(scratch, "shots");
rmSync(scratch, { recursive: true, force: true });
mkdirSync(cfgDir, { recursive: true });
mkdirSync(shots, { recursive: true });
writeFileSync(path.join(cfgDir, "config.json"), JSON.stringify({ vaultPath: V, httpPort: 27199, token: "e2e-token", httpEnabled: true }));

const results = [];
const check = (name, ok, extra = "") => {
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`);
};
const read = (p) => readFileSync(path.join(V, p), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const app = await electron.launch({ args: ["."], env: { ...process.env, EMBER_CONFIG_DIR: cfgDir } });
const win = await app.firstWindow();
const errors = [];
win.on("pageerror", (e) => errors.push("pageerror: " + String(e)));
win.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));
const shot = (n) => win.screenshot({ path: path.join(shots, n + ".png") });

try {
  await win.waitForSelector(".ember-editor", { timeout: 20000 });
  await sleep(1500);
  await shot("01-welcome");

  // 1) Opening a note must not rewrite it.
  const welcomeBefore = read("Welcome.md");
  await sleep(1500);
  check("opening a note leaves the file untouched", read("Welcome.md") === welcomeBefore);

  // 2) Act as an agent over MCP: add an image and a rich note.
  const client = new Client({ name: "e2e", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:27199/mcp/e2e-token")));
  const pngB64 = await win.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 400;
    const g = c.getContext("2d");
    const grad = g.createLinearGradient(0, 0, 640, 400);
    grad.addColorStop(0, "#2a1608");
    grad.addColorStop(1, "#ff8a3d");
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 400);
    g.fillStyle = "#fff";
    g.font = "bold 48px sans-serif";
    g.fillText("Ember test image", 120, 215);
    return c.toDataURL("image/png").split(",")[1];
  });
  const call = async (name, args) => JSON.parse((await client.callTool({ name, arguments: args })).content[0].text);
  const saved = await call("add_attachment", { file_name: "test pic.png", base64: pngB64 });
  check("agent can add an attachment", saved.saved === "attachments/test-pic.png", saved.saved);
  const rich = [
    "---",
    "tags: [demo]",
    "---",
    "## Rich note",
    "",
    "Links to [[Welcome]] and has a #demo tag.",
    "",
    "- [ ] open task",
    "- [x] done task",
    "",
    "```ts",
    "const x: number = 1;",
    "```",
    "",
    "| A | B |",
    "| --- | --- |",
    "| 1 | 2 |",
    "",
    '<!-- ember:{"type":"image","props":{"url":"attachments/test-pic.png","caption":"Gradient","previewWidth":420}} -->',
    "![Gradient](attachments/test-pic.png)",
    "",
    "![[test-pic.png]]",
    "",
    '<!-- ember:{"type":"linkCard","props":{"url":"https://example.com","title":"Example Domain","description":"An example site","siteName":"example.com"}} -->',
    "[Example Domain](https://example.com)",
    "",
    "> A quote",
    "",
    "Last paragraph",
    "",
  ].join("\n");
  await call("create_note", { title: "Rich", content: rich });
  await sleep(800);
  check("note created by agent shows up in sidebar", (await win.locator(".sidebar .item .label", { hasText: "Rich" }).count()) > 0);

  // 3) Open it via the command palette.
  await win.keyboard.press("Control+k");
  await win.waitForSelector(".palette input");
  await win.keyboard.type("Rich");
  await sleep(300);
  await shot("02-palette");
  await win.keyboard.press("Enter");
  await win.waitForSelector(".ember-linkcard", { timeout: 10000 });
  await sleep(1200);
  await shot("03-rich-note");
  check("rich note renders a link card", (await win.locator(".ember-linkcard").count()) === 1);
  check("rich note renders 2 images", (await win.locator(".ember-editor [data-content-type=image] img").count()) === 2);
  check("rich note renders a wiki link", (await win.locator(".wikilink", { hasText: "Welcome" }).count()) === 1);
  check("opening rich note doesn't rewrite it", read("Rich.md") === rich);

  // 4) Edit it and confirm the Markdown round-trips.
  await win.locator(".ember-editor .bn-inline-content", { hasText: "Last paragraph" }).click();
  await win.keyboard.press("End");
  await win.keyboard.type(" edited");
  await sleep(1500);
  const after = read("Rich.md");
  writeFileSync(path.join(scratch, "rich-after.md"), after);
  check("edit saved", after.includes("Last paragraph edited"));
  check("frontmatter kept", after.startsWith("---\ntags: [demo]\n---\n"));
  check("wiki link kept", after.includes("[[Welcome]]"));
  check("tag kept unescaped", after.includes("#demo tag"));
  check("checklist kept", after.includes("[ ] open task") && after.includes("[x] done task"));
  check("code fence kept", after.includes("```ts") && after.includes("const x: number = 1;"));
  check("table kept", /\|\s*A\s*\|\s*B\s*\|/.test(after));
  check("image marker kept with width", after.includes('"previewWidth":420') && after.includes("![Gradient](attachments/test-pic.png)"));
  check("obsidian embed became an image block", (after.match(/attachments\/test-pic\.png/g) ?? []).length >= 3);
  check("link card kept", after.includes('"type":"linkCard"') && after.includes("[Example Domain](https://example.com)"));
  check("quote kept", after.includes("> A quote"));

  // 5) New note: slash menu, [[ link suggestions, checklist.
  await win.keyboard.press("Control+n");
  await win.waitForSelector(".title-input:focus");
  await win.keyboard.type("Scratch");
  await win.keyboard.press("Enter");
  await sleep(700);
  await win.keyboard.type("/");
  await win.waitForSelector(".bn-suggestion-menu", { timeout: 5000 });
  await sleep(400);
  await shot("04-slash-menu");
  const slashText = await win.locator(".bn-suggestion-menu").innerText();
  check("slash menu has Sketch, Link card, PDF", ["Sketch", "Link card", "PDF"].every((t) => slashText.includes(t)));
  await win.keyboard.press("Escape");
  await win.keyboard.press("Backspace");
  await win.keyboard.type("See [[Wel");
  await win.waitForSelector(".bn-suggestion-menu", { timeout: 5000 });
  await sleep(300);
  await shot("05-wikilink-menu");
  await win.keyboard.press("Enter");
  await sleep(200);
  await win.keyboard.type("for details");
  await win.keyboard.press("Enter");
  await win.keyboard.type("[] ship it");
  await sleep(1500);
  const scratchMd = read("Scratch.md");
  writeFileSync(path.join(scratch, "scratch-after.md"), scratchMd);
  check("new note renamed via title", scratchMd.length > 0);
  check("[[ autocomplete inserted a wiki link", scratchMd.includes("[[Welcome]]"), JSON.stringify(scratchMd));
  check("checklist shortcut works (Obsidian - bullet)", scratchMd.includes("- [ ] ship it"), JSON.stringify(scratchMd));

  // 6) Sketch block: draw and save.
  await win.keyboard.press("Enter");
  await win.keyboard.press("Enter");
  await win.keyboard.type("/sketch");
  await sleep(400);
  await win.keyboard.press("Enter");
  await win.waitForSelector(".sketch-canvas", { timeout: 5000 });
  await sleep(700); // let the new block finish scrolling into view
  const box = await win.locator(".sketch-canvas").boundingBox();
  await win.mouse.move(box.x + 60, box.y + 60);
  await win.mouse.down();
  for (let i = 0; i < 20; i++) await win.mouse.move(box.x + 60 + i * 18, box.y + 60 + Math.sin(i / 2) * 40);
  await win.mouse.up();
  await shot("06-sketch-editing");
  await win.locator(".ember-sketch .btn.primary").click();
  await sleep(1500);
  const scratch2 = read("Scratch.md");
  const sketchPath = scratch2.match(/attachments\/sketch-[\w-]+\.svg/)?.[0];
  check("sketch saved as SVG with a marker", !!sketchPath && scratch2.includes('"type":"sketch"'), sketchPath ?? scratch2);
  if (sketchPath) check("sketch SVG holds the drawn stroke", read(sketchPath).includes('id="ember-sketch"') && read(sketchPath).includes("<path"));
  await shot("07-sketch-done");

  // 7) Image editor on the rich note's image.
  await win.locator(".sidebar .item .label", { hasText: "Rich" }).first().click();
  await win.waitForSelector(".ember-editor [data-content-type=image] img", { timeout: 10000 });
  await sleep(800);
  const sizeBefore = statSync(path.join(V, "attachments/test-pic.png")).size;
  await win.locator(".ember-editor [data-content-type=image] img").first().click();
  await sleep(500);
  const editBtn = win.locator(".bn-toolbar button", { hasText: "Edit" });
  check("image toolbar shows an Edit button", (await editBtn.count()) > 0);
  await editBtn.first().click();
  await win.waitForSelector(".ie-canvas", { timeout: 5000 });
  await sleep(600);
  await win.locator('.ie-toolbar button[title="Arrow"]').click();
  const cb = await win.locator(".ie-canvas").boundingBox();
  await win.mouse.move(cb.x + cb.width * 0.2, cb.y + cb.height * 0.8);
  await win.mouse.down();
  await win.mouse.move(cb.x + cb.width * 0.5, cb.y + cb.height * 0.5, { steps: 8 });
  await win.mouse.up();
  await win.locator(".chip-input").fill("gradient");
  await win.locator(".chip-input").press("Enter");
  await shot("08-image-editor");
  await win.locator(".ie-actions .btn.primary").click();
  await win.waitForSelector(".toast:has-text(\"Image saved\")", { timeout: 10000 });
  const sizeAfter = statSync(path.join(V, "attachments/test-pic.png")).size;
  check("image editor overwrote the file", sizeAfter !== sizeBefore, `${sizeBefore} -> ${sizeAfter}`);
  const media = JSON.parse(read(".ember/media.json"));
  check("image tags saved", media["attachments/test-pic.png"]?.tags?.includes("gradient"));
  await sleep(800);
  check("image url cache-buster not persisted", !read("Rich.md").includes("#v"));

  // 8) Board: drag a card from Ideas to Done.
  await win.locator(".sidebar .item .label", { hasText: "Projects" }).first().click();
  await win.waitForSelector(".board-col", { timeout: 10000 });
  await sleep(800);
  await shot("09-board");
  const card = win.locator(".kcard", { hasText: "Connect Claude Code" });
  const doneCol = win.locator(".board-col", { hasText: "Done" }).locator(".col-cards");
  await card.dragTo(doneCol);
  await sleep(1500);
  const cardMd = read("Boards/Projects/Connect Claude Code.md");
  check("dragging a card updates its status", /status: Done/.test(cardMd), cardMd.split("\n").slice(0, 5).join(" | "));
  check("board note lists the card under Done", /## Done[\s\S]*\[\[Connect Claude Code\]\]/.test(read("Boards/Projects.md")));
  await shot("10-board-after-drag");

  // 9) Agent moves a card over MCP; the open board updates live.
  await call("move_card", { note: "Try the block editor", board: "Projects", column: "Done" });
  await sleep(1500);
  check("board updates live after an agent moves a card", (await win.locator(".board-col", { hasText: "Done" }).locator(".kcard", { hasText: "Try the block editor" }).count()) === 1);

  // 9b) Whiteboard mode: same cards, free layout, saved as an Obsidian .canvas file.
  await win.locator(".board-mode button", { hasText: "Whiteboard" }).click();
  await win.waitForSelector(".wb-node", { timeout: 10000 });
  await sleep(900);
  await shot("10b-whiteboard");
  const canvasFile = () => JSON.parse(read("Boards/Projects.canvas"));
  check("whiteboard lays columns out as sections", (await win.locator(".wb-group").count()) === 3);
  check("whiteboard shows every card", (await win.locator(".wb-card").count()) === 3);
  check("whiteboard saved as Obsidian canvas", canvasFile().nodes.filter((n) => n.type === "file").length === 3);
  const wbBox = await win.locator(".wb").boundingBox();
  // Double-click empty space → sticky, type, commit.
  await win.mouse.dblclick(wbBox.x + 120, wbBox.y + wbBox.height - 200);
  await win.waitForSelector(".wb-edit", { timeout: 3000 });
  await win.keyboard.type("Ship v1");
  await win.keyboard.press("Control+Enter");
  await sleep(900);
  const sticky = () => canvasFile().nodes.find((n) => n.text === "Ship v1");
  check("double-click makes a sticky note", sticky()?.color === "3", JSON.stringify(sticky() ?? null));
  const before = sticky();
  const stickyEl = win.locator(".wb-sticky", { hasText: "Ship v1" });
  const sb = await stickyEl.boundingBox();
  await win.mouse.move(sb.x + 40, sb.y + 40);
  await win.mouse.down();
  await win.mouse.move(sb.x + 120, sb.y + 10, { steps: 8 });
  await win.mouse.move(sb.x + 200, sb.y - 20, { steps: 8 });
  await win.mouse.up();
  await sleep(900);
  check("dragging moves the sticky", sticky() && sticky().x > before.x + 100, `${before.x} → ${sticky()?.x}`);
  // Drag from the sticky's right-hand port onto a card to draw an arrow.
  await stickyEl.click();
  const port = win.locator(".wb-sticky.sel .wb-port.right");
  const pb = await port.boundingBox();
  const target = await win.locator(".wb-card", { hasText: "Create the vault" }).boundingBox();
  await win.mouse.move(pb.x + 6, pb.y + 6);
  await win.mouse.down();
  await win.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
  await win.mouse.up();
  await sleep(900);
  check("dragging a port onto a card draws an arrow", canvasFile().edges.length === 1);
  await win.locator(".wb").click({ position: { x: 30, y: 30 } });
  await win.keyboard.press("Control+z");
  await sleep(800);
  check("undo removes the arrow", canvasFile().edges.length === 0);
  await win.keyboard.press("Control+Shift+z");
  await sleep(800);
  check("redo brings it back", canvasFile().edges.length === 1);
  await shot("10c-whiteboard-edited");
  // An agent adds a sticky and an arrow; the open whiteboard updates live.
  await call("add_to_whiteboard", { board: "Projects", kind: "sticky", content: "From Claude", color: "5" });
  await call("connect_on_whiteboard", { board: "Projects", from: "From Claude", to: "Ship v1", label: "idea" });
  await sleep(1500);
  check("agent's sticky appears live", (await win.locator(".wb-sticky", { hasText: "From Claude" }).count()) === 1);
  check("agent's arrow appears live", (await win.locator(".wb-edge-label", { hasText: "idea" }).count()) === 1);
  // Leave and come back: nothing is lost (guards against saving an empty canvas on open).
  await win.locator(".sidebar .item .label", { hasText: "Welcome" }).first().click();
  await sleep(700);
  await win.locator(".sidebar .item .label", { hasText: "Projects" }).first().click();
  await win.waitForSelector(".wb-node", { timeout: 10000 });
  await sleep(1200);
  check("whiteboard survives reopening", canvasFile().nodes.some((n) => n.text === "Ship v1") && canvasFile().edges.length === 2);
  // Delete removes free items; cards stay while they're on the board.
  await win.locator(".wb-sticky", { hasText: "Ship v1" }).click();
  await win.keyboard.press("Delete");
  await win.locator(".wb-card", { hasText: "Create the vault" }).click();
  await win.keyboard.press("Delete");
  await sleep(900);
  check("delete removes a sticky and its arrows", !canvasFile().nodes.some((n) => n.text === "Ship v1") && canvasFile().edges.length === 0);
  check("cards can't be deleted off the whiteboard", (await win.locator(".wb-card").count()) === 3);
  await shot("10d-whiteboard-agent");
  await win.locator(".board-mode button", { hasText: "Kanban" }).click();
  await sleep(500);

  // 10) External edit to an open note (like Obsidian or Claude Code would do).
  await win.locator(".sidebar .item .label", { hasText: "Scratch" }).first().click();
  await sleep(1200);
  writeFileSync(path.join(V, "Scratch.md"), read("Scratch.md") + "\nAdded from outside Ember.\n");
  await sleep(2000);
  check("open note reloads after an outside edit", (await win.locator(".ember-editor", { hasText: "Added from outside Ember." }).count()) === 1);
  await shot("11-external-edit");

  // 11) Settings sheet.
  await win.locator('.sidebar-foot button[title^="Settings"]').click();
  await win.waitForSelector(".settings-win", { timeout: 5000 });
  await sleep(600);
  // Appearance: light mode, accent color, text size; saved to config and applied live.
  const cfgNow = () => JSON.parse(readFileSync(path.join(cfgDir, "config.json"), "utf8"));
  await win.locator(".theme-card", { hasText: "Light" }).click();
  await sleep(600);
  check("light mode applies", await win.evaluate(() => document.documentElement.classList.contains("light")));
  check("light mode is saved", cfgNow().theme === "light");
  await win.locator('.swatch[title="Blue"]').click();
  await sleep(400);
  const accentNow = await win.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
  check("accent color applies", accentNow === "#007aff", accentNow);
  check("accent color is saved", cfgNow().accent === "blue");
  await win.locator(".seg-inline button", { hasText: "Large" }).click();
  await sleep(300);
  check("text size applies", (await win.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--editor-size").trim())) === "17px");
  await shot("12a-appearance-light");
  await win.keyboard.press("Escape");
  await sleep(500);
  await win.locator(".sidebar .item .label", { hasText: "Welcome" }).first().click();
  await sleep(1200);
  await shot("12b-light-note");
  await win.locator(".sidebar .item .label", { hasText: "Projects" }).first().click();
  await sleep(1200);
  await shot("12c-light-board");
  await win.keyboard.press("Control+Shift+L");
  await sleep(600);
  check("Ctrl+Shift+L switches back to dark", !(await win.evaluate(() => document.documentElement.classList.contains("light"))) && cfgNow().theme === "dark");
  await win.keyboard.press("Control+,");
  await win.waitForSelector(".settings-win", { timeout: 5000 });
  await win.locator('.swatch[title="Orange"]').click();
  await win.locator(".seg-inline button", { hasText: "Medium" }).click();
  await win.locator(".settings-tab", { hasText: "Connect AI" }).click();
  await sleep(400);
  await shot("12-settings");
  const sheetText = await win.locator(".settings-win").innerText();
  check("settings shows Claude Code command", sheetText.includes("claude mcp add --scope user ember -- node"));
  await win.locator(".settings-tab", { hasText: "Updates" }).click();
  await sleep(300);
  await win.locator(".btn", { hasText: "Check Now" }).click();
  await sleep(500);
  check("updates tab explains source builds", (await win.locator(".update-status").innerText()).includes("installed app"));
  await shot("13-settings-updates");
  await win.keyboard.press("Escape");
  await sleep(500);
  check("Escape closes settings", (await win.locator(".settings-win").count()) === 0);

  // 12) Daily note, back/forward, word count.
  await win.keyboard.press("Control+Shift+D");
  await sleep(1500);
  const today = await win.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
  check("Ctrl+Shift+D creates today's note", existsSync(path.join(V, "Daily", today + ".md")));
  check("today's note is open", (await win.locator(".title-input").inputValue()) === today);
  await win.keyboard.press("Control+Shift+D");
  await sleep(800);
  check("today's note isn't duplicated", !existsSync(path.join(V, "Daily", today + " 2.md")));
  await win.locator(".sidebar .item .label", { hasText: "Welcome" }).first().click();
  await sleep(1000);
  check("word count shows", /\d+ words/.test(await win.locator(".word-count").innerText()));
  await win.keyboard.press("Alt+ArrowLeft");
  await sleep(1000);
  check("back returns to the previous note", (await win.locator(".title-input").inputValue()) === today);
  await win.keyboard.press("Alt+ArrowRight");
  await sleep(1000);
  check("forward goes again", (await win.locator(".title-input").inputValue()) === "Welcome");
  await shot("14-topbar");

  // 13) Empty state.
  await win.evaluate(() => localStorage.clear());
} catch (e) {
  results.push("FAIL  (exception) " + (e?.stack ?? e));
  await shot("zz-failure").catch(() => {});
} finally {
  writeFileSync(path.join(scratch, "errors.json"), JSON.stringify(errors, null, 2));
  await app.close();
  console.log(results.join("\n"));
  console.log("\nrenderer errors:", errors.length ? errors.slice(0, 10) : "none");
}
