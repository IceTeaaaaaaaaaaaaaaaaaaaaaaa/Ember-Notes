// Starter content for a brand-new, empty vault.
import { Vault } from "../core/vault.js";

const WELCOME = `Ember is a block editor on top of a normal Obsidian vault. Every note is a Markdown file, so this vault opens in Obsidian too.

## The basics

- Type \`/\` on an empty line for blocks: images, sketches, link cards, PDFs, video, audio, code, tables, checklists.
- Drag the ⋮⋮ handle on the left of any block to move it.
- Paste or drop images straight into a note. Select an image and press **Edit** for crop, resize, rotate and annotate.
- Type \`[[\` to link to another note, like [[Connecting AI agents]].
- Press \`Ctrl+K\` to jump to any note or run a command.

## Try it

- [ ] Pin this note with the pin button in the top bar
- [ ] Open the **Projects** board in the sidebar and drag a card
- [ ] Ask Claude Code to tag your images through MCP

\`\`\`ts
// Code blocks are highlighted
const vault = "yours, in plain Markdown";
\`\`\`

| Shortcut | Does |
| --- | --- |
| Ctrl+K | Command palette |
| Ctrl+N | New note |
| Ctrl+\\\\ | Toggle sidebar |
`;

const AGENTS = `Ember runs an MCP server so Claude Code, Codex and ChatGPT can read and write this vault.

Open **Settings → Connect AI** in Ember for the exact commands to copy. In short:

- **Claude Code** and **Codex** launch Ember's MCP server themselves, so it works even when the app is closed.
- **ChatGPT** needs the internet-reachable tunnel. Turn it on only while you use it.

Things to ask an agent:

- "Tag every untagged image in my Ember vault."
- "Summarize what's in Doing on the Projects board."
- "Create a note with today's meeting notes and add it to the Projects board."
`;

export async function seedVault(vault: Vault) {
  await vault.writeNote("Welcome.md", WELCOME);
  await vault.writeNote("Connecting AI agents.md", AGENTS);
  await vault.createBoard("Projects", ["Ideas", "Doing", "Done"]);
  await vault.addCard("Projects", "Try the block editor", "Doing", "Open [[Welcome]] and play with blocks.");
  await vault.addCard("Projects", "Connect Claude Code", "Ideas", "See [[Connecting AI agents]].");
  await vault.addCard("Projects", "Create the vault", "Done");
  await vault.setPinned("Welcome.md", true);
  await vault.touchRecent("Welcome.md");
}
