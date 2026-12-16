// Checks the installed app can serve MCP over stdio with its bundled runtime (no Node install needed).
//   node tests/e2e/stdio-packaged.mjs <Ember.exe> <vault>
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "node:path";
const [exe, vault] = process.argv.slice(2);
const script = path.join(path.dirname(exe), "resources", "app", "out", "main", "mcp-stdio.js");
const client = new Client({ name: "packaged-check", version: "1" });
await client.connect(new StdioClientTransport({ command: exe, args: [script, "--vault", vault], env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stderr: "pipe" }));
const tools = (await client.listTools()).tools.map((t) => t.name);
console.log("tools:", tools.length, tools.filter((t) => t.includes("whiteboard")).join(", "));
const r = await client.callTool({ name: "add_to_whiteboard", arguments: { board: "Projects", kind: "sticky", content: "Hello from the packaged MCP server", color: "4" } });
console.log("sticky added:", !r.isError, JSON.parse(r.content[0].text).id);
const wb = JSON.parse((await client.callTool({ name: "get_whiteboard", arguments: { board: "Projects" } })).content[0].text);
console.log("whiteboard items:", wb.items.map((i) => i.kind).join(","));
const c = await client.callTool({ name: "connect_on_whiteboard", arguments: { board: "Projects", from: "Hello from", to: "Create the vault", label: "next" } });
console.log("arrow:", !c.isError, c.isError ? c.content[0].text : "");
await client.close();
