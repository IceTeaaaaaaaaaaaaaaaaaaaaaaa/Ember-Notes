import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Vault } from "../src/core/vault";
import { startMcpHttp, HttpHandle } from "../src/core/mcpHttp";

// 1x1 orange PNG
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==",
  "base64",
);

let vault: Vault;
let http: HttpHandle;
let client: Client;
const changes: string[] = [];

type ToolResult = { content: { type: string; text?: string; data?: string }[]; isError?: boolean };
const call = async (name: string, args: Record<string, unknown> = {}) => (await client.callTool({ name, arguments: args })) as ToolResult;
const callJson = async (name: string, args: Record<string, unknown> = {}) => JSON.parse((await call(name, args)).content[0].text!);

beforeAll(async () => {
  vault = new Vault(mkdtempSync(path.join(tmpdir(), "ember-mcp-")));
  await vault.init();
  http = await startMcpHttp(() => vault, 0, "secret-token", { onChange: (c) => changes.push(c.kind) });
  client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${http.port}/mcp/secret-token`)));
});

afterAll(async () => {
  await client.close();
  await http.close();
});

describe("MCP over HTTP", () => {
  it("exposes the expected tools", async () => {
    const names = (await client.listTools()).tools.map((t) => t.name);
    for (const n of ["list_notes", "read_note", "create_note", "edit_note", "view_image", "tag_image", "move_card", "search", "fetch"]) {
      expect(names).toContain(n);
    }
  });

  it("creates, edits and reads notes", async () => {
    const created = await callJson("create_note", { title: "Plans/Launch", content: "Ship it on Friday", tags: ["work"] });
    expect(created.created).toBe("Plans/Launch.md");
    await call("edit_note", { path: "Launch", find: "Friday", replace: "Monday" });
    const read = await call("read_note", { path: "Launch" });
    expect(read.content[0].text).toContain("Ship it on Monday");
    expect(read.content[0].text).toContain("tags:");
    expect(changes).toContain("notes");
  });

  it("reports errors as tool errors", async () => {
    const r = await call("read_note", { path: "Nope" });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/not found/i);
  });

  it("adds, views and tags images", async () => {
    const saved = await callJson("add_attachment", { file_name: "dot.png", base64: PNG.toString("base64"), embed_in_note: "Launch" });
    expect(saved.saved).toBe("attachments/dot.png");
    const untagged = await callJson("list_images", { untagged_only: true });
    expect(untagged.map((i: { path: string }) => i.path)).toEqual(["attachments/dot.png"]);
    const view = await call("view_image", { path: "attachments/dot.png" });
    expect(view.content[0].type).toBe("image");
    expect(view.content[0].data).toBe(PNG.toString("base64"));
    await call("tag_image", { path: "attachments/dot.png", tags: ["orange", "pixel"], description: "a single orange pixel" });
    const found = await callJson("find_images", { query: "pixel" });
    expect(found[0].description).toBe("a single orange pixel");
    expect(await callJson("attachment_usage", { path: "attachments/dot.png" })).toEqual(["Plans/Launch.md"]);
  });

  it("drives boards", async () => {
    await callJson("create_board", { name: "Work", columns: ["Todo", "Done"] });
    await callJson("add_card", { board: "Work", title: "Fix bug" });
    const board = await callJson("move_card", { note: "Launch", board: "Work", column: "Done" });
    expect(board.cards.Todo.map((c: { title: string }) => c.title)).toEqual(["Fix bug"]);
    expect(board.cards.Done.map((c: { title: string }) => c.title)).toEqual(["Launch"]);
  });

  it("supports ChatGPT's search and fetch", async () => {
    const s = await callJson("search", { query: "monday" });
    expect(s.results[0].id).toBe("Plans/Launch.md");
    const f = await callJson("fetch", { id: s.results[0].id });
    expect(f.text).toContain("Ship it on Monday");
  });

  it("rejects the wrong secret path", async () => {
    const r = await fetch(`http://127.0.0.1:${http.port}/mcp/wrong`, { method: "POST", body: "{}" });
    expect(r.status).toBe(404);
  });
});
