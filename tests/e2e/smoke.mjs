// End-to-end smoke test: launches the built app on a throwaway vault and drives it.
//   node tests/e2e/smoke.mjs <scratchDir>
import { _electron as electron } from "playwright";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";

const scratch = path.resolve(process.argv[2] ?? "e2e-tmp");
const cfgDir = path.join(scratch, "cfg");
const vaultDir = path.join(scratch, "vault");
const shots = path.join(scratch, "shots");
rmSync(scratch, { recursive: true, force: true });
mkdirSync(cfgDir, { recursive: true });
mkdirSync(shots, { recursive: true });
writeFileSync(path.join(cfgDir, "config.json"), JSON.stringify({ vaultPath: vaultDir, httpPort: 27199, token: "e2e-token", httpEnabled: true }));

const app = await electron.launch({ args: ["."], env: { ...process.env, EMBER_CONFIG_DIR: cfgDir } });
const win = await app.firstWindow();
const errors = [];
win.on("pageerror", (e) => errors.push(String(e)));
win.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await win.setViewportSize?.({ width: 1360, height: 880 });
await win.waitForSelector(".sidebar", { timeout: 20000 });
await win.waitForTimeout(1500);
await win.screenshot({ path: path.join(shots, "01-welcome.png") });
console.log("title:", await win.title());
console.log("sidebar items:", await win.locator(".sidebar .item .label").allInnerTexts());
writeFileSync(path.join(scratch, "errors.json"), JSON.stringify(errors, null, 2));
await app.close();
console.log("errors:", errors.length ? errors : "none");
