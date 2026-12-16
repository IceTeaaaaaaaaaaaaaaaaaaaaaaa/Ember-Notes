import { _electron as electron } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, cpSync, rmSync } from "node:fs";
import path from "node:path";
const [root, out] = process.argv.slice(2);
const cfg = path.join(out, "cfg"); rmSync(out, { recursive: true, force: true }); mkdirSync(cfg, { recursive: true });
writeFileSync(path.join(cfg, "config.json"), JSON.stringify({ vaultPath: path.join(out, "vault"), httpPort: 27199, token: "w", httpEnabled: false, autoUpdate: false, theme: process.env.THEME || "dark", accent: process.env.ACCENT || "orange" }));
const app = await electron.launch({ ...(root.endsWith(".exe") ? { executablePath: root } : { args: [path.join(root, "out/main/index.js")], cwd: root }), env: { ...process.env, EMBER_CONFIG_DIR: cfg } });
const win = await app.firstWindow();
await win.waitForSelector(".sidebar", { timeout: 30000 });
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setBounds({ x: 40, y: 40, width: 1280, height: 800 }); w.setAlwaysOnTop(true, "screen-saver"); w.focus(); w.moveTop(); });
await win.locator(".sidebar .item", { hasText: "Welcome" }).first().click();
await win.waitForTimeout(2500);
const cap = (name) => execFileSync("powershell", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Drawing; Add-Type -AssemblyName System.Windows.Forms; Add-Type 'using System.Runtime.InteropServices; public class D { [DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware(); }'; [D]::SetProcessDPIAware() | Out-Null; $s=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $b=New-Object System.Drawing.Bitmap $s.Width,$s.Height; $g=[System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen(0,0,0,0,$b.Size); $b.Save('${path.join(out, name).replace(/\\/g, "/")}')`]);
const variants = (process.env.VARIANTS || "").split(";").filter(Boolean);
cap("desktop.png");
for (const v of variants) {
  const [name, css] = v.split("=");
  await win.evaluate(([n, c]) => { let st = document.getElementById("dbgcss"); if (!st) { st = document.createElement("style"); st.id = "dbgcss"; document.head.append(st); } st.textContent = c; }, [name, css]);
  await win.waitForTimeout(1200);
  cap(name + ".png");
}
await app.close();
