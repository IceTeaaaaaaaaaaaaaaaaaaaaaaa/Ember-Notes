// Streamable-HTTP transport for the Ember MCP server.
// Listens on 127.0.0.1 only. The endpoint is /mcp/<token>: the secret path is the credential,
// which is what lets ChatGPT (no custom headers) connect through a tunnel.
import http from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer, McpOptions } from "./mcp.js";
import { Vault } from "./vault.js";

export interface HttpHandle {
  port: number;
  close: () => Promise<void>;
}

export async function startMcpHttp(getVault: () => Vault, port: number, token: string, opts: McpOptions = {}): Promise<HttpHandle> {
  const endpoint = `/mcp/${token}`;
  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/health") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, name: "ember-notes" }));
      return;
    }
    if (url.pathname !== endpoint) {
      res.writeHead(404).end("Not found");
      return;
    }
    if (req.method !== "POST") {
      // Stateless server: no server-initiated streams or sessions to resume.
      res.writeHead(405, { allow: "POST" }).end();
      return;
    }
    try {
      const body = await readJson(req);
      const server = createMcpServer(getVault(), opts);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" }).end(
          JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: String(e) }, id: null }),
        );
      }
    }
  });
  await new Promise<void>((resolve, reject) => {
    srv.once("error", reject);
    srv.listen(port, "127.0.0.1", () => resolve());
  });
  const actual = (srv.address() as import("node:net").AddressInfo).port;
  return {
    port: actual,
    close: () => new Promise((r) => srv.close(() => r())),
  };
}

function readJson(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > 50_000_000) {
        reject(new Error("Request too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined);
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}
