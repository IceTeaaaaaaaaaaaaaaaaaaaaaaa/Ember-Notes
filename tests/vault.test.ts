import { describe, it, expect, beforeEach } from "vitest";
import { mkdtempSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Vault } from "../src/core/vault";

let vault: Vault;
beforeEach(async () => {
  vault = new Vault(mkdtempSync(path.join(tmpdir(), "ember-test-")));
  await vault.init();
});

describe("notes", () => {
  it("creates unique notes and reads them back", async () => {
    const a = await vault.createNote("Idea", "# Idea\nhello");
    const b = await vault.createNote("Idea", "second");
    expect(a.path).toBe("Idea.md");
    expect(b.path).toBe("Idea 2.md");
    const note = await vault.readNote("Idea");
    expect(note.body).toContain("hello");
  });

  it("creates notes inside folders", async () => {
    const n = await vault.createNote("Projects/Ember/Plan", "x");
    expect(n.path).toBe("Projects/Ember/Plan.md");
    expect((await vault.listFolders()).sort()).toEqual(["Projects", "Projects/Ember", "attachments"].sort());
  });

  it("refuses paths that escape the vault", async () => {
    await expect(vault.writeNote("../evil", "x")).rejects.toThrow(/escapes/);
  });

  it("edits with exact find/replace and rejects ambiguous edits", async () => {
    await vault.writeNote("A.md", "one two one");
    await expect(vault.editNote("A", "one", "1")).rejects.toThrow(/2 times/);
    await vault.editNote("A", "two", "2");
    expect((await vault.readNote("A")).content).toBe("one 2 one");
    await vault.editNote("A", "one", "1", true);
    expect((await vault.readNote("A")).content).toBe("1 2 1");
  });

  it("appends and sets frontmatter without touching the body", async () => {
    await vault.writeNote("A.md", "body");
    await vault.appendToNote("A", "more");
    await vault.setFrontmatter("A", { status: "Doing" });
    const n = await vault.readNote("A");
    expect(n.frontmatter.status).toBe("Doing");
    expect(n.body.trim()).toBe("body\nmore");
  });

  it("moves to .trash on delete", async () => {
    await vault.writeNote("Gone.md", "x");
    await vault.deleteNote("Gone");
    expect(await vault.exists("Gone.md")).toBe(false);
    expect(existsSync(path.join(vault.root, ".trash", "Gone.md"))).toBe(true);
  });

  it("renames and rewrites wiki links", async () => {
    await vault.writeNote("Old.md", "x");
    await vault.writeNote("Ref.md", "see [[Old]] and [[Old|alias]]");
    await vault.moveNote("Old.md", "Folder/New.md");
    expect((await vault.readNote("Ref")).content).toBe("see [[New]] and [[New|alias]]");
    expect((await vault.backlinks("Folder/New.md")).map((b) => b.path)).toEqual(["Ref.md"]);
  });

  it("searches by title and body", async () => {
    await vault.writeNote("Rust tips.md", "borrow checker");
    await vault.writeNote("Other.md", "mentions rust once");
    const hits = await vault.search("rust");
    expect(hits[0].title).toBe("Rust tips");
    expect(hits).toHaveLength(2);
  });

  it("collects tags from frontmatter and body", async () => {
    await vault.writeNote("T.md", "---\ntags: [dev]\n---\nsome #idea here");
    const tags = (await vault.listTags()).map((t) => t.tag).sort();
    expect(tags).toEqual(["dev", "idea"]);
  });
});

describe("attachments", () => {
  it("saves link-safe unique names and tags media", async () => {
    const p1 = await vault.saveAttachment("My Screen shot.PNG", new Uint8Array([1, 2]));
    const p2 = await vault.saveAttachment("My Screen shot.PNG", new Uint8Array([3]));
    expect(p1).toBe("attachments/My-Screen-shot.png");
    expect(p2).toBe("attachments/My-Screen-shot-2.png");
    await vault.tagMedia(p1, ["Diagram", "#UI"], "a login screen");
    await vault.tagMedia(p1, ["dark"], undefined, "add");
    const found = await vault.findMedia("ui");
    expect(found.map((f) => f.path)).toEqual([p1]);
    expect(found[0].tags).toEqual(["diagram", "ui", "dark"]);
    expect(found[0].description).toBe("a login screen");
  });
});

