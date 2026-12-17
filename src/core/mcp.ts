// The Ember MCP server: exposes the vault to AI agents (Claude Code, Codex, ChatGPT...).
// The same server runs over stdio (standalone, app closed) and over HTTP inside the app.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import path from "node:path";
import { Vault, attachmentKind, mimeFor, BOARDS_DIR } from "./vault.js";

export const SERVER_VERSION = "0.1.0";

const INSTRUCTIONS = `Ember is the user's note vault (an Obsidian vault of Markdown files).
- Note paths are vault-relative and end in .md, e.g. "Projects/Ember.md". Most tools also accept a bare title like "Ember".
- Notes are Obsidian Markdown: [[wiki links]], #tags, YAML frontmatter ("properties"). Keep that style when writing.
- Lines like <!-- ember:{...} --> are Ember block markers (images, sketches, link cards, PDFs). Keep them together with the line that follows them; don't edit them unless asked.
- Attachments live in attachments/. Image tags and descriptions are stored by Ember; use list_images / view_image / tag_image to organize them.
- Kanban boards live in ${BOARDS_DIR}/. A card is a note with frontmatter board/status/order; use the board tools rather than editing those fields by hand.
- Each board also has a free-form whiteboard (an Obsidian .canvas file next to the board note). Use get_whiteboard / add_to_whiteboard / connect_on_whiteboard to read it, add stickies, notes, images and links, and draw arrows.
- Prefer edit_note (exact find/replace) or append_to_note over rewriting a whole note with write_note.
- delete_note moves the note to the vault's .trash folder; it is recoverable.`;

type Change = { kind: "notes" | "media" | "boards" | "state"; paths: string[] };

export interface McpOptions {
  onChange?: (c: Change) => void;
}

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const json = (v: unknown) => text(JSON.stringify(v, null, 2));
const fail = (e: unknown) => ({
  content: [{ type: "text" as const, text: `Error: ${e instanceof Error ? e.message : String(e)}` }],
  isError: true,
});

function wrap<A>(fn: (a: A) => Promise<ReturnType<typeof text> | ReturnType<typeof fail> | { content: unknown[] }>) {
  return async (a: A) => {
    try {
      return (await fn(a)) as never;
    } catch (e) {
      return fail(e) as never;
    }
  };
}

const MAX_IMAGE_BYTES = 4_500_000;

