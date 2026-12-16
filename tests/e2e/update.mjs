// Auto-update check: serves a newer build from a local feed and watches the installed app find,
// download and offer it. Never installs (test feeds disable install-on-quit, and the app is killed).
//   node tests/e2e/update.mjs <Ember.exe> <feedDir | github:owner/repo> <scratchDir>
import { _electron as electron } from "playwright";
import http from "node:http";
import { createReadStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const gh = args[1].startsWith("github:") ? args[1].slice(7).split("/") : null;
const [exe, feed, scratch] = args.map((p, i) => (i === 1 && gh ? p : path.resolve(p)));
rmSync(scratch, { recursive: true, force: true });
mkdirSync(path.join(scratch, "cfg"), { recursive: true });
const server = http.createServer((req, res) => {
  const f = path.join(feed, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!f.startsWith(feed) || !existsSync(f) || statSync(f).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { "content-length": statSync(f).size });
  createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const yml = path.join(scratch, "update.yml");
writeFileSync(yml, gh ? `provider: github\nowner: ${gh[0]}\nrepo: ${gh[1]}\nupdaterCacheDirName: ember-update-test\n` : `provider: generic\nurl: http://127.0.0.1:${port}/\nupdaterCacheDirName: ember-update-test\n`);
writeFileSync(path.join(scratch, "cfg", "config.json"), JSON.stringify({ vaultPath: path.join(scratch, "vault"), httpPort: 27197, token: "u", httpEnabled: false, autoUpdate: false }));

const app = await electron.launch({ executablePath: exe, env: { ...process.env, EMBER_CONFIG_DIR: path.join(scratch, "cfg"), EMBER_UPDATE_CONFIG: yml } });
const win = await app.firstWindow();
await win.waitForSelector(".sidebar", { timeout: 30000 });
await win.keyboard.press("Control+,");
await win.locator(".settings-tab", { hasText: "Updates" }).click();
console.log("installed version:", (await win.locator(".settings-win .card p").first().innerText()).trim());
await win.locator(".btn", { hasText: "Check Now" }).click();
const status = win.locator(".update-status");
const t0 = Date.now();
let last = "";
while (Date.now() - t0 < 180000) {
  const txt = (await status.innerText()).trim();
  if (txt !== last) console.log("status:", txt || "(idle)"), (last = txt);
  if (/ready|Couldn't/.test(txt)) break;
  await win.waitForTimeout(400);
}
await win.keyboard.press("Escape");
await win.waitForTimeout(500);
const banner = await win.locator(".update-banner").innerText().catch(() => "");
console.log("banner:", banner.replace(/\s+/g, " ").trim());
await win.screenshot({ path: path.join(scratch, "update-banner.png") });
app.process().kill(); // hard stop: no quit handlers, nothing installed
server.close();
process.exit(0);
