// Standalone MCP server over stdio. Agents launch it themselves, so it works with the app closed:
//   node out/main/mcp-stdio.js [--vault "D:\path\to\vault"]
// Without --vault it uses the vault chosen in the Ember app (~/.ember/config.json).
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcpServer } from "../core/mcp.js";
import { Vault } from "../core/vault.js";
import { loadConfigSync } from "../core/config.js";

const argIdx = process.argv.indexOf("--vault");
const vaultPath = (argIdx > -1 ? process.argv[argIdx + 1] : undefined) ?? process.env.EMBER_VAULT ?? loadConfigSync().vaultPath;

const vault = new Vault(vaultPath);
await vault.init();
const server = createMcpServer(vault);
await server.connect(new StdioServerTransport());
// stdout carries the protocol, so diagnostics go to stderr.
console.error(`[ember-mcp] serving vault ${vault.root}`);