describe("boards", () => {
  it("creates boards, adds and moves cards, and writes an Obsidian-readable body", async () => {
    await vault.createBoard("Launch", ["Todo", "Doing", "Done"]);
    const card = await vault.addCard("Launch", "Write docs", undefined, "the docs");
    await vault.addCard("Launch", "Ship", "Todo");
    let board = await vault.getBoard("launch");
    expect(board.cards.Todo.map((c) => c.title)).toEqual(["Write docs", "Ship"]);

    board = await vault.moveCard(card.path, "Launch", "Doing", 0);
    expect(board.cards.Doing.map((c) => c.title)).toEqual(["Write docs"]);
    expect(board.cards.Todo.map((c) => c.title)).toEqual(["Ship"]);

    const md = readFileSync(path.join(vault.root, "Boards", "Launch.md"), "utf8");
    expect(md).toContain("## Doing");
    expect(md).toContain("- [[Write docs]]");
  });

  it("moves cards out of a deleted column", async () => {
    await vault.createBoard("B", ["A", "Z"]);
    await vault.addCard("B", "card", "Z");
    const board = await vault.setBoardColumns("B", ["A"]);
    expect(board.cards.A.map((c) => c.title)).toEqual(["card"]);
  });
});

describe("state", () => {
  it("pins and tracks recent notes", async () => {
    await vault.writeNote("A.md", "");
    await vault.setPinned("A", true);
    await vault.touchRecent("A");
    const s = await vault.getState();
    expect(s.pinned).toEqual(["A.md"]);
    expect(s.recent).toEqual(["A.md"]);
  });
});

describe("whiteboards", () => {
  const canvasOf = (v: Vault) => JSON.parse(readFileSync(path.join(v.root, "Boards", "Plan.canvas"), "utf8"));

  it("lays a board's columns out as sections with its cards inside", async () => {
    await vault.createBoard("Plan", ["Todo", "Done"]);
    await vault.addCard("Plan", "First", "Todo");
    await vault.addCard("Plan", "Second", "Done");
    const wb = await vault.getWhiteboard("Plan");
    const groups = wb.canvas.nodes.filter((n) => n.type === "group").map((n) => n.label);
    expect(groups.sort()).toEqual(["Done", "Todo"]);
    const first = wb.canvas.nodes.find((n) => n.file === "Boards/Plan/First.md")!;
    const todo = wb.canvas.nodes.find((n) => n.label === "Todo")!;
    expect(first.x).toBeGreaterThanOrEqual(todo.x);
    expect(first.x + first.width).toBeLessThanOrEqual(todo.x + todo.width);
    expect(wb.cards["Boards/Plan/First.md"].status).toBe("Todo");
    expect(canvasOf(vault).nodes).toHaveLength(4); // written as an Obsidian .canvas file
  });

  it("keeps free items, adds new cards and drops removed ones", async () => {
    await vault.createBoard("Plan", ["Todo"]);
    const a = await vault.addCard("Plan", "A");
    await vault.getWhiteboard("Plan");
    const sticky = await vault.addWhiteboardItem("Plan", { kind: "sticky", content: "remember" });
    await vault.addCard("Plan", "B");
    await vault.removeCard(a.path);
    const wb = await vault.getWhiteboard("Plan");
    const files = wb.canvas.nodes.filter((n) => n.type === "file").map((n) => n.file);
    expect(files).toEqual(["Boards/Plan/B.md"]);
    expect(wb.canvas.nodes.find((n) => n.id === sticky.id)?.color).toBe("3");
  });

  it("connects items by title or text and follows renamed notes", async () => {
    await vault.createBoard("Plan", ["Todo"]);
    await vault.addCard("Plan", "Write docs");
    await vault.addWhiteboardItem("Plan", { kind: "text", content: "Launch day" });
    const edge = await vault.connectWhiteboardItems("Plan", "Write docs", "Launch", "then");
    expect(edge.label).toBe("then");
    await vault.moveNote("Boards/Plan/Write docs.md", "Boards/Plan/Write the docs.md");
    const raw = canvasOf(vault);
    expect(raw.nodes.some((n: { file?: string }) => n.file === "Boards/Plan/Write the docs.md")).toBe(true);
    const wb = await vault.getWhiteboard("Plan");
    expect(wb.canvas.edges).toHaveLength(1); // the arrow survives the rename
  });

  it("rejects malformed canvases", async () => {
    await vault.createBoard("Plan");
    await expect(vault.saveWhiteboard("Plan", { nodes: "x" } as never)).rejects.toThrow(/nodes and edges/);
  });
});

describe("board cards", () => {
  it("expose a cover image and checklist progress", async () => {
    await vault.createBoard("Plan", ["Todo"]);
    await vault.addCard("Plan", "Shoot", "Todo", "![[hero.png]]\n\n- [x] lights\n- [ ] camera\n- [ ] action");
    const card = (await vault.getBoard("Plan")).cards.Todo[0];
    expect(card.cover).toBe("attachments/hero.png");
    expect(card.tasks).toEqual({ done: 1, total: 3 });
  });
});
