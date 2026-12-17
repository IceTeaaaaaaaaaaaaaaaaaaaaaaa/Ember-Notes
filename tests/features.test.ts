import { describe, it, expect, beforeAll } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Vault } from "../src/core/vault";
import { diffLines } from "../src/core/history";
import { fillTemplate, BUILTIN_TEMPLATES, BOARD_PRESETS } from "../src/core/templates";
import { parseTaskLine, scanDue, linkGraph, ensureDaily, appendToDaily, listTemplates } from "../src/core/planner";
import { evaluate, computeTable, toLuau, toMarkdownTable, type CalcData } from "../src/renderer/src/editor/formula";

let vault: Vault;
beforeAll(async () => {
  vault = new Vault(mkdtempSync(path.join(tmpdir(), "ember-feat-")));
  await vault.init();
});

describe("balance table formulas", () => {
  it("does arithmetic with precedence, powers and functions", () => {
    expect(evaluate("2 + 3 * 4", {})).toBe(14);
    expect(evaluate("2 ^ 3 ^ 2", {})).toBe(512);
    expect(evaluate("round(10 / 3, 2)", {})).toBe(3.33);
    expect(evaluate("max(1, 7, 3) - min(4, 2)", {})).toBe(5);
    expect(evaluate("if(5 > 3, 10, 20)", {})).toBe(10);
  });
  it("reads columns by name, with or without brackets", () => {
    expect(evaluate("damage * [Fire Rate]", { damage: 12, firerate: 3 })).toBe(36);
  });
  it("rejects anything that isn't math", () => {
    expect(() => evaluate("process.exit()", {})).toThrow();
    expect(() => evaluate("unknown + 1", {})).toThrow();
  });
  const data: CalcData = {
    columns: [{ name: "Pet" }, { name: "Price" }, { name: "Robux" }, { name: "Per Robux", formula: "round(Price / Robux, 2)" }, { name: "Value", formula: "[Per Robux] * 100" }],
    rows: [["Cat", "500", "40", "", ""], ["Dragon", "9000", "399", "", ""]],
  };
  it("computes formula columns, including ones that use other formulas", () => {
    const { values } = computeTable(data);
    expect(values[0][3]).toBe(12.5);
    expect(values[0][4]).toBe(1250);
    expect(values[1][3]).toBe(22.56);
  });
  it("exports a Luau module and a Markdown table", () => {
    const lua = toLuau(data, "Pets");
    expect(lua).toContain('["Cat"] = { Price = 500, Robux = 40, PerRobux = 12.5, Value = 1250 }');
    expect(lua.startsWith("-- Pets")).toBe(true);
    expect(lua.trim().endsWith("}")).toBe(true);
    const md = toMarkdownTable(data);
    expect(md.split("\n")[0]).toContain("Per Robux (= round(Price / Robux, 2))");
    expect(md).toContain("| Dragon | 9000 | 399 | 22.56 | 2256 |");
  });
});

describe("version history", () => {
  it("diffs line by line", () => {
    const d = diffLines("a\nb\nc\nd", "a\nB\nc\nd\ne");
    expect(d.filter((x) => x.kind === "del").map((x) => x.text)).toEqual(["b"]);
    expect(d.filter((x) => x.kind === "add").map((x) => x.text)).toEqual(["B", "e"]);
  });
  it("snapshots before agent edits and follows renames", async () => {
    await vault.writeNote("Story.md", "one\n");
    await vault.writeNote("Story.md", "two\n", { snapshot: "always" });
    await vault.writeNote("Story.md", "three\n", { snapshot: "always" });
    let list = await vault.history.list("Story.md");
    expect(list.length).toBe(2);
    expect(await vault.history.read("Story.md", list[0].id)).toBe("two\n");
    await vault.moveNote("Story.md", "Archive/Story.md");
    list = await vault.history.list("Archive/Story.md");
    expect(list.length).toBe(2);
  });
  it("never snapshots unchanged text", async () => {
    await vault.writeNote("Same.md", "x\n");
    await vault.writeNote("Same.md", "x\n", { snapshot: "always" });
    expect((await vault.history.list("Same.md")).length).toBe(0);
  });
});

