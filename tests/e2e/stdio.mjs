// Checks the standalone MCP server the way Claude Code / Codex launch it.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const vault = process.argv[2];
const client = new Client({ name: "stdio-check", version: "1" });
await client.connect(new StdioClientTransport({ command: "node", args: ["out/main/mcp-stdio.js", "--vault", vault], stderr: "pipe" }));
const tools = (await client.listTools()).tools.map((t) => t.name);
console.log("tools:", tools.length, tools.join(", "));
const r = await client.callTool({ name: "get_board", arguments: { board: "Projects" } });
const b = JSON.parse(r.content[0].text);
console.log("board columns:", Object.entries(b.cards).map(([c, l]) => `${c}=${l.length}`).join(" "));
const img = await client.callTool({ name: "list_images", arguments: {} });
console.log("images:", img.content[0].text.replace(/\s+/g, " ").slice(0, 200));
await client.close();