export function createMcpServer(vault: Vault, opts: McpOptions = {}): McpServer {
  const server = new McpServer({ name: "ember-notes", version: SERVER_VERSION }, { instructions: INSTRUCTIONS });
  const changed = (kind: Change["kind"], ...paths: string[]) => opts.onChange?.({ kind, paths });
  const readOnly = { readOnlyHint: true, openWorldHint: false } as const;

  // ---------------- notes: reading ----------------

  server.registerTool(
    "list_notes",
    {
      title: "List notes",
      description: "List notes in the vault (newest first). Optionally only inside a folder.",
      inputSchema: { folder: z.string().optional().describe("Vault folder, e.g. 'Projects'"), limit: z.number().int().positive().max(2000).optional() },
      annotations: readOnly,
    },
    wrap(async ({ folder, limit }) => {
      const notes = await vault.listNotes(folder);
      return json(notes.slice(0, limit ?? 200).map((n) => ({ path: n.path, title: n.title, modified: new Date(n.mtime).toISOString() })));
    }),
  );

  server.registerTool(
    "list_folders",
    { title: "List folders", description: "List every folder in the vault.", annotations: readOnly },
    wrap(async () => json(await vault.listFolders())),
  );

  server.registerTool(
    "read_note",
    {
      title: "Read note",
      description: "Read a note's full Markdown (frontmatter included). Accepts a path or a bare title.",
      inputSchema: { path: z.string().describe("e.g. 'Projects/Ember.md' or 'Ember'") },
      annotations: readOnly,
    },
    wrap(async ({ path: p }) => {
      const n = await vault.readNote(p);
      return text(`path: ${n.path}\nmodified: ${new Date(n.mtime).toISOString()}\n\n${n.content}`);
    }),
  );

  server.registerTool(
    "search_notes",
    {
      title: "Search notes",
      description: "Full-text search across note titles and contents. All words must match.",
      inputSchema: { query: z.string(), limit: z.number().int().positive().max(100).optional() },
      annotations: readOnly,
    },
    wrap(async ({ query, limit }) => json(await vault.search(query, limit ?? 20))),
  );

  server.registerTool(
    "get_backlinks",
    {
      title: "Get backlinks",
      description: "Notes that link to the given note with [[wiki links]].",
      inputSchema: { path: z.string() },
      annotations: readOnly,
    },
    wrap(async ({ path: p }) => json(await vault.backlinks(p))),
  );

  server.registerTool(
    "list_tags",
    { title: "List tags", description: "All #tags used in the vault with how many notes use each.", annotations: readOnly },
    wrap(async () => json(await vault.listTags())),
  );

  server.registerTool(
    "get_pinned_and_recent",
    { title: "Pinned and recent", description: "The user's pinned notes and recently opened notes in Ember.", annotations: readOnly },
    wrap(async () => json(await vault.getState())),
  );

  // ---------------- notes: writing ----------------

  server.registerTool(
    "create_note",
    {
      title: "Create note",
      description: "Create a new note. If the name is taken, a number is appended. Returns the new path.",
      inputSchema: {
        title: z.string().describe("Note title; may include folders, e.g. 'Projects/Launch plan'"),
        content: z.string().default("").describe("Markdown body"),
        folder: z.string().optional().describe("Folder to create it in"),
        tags: z.array(z.string()).optional().describe("Added as frontmatter tags"),
      },
    },
    wrap(async ({ title, content, folder, tags }) => {
      const meta = await vault.createNote(title, content ?? "", folder ?? "");
      if (tags?.length) await vault.setFrontmatter(meta.path, { tags });
      changed("notes", meta.path);
      return json({ created: meta.path });
    }),
  );

  server.registerTool(
    "write_note",
    {
      title: "Write note",
      description: "Replace a note's entire content (creates it if missing). Prefer edit_note for small changes.",
      inputSchema: { path: z.string(), content: z.string() },
      annotations: { destructiveHint: true },
    },
    wrap(async ({ path: p, content }) => {
      const meta = await vault.writeNote(p, content, { snapshot: "always" });
      changed("notes", meta.path);
      return json({ written: meta.path });
    }),
  );

  server.registerTool(
    "append_to_note",
    {
      title: "Append to note",
      description: "Append Markdown to the end of a note.",
      inputSchema: { path: z.string(), content: z.string() },
    },
    wrap(async ({ path: p, content }) => {
      const meta = await vault.appendToNote(p, content, { snapshot: "always" });
      changed("notes", meta.path);
      return json({ appended: meta.path });
    }),
  );

  server.registerTool(
    "edit_note",
    {
      title: "Edit note",
      description: "Exact find-and-replace inside a note. `find` must occur exactly once unless all=true.",
      inputSchema: { path: z.string(), find: z.string().min(1), replace: z.string(), all: z.boolean().optional() },
    },
    wrap(async ({ path: p, find, replace, all }) => {
      const meta = await vault.editNote(p, find, replace, all ?? false, { snapshot: "always" });
      changed("notes", meta.path);
      return json({ edited: meta.path });
    }),
  );

  server.registerTool(
    "set_properties",
    {
      title: "Set note properties",
      description: "Set or remove frontmatter properties on a note. Pass null to remove a property.",
      inputSchema: { path: z.string(), properties: z.record(z.string(), z.any()) },
    },
    wrap(async ({ path: p, properties }) => {
      const meta = await vault.setFrontmatter(p, properties);
      changed("notes", meta.path);
      return json({ updated: meta.path });
    }),
  );

  server.registerTool(
    "move_note",
    {
      title: "Move or rename note",
      description: "Move/rename a note. [[Links]] to it are updated across the vault.",
      inputSchema: { from: z.string(), to: z.string().describe("New vault path, e.g. 'Archive/Old idea.md'") },
    },
    wrap(async ({ from, to }) => {
      const meta = await vault.moveNote(from, to);
      changed("notes", from, meta.path);
      return json({ moved: meta.path });
    }),
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete note",
      description: "Move a note to the vault's .trash folder (recoverable).",
      inputSchema: { path: z.string() },
      annotations: { destructiveHint: true },
    },
    wrap(async ({ path: p }) => {
      await vault.deleteNote(p);
      changed("notes", p);
      return json({ trashed: p });
    }),
  );

  server.registerTool(
    "pin_note",
    {
      title: "Pin note",
      description: "Pin or unpin a note in Ember's sidebar.",
      inputSchema: { path: z.string(), pinned: z.boolean().default(true) },
    },
    wrap(async ({ path: p, pinned }) => {
      const s = await vault.setPinned(p, pinned ?? true);
      changed("state");
      return json(s);
    }),
  );

  // ---------------- images & attachments ----------------

  server.registerTool(
    "list_images",
    {
      title: "List images",
      description: "List images in the vault with their tags and descriptions. Set untagged_only to find images that still need tagging.",
      inputSchema: { untagged_only: z.boolean().optional(), limit: z.number().int().positive().max(1000).optional() },
      annotations: readOnly,
    },
    wrap(async ({ untagged_only, limit }) => {
      let imgs = await vault.listAttachments("image");
      if (untagged_only) imgs = imgs.filter((i) => i.tags.length === 0 && !i.description);
      return json(imgs.slice(0, limit ?? 200).map((i) => ({ path: i.path, tags: i.tags, description: i.description, bytes: i.size })));
    }),
  );

  server.registerTool(
    "list_attachments",
    {
      title: "List attachments",
      description: "List attachment files (images, PDFs, audio, video, other files).",
      inputSchema: { kind: z.enum(["image", "video", "audio", "pdf", "file"]).optional() },
      annotations: readOnly,
    },
    wrap(async ({ kind }) => json((await vault.listAttachments(kind)).map((a) => ({ path: a.path, kind: a.kind, bytes: a.size, tags: a.tags })))),
  );

  server.registerTool(
    "view_image",
    {
      title: "View image",
      description: "Return an image from the vault so you can look at it (e.g. before tagging it).",
      inputSchema: { path: z.string() },
      annotations: readOnly,
    },
    wrap(async ({ path: p }) => {
      if (attachmentKind(p) !== "image") throw new Error("Not an image file.");
      const bytes = await vault.readFileBytes(p);
      const mime = mimeFor(p);
      if (mime === "image/svg+xml") return text(`SVG source of ${p}:\n${bytes.toString("utf8").slice(0, 20000)}`);
      if (bytes.length > MAX_IMAGE_BYTES) throw new Error(`Image is ${(bytes.length / 1e6).toFixed(1)} MB; too large to send.`);
      const info = (await vault.getMediaIndex())[p];
      return {
        content: [
          { type: "image" as const, data: bytes.toString("base64"), mimeType: mime },
          { type: "text" as const, text: `${p}${info ? ` — tags: ${info.tags.join(", ") || "none"}; description: ${info.description || "none"}` : " — not tagged yet"}` },
        ],
      };
    }),
  );

  server.registerTool(
    "tag_image",
    {
      title: "Tag image",
      description: "Set tags and/or a description on an image (or any attachment). Tags are lowercase keywords.",
      inputSchema: {
        path: z.string(),
        tags: z.array(z.string()).optional(),
        description: z.string().optional().describe("One-sentence description of what the image shows"),
        mode: z.enum(["replace", "add"]).optional().describe("replace (default) or add to existing tags"),
      },
    },
    wrap(async ({ path: p, tags, description, mode }) => {
      const info = await vault.tagMedia(p, tags, description, mode ?? "replace");
      changed("media", p);
      return json({ path: p, ...info });
    }),
  );

  server.registerTool(
    "find_images",
    {
      title: "Find images",
      description: "Find attachments whose tags, description or file name match a query.",
      inputSchema: { query: z.string() },
      annotations: readOnly,
    },
    wrap(async ({ query }) => json((await vault.findMedia(query)).map((a) => ({ path: a.path, kind: a.kind, tags: a.tags, description: a.description })))),
  );

  server.registerTool(
    "add_attachment",
    {
      title: "Add attachment",
      description:
        "Add a file to the vault's attachments folder, from a local file path or base64 data. Optionally embed it at the end of a note. Returns the vault path.",
      inputSchema: {
        file_name: z.string().describe("Name with extension, e.g. 'diagram.png'"),
        source_path: z.string().optional().describe("Absolute path of a local file to copy"),
        base64: z.string().optional().describe("File contents as base64 (when no source_path)"),
        embed_in_note: z.string().optional().describe("Note to append an embed to"),
      },
    },
    wrap(async ({ file_name, source_path, base64, embed_in_note }) => {
      let data: Uint8Array;
      if (source_path) {
        const { readFile } = await import("node:fs/promises");
        data = await readFile(path.resolve(source_path));
      } else if (base64) data = Buffer.from(base64, "base64");
      else throw new Error("Provide source_path or base64.");
      const rel = await vault.saveAttachment(file_name, data);
      if (embed_in_note) {
        await vault.appendToNote(embed_in_note, `\n![${path.basename(rel)}](${rel})\n`);
        changed("notes", embed_in_note);
      }
      changed("media", rel);
      return json({ saved: rel, embed: `![${path.basename(rel)}](${rel})` });
    }),
  );

  server.registerTool(
    "attachment_usage",
    {
      title: "Attachment usage",
      description: "Which notes embed or link to an attachment (empty means unused).",
      inputSchema: { path: z.string() },
      annotations: readOnly,
    },
    wrap(async ({ path: p }) => json(await vault.attachmentUsage(p))),
  );

  // ---------------- boards ----------------

  server.registerTool(
    "list_boards",
    { title: "List boards", description: "List Kanban boards and their columns.", annotations: readOnly },
    wrap(async () => json(await vault.listBoards())),
  );

  server.registerTool(
    "get_board",
    {
      title: "Get board",
      description: "A board's columns and the cards (notes) in each, in order.",
      inputSchema: { board: z.string() },
      annotations: readOnly,
    },
    wrap(async ({ board }) => json(await vault.getBoard(board))),
  );

  server.registerTool(
    "create_board",
    {
      title: "Create board",
      description: "Create a Kanban board.",
      inputSchema: { name: z.string(), columns: z.array(z.string()).min(1).optional() },
    },
    wrap(async ({ name, columns }) => {
      const b = await vault.createBoard(name, columns);
      changed("boards", b.path);
      return json(b);
    }),
  );

  server.registerTool(
    "add_card",
    {
      title: "Add card",
      description: "Create a new note as a card on a board.",
      inputSchema: { board: z.string(), title: z.string(), column: z.string().optional(), content: z.string().optional() },
    },
    wrap(async ({ board, title, column, content }) => {
      const meta = await vault.addCard(board, title, column, content ?? "");
      changed("boards", meta.path);
      return json({ created: meta.path });
    }),
  );

  server.registerTool(
    "move_card",
    {
      title: "Move card",
      description: "Move a note to a column of a board (also puts an existing note onto a board). index 0 = top.",
      inputSchema: { note: z.string(), board: z.string(), column: z.string(), index: z.number().int().min(0).optional() },
    },
    wrap(async ({ note, board, column, index }) => {
      const b = await vault.moveCard(note, board, column, index);
      changed("boards", note);
      return json(b);
    }),
  );

  server.registerTool(
    "set_board_columns",
    {
      title: "Set board columns",
      description: "Rename, reorder, add or remove a board's columns. Cards in removed columns move to the first column.",
      inputSchema: { board: z.string(), columns: z.array(z.string()).min(1) },
    },
    wrap(async ({ board, columns }) => {
      const b = await vault.setBoardColumns(board, columns);
      changed("boards", b.path);
      return json(b);
    }),
  );

  server.registerTool(
    "get_whiteboard",
    {
      title: "Get whiteboard",
      description:
        "A board's free-form whiteboard (saved as an Obsidian .canvas file). Lists every item with its id, kind, position and text, plus the arrows between them. Board cards appear on it automatically.",
      inputSchema: { board: z.string() },
      annotations: readOnly,
    },
    wrap(async ({ board }) => {
      const wb = await vault.getWhiteboard(board);
      const items = wb.canvas.nodes.map((n) => ({
        id: n.id,
        kind: n.type === "file" ? (wb.cards[n.file ?? ""] ? "card" : n.file?.endsWith(".md") ? "note" : "image") : n.type === "group" ? "section" : n.type === "text" ? (n.color ? "sticky" : "text") : "link",
        text: n.type === "file" ? (wb.cards[n.file ?? ""]?.title ?? n.file) : n.type === "group" ? n.label : n.type === "link" ? n.url : n.text,
        ...(n.type === "file" && wb.cards[n.file ?? ""] ? { column: wb.cards[n.file ?? ""].status, path: n.file } : {}),
        x: Math.round(n.x),
        y: Math.round(n.y),
        width: Math.round(n.width),
        height: Math.round(n.height),
        ...(n.color ? { color: n.color } : {}),
      }));
      return json({ board: wb.board, file: wb.path, items, arrows: wb.canvas.edges.map((e) => ({ id: e.id, from: e.fromNode, to: e.toNode, ...(e.label ? { label: e.label } : {}) })) });
    }),
  );

  server.registerTool(
    "add_to_whiteboard",
    {
      title: "Add to whiteboard",
      description:
        "Put an item on a board's whiteboard: a sticky note (colored), plain text, a link, an existing note, or an image from attachments/. Omit x/y to place it to the right of everything else. Colors: 1 red, 2 orange, 3 yellow, 4 green, 5 cyan, 6 purple.",
      inputSchema: {
        board: z.string(),
        kind: z.enum(["sticky", "text", "link", "note", "image"]),
        content: z.string().describe("Text for sticky/text, URL for link, note title/path for note, attachment path for image"),
        color: z.string().optional(),
        x: z.number().optional(),
        y: z.number().optional(),
        width: z.number().optional(),
        height: z.number().optional(),
      },
    },
    wrap(async ({ board, ...item }) => {
      const node = await vault.addWhiteboardItem(board, item);
      changed("boards", (await vault.getWhiteboard(board)).path);
      return json(node);
    }),
  );

  server.registerTool(
    "connect_on_whiteboard",
    {
      title: "Connect whiteboard items",
      description: "Draw an arrow between two whiteboard items. Refer to them by id (from get_whiteboard), by card/note title, or by the start of a sticky's text.",
      inputSchema: { board: z.string(), from: z.string(), to: z.string(), label: z.string().optional() },
    },
    wrap(async ({ board, from, to, label }) => {
      const edge = await vault.connectWhiteboardItems(board, from, to, label);
      changed("boards", (await vault.getWhiteboard(board)).path);
      return json(edge);
    }),
  );

  // ---------------- ChatGPT connector compatibility ----------------
  // ChatGPT's connectors and deep research look for tools named exactly `search` and `fetch`.

  server.registerTool(
    "search",
    {
      title: "Search (ChatGPT)",
      description: "Search the user's notes. Returns ids you can pass to fetch.",
      inputSchema: { query: z.string() },
      annotations: readOnly,
    },
    wrap(async ({ query }) => {
      const hits = await vault.search(query, 15);
      return text(JSON.stringify({ results: hits.map((h) => ({ id: h.path, title: h.title, url: `ember://note/${encodeURI(h.path)}`, text: h.snippet })) }));
    }),
  );

  server.registerTool(
    "fetch",
    {
      title: "Fetch (ChatGPT)",
      description: "Fetch a note's full text by id (its vault path).",
      inputSchema: { id: z.string() },
      annotations: readOnly,
    },
    wrap(async ({ id }) => {
      const n = await vault.readNote(id);
      return text(JSON.stringify({ id: n.path, title: n.title, text: n.content, url: `ember://note/${encodeURI(n.path)}`, metadata: { modified: new Date(n.mtime).toISOString() } }));
    }),
  );

  return server;
}