describe("templates", () => {
  it("fills date variables", () => {
    const out = fillTemplate("{{date}} {{tomorrow}} {{title}} {{year}} {{nope}}", { title: "T", date: new Date(2026, 0, 31) });
    expect(out).toBe("2026-01-31 2026-02-01 T 2026 {{nope}}");
  });
  it("ships the requested built-ins", () => {
    const names = BUILTIN_TEMPLATES.map((t) => t.name);
    for (const n of ["Homework", "Game design doc", "Recipe", "Meeting", "Project", "Book notes", "Daily note"]) expect(names).toContain(n);
    expect(BOARD_PRESETS.find((b) => b.id === "bugs")?.columns).toEqual(["Bugs", "To do", "Doing", "Testing", "Live"]);
  });
  it("lets a vault template replace a built-in", async () => {
    await vault.writeNote("Templates/Recipe.md", "# My recipe card\n");
    const t = (await listTemplates(vault)).find((x) => x.name === "Recipe");
    expect(t?.body).toContain("My recipe card");
  });
  it("creates the daily note from its template and appends captures", async () => {
    const p = await ensureDaily(vault, new Date(2026, 4, 2));
    expect(p).toBe("Daily/2026-05-02.md");
    const today = await appendToDaily(vault, "buy milk");
    expect((await vault.readNote(today)).content).toMatch(/- \d\d:\d\d buy milk/);
  });
});

describe("due dates and graph", () => {
  it("parses task lines", () => {
    expect(parseTaskLine("- [ ] Ship it 📅 2026-03-04 ⏰ 9:30")).toEqual({ text: "Ship it", date: "2026-03-04", time: "09:30" });
    expect(parseTaskLine("- [x] Done 📅 2026-03-04")).toBeNull();
    expect(parseTaskLine("- [ ] No date")).toBeNull();
  });
  it("finds due tasks and board cards", async () => {
    await vault.writeNote("Todo.md", "- [ ] Pay rent 📅 2026-06-01\n- [x] Old 📅 2026-01-01\n");
    await vault.createBoard("Bugs", ["Bugs", "Live"], "bug");
    const card = await vault.addCard("Bugs", "Crash on join");
    await vault.setFrontmatter(card.path, { due: "2026-06-02" });
    const due = await scanDue(vault);
    expect(due.find((d) => d.text === "Pay rent")?.date).toBe("2026-06-01");
    expect(due.find((d) => d.text === "Crash on join")?.kind).toBe("note");
    expect(due.find((d) => d.text === "Old")).toBeUndefined();
    expect((await vault.readNote(card.path)).content).toContain("## Steps to reproduce");
  });
  it("builds the link graph", async () => {
    await vault.writeNote("A.md", "See [[B]] and [[Todo]].\n");
    await vault.writeNote("B.md", "Back to [[A]].\n");
    const g = await linkGraph(vault);
    const a = g.nodes.find((n) => n.path === "A.md");
    expect(a?.degree).toBeGreaterThanOrEqual(2);
    expect(g.edges.filter((e) => [e.from, e.to].sort().join() === "A.md,B.md").length).toBe(1);
  });
});

describe("trash", () => {
  it("restores a deleted note to its folder and can empty the trash", async () => {
    await vault.createNote("Trash me", "# hello\n\nSome words here.", "Deep/Folder");
    await vault.deleteNote("Deep/Folder/Trash me.md");
    const items = await vault.listTrash();
    const it1 = items.find((t) => t.title === "Trash me")!;
    expect(it1.from).toBe("Deep/Folder/Trash me.md");
    expect(it1.preview).toContain("Some words here");
    const back = await vault.restoreFromTrash(it1.name);
    expect(back.path).toBe("Deep/Folder/Trash me.md");
    expect(await vault.exists("Deep/Folder/Trash me.md")).toBe(true);
    expect((await vault.listTrash()).some((t) => t.title === "Trash me")).toBe(false);

    await vault.createNote("Gone", "bye", "");
    await vault.deleteNote("Gone.md");
    expect(await vault.purgeTrash()).toBeGreaterThan(0);
    expect(await vault.listTrash()).toEqual([]);
  });
  it("never overwrites a note when restoring", async () => {
    await vault.createNote("Twin", "first", "");
    await vault.deleteNote("Twin.md");
    await vault.createNote("Twin", "second", "");
    const t = (await vault.listTrash()).find((x) => x.title === "Twin")!;
    const back = await vault.restoreFromTrash(t.name);
    expect(back.path).toBe("Twin 2.md");
    expect((await vault.readNote("Twin.md")).body.trim()).toBe("second");
  });
});

describe("tag index", () => {
  it("groups notes by front-matter and inline tags", async () => {
    await vault.createNote("Tagged A", "---\ntags: [recipe, quick]\n---\nPasta", "");
    await vault.createNote("Tagged B", "Soup #recipe and #winter", "");
    const idx = await vault.tagIndex();
    const recipe = idx.find((t) => t.tag === "recipe")!;
    expect(recipe.notes.map((n) => n.title).sort()).toEqual(["Tagged A", "Tagged B"]);
    expect(idx.find((t) => t.tag === "winter")!.notes).toHaveLength(1);
    expect((await vault.listTags()).find((t) => t.tag === "recipe")!.count).toBe(2);
  });
});
