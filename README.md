# Ember

A block-based note app with a liquid-glass look, light and dark mode, for Windows and Mac that works directly on an **Obsidian vault**, with Kanban boards, free-form whiteboards and a built-in **MCP server** so Claude Code, Codex and ChatGPT can read, write and organize your notes.

## Install

Download the latest build from [Releases](https://github.com/IceTeaaaaaaaaaaaaaaaaaaaaaaa/Ember-Notes/releases/latest):

- **Windows**: `Ember-Setup-<version>.exe`. Installs per user, no admin needed. Updates itself: new versions download in the background and install when you restart Ember.
- **Mac**: `Ember-<version>-arm64.dmg` (Apple silicon) or `-x64.dmg` (Intel). The build isn't notarized by Apple, so the first time, right-click Ember → **Open** (or **System Settings → Privacy & Security → Open Anyway**). Ember tells you when a new version is out and opens the download.

## Run from source

```powershell
npm install        # first time only
npm run app        # build + launch
```

After the first build you can just double-click **`Start Ember.cmd`**.

On first launch Ember creates a new vault at `Documents\Ember Vault` with a Welcome note and a sample board. Switch vaults in **Settings → Vault**.

## What's in it

| | |
| --- | --- |
| **Block editor** | Type `/` for blocks: headings, lists, checklists, quotes, toggles, code (highlighted), tables, images, video, audio, files, **PDFs**, **sketches**, **link cards**. Drag blocks by the ⋮⋮ handle. |
| **Links** | Type `[[` to link a note (or create one). Backlinks show under each note. Renames update links across the vault. |
| **Images** | Paste or drop images. Select one and press **Edit** to crop, rotate, flip, resize, annotate (pen, arrow, box, text) and tag it. |
| **Sketches** | Freehand vector drawing saved as an SVG in `attachments/`, still editable later. |
| **Boards** | Trello-style Kanban boards where each card is a note, with cover images and checklist progress. Drag cards between lists; lists can be added, renamed, reordered. |
| **Whiteboards** | Switch any board to **Whiteboard** to lay it out freely on a dotted canvas: move cards anywhere, add sticky notes, text, sections, images, links and arrows. Pan with Space-drag or the trackpad, zoom with `Ctrl`/`⌘` + scroll. Saved as an Obsidian Canvas file (`Boards/<name>.canvas`), so Obsidian opens it too. |
| **Organize** | Pinned, recent, a minimal folder tree (drag notes onto folders), `Ctrl+K` palette with full-text search. |
| **Daily notes** | `Ctrl+Shift+D` (or the calendar button) opens today's note in `Daily/`, creating it if needed. "Open yesterday's note" is in the palette. |
| **Navigation** | Back and forward through what you opened: top-bar arrows, `Alt+←`/`Alt+→` or the mouse's side buttons. Each note has an **Outline** of its headings, a word count, **Copy link** and **Duplicate**. |
| **Appearance** | Dark, light or automatic (follows the system) — `Ctrl+Shift+L` flips it. Pick an accent color (9 Apple colors or any custom color); it tints buttons, links, selection and the background glow. Text size and page width for notes. |
| **Live sync** | Edits from Obsidian or an AI agent show up immediately in the open note or board. |

Shortcuts: `Ctrl+K` search and commands · `Ctrl+N` new note · `Ctrl+\` sidebar · `Ctrl+,` settings.

## Obsidian compatibility

Every note is a plain `.md` file. Standard blocks are standard Markdown. Ember-only blocks are saved as a hidden comment plus a normal Markdown line, so Obsidian still shows something sensible:

```markdown
<!-- ember:{"type":"image","props":{"url":"attachments/shot.png","previewWidth":420}} -->
![Login screen](attachments/shot.png)
```

Obsidian-style `![[image.png]]` embeds and `[[links]]` written in Obsidian are understood too. Opening a note never rewrites it; only real edits are saved.

| Folder | Holds |
| --- | --- |
| `attachments/` | images, sketches, PDFs, media |
| `Boards/` | board notes, their cards (`board` / `status` / `order` properties) and whiteboards (`.canvas`) |
| `.ember/` | image tags/descriptions, pinned and recent notes |
| `.trash/` | deleted notes (same convention as Obsidian) |

## Connecting AI agents (MCP)

**Settings → Connect AI** shows the exact commands with your paths filled in.

- **Claude Code** (works even when Ember is closed). The installed app runs the server with its own bundled runtime, so the command it shows looks like:
  ```powershell
  claude mcp add --scope user ember -e ELECTRON_RUN_AS_NODE=1 -- "<install folder>\Ember.exe" "<install folder>\resources\app\out\main\mcp-stdio.js"
  ```
  From source it's `node out/main/mcp-stdio.js` instead.
- **Codex**: `codex mcp add ember -- node "<same path>"`, or add it to `~/.codex/config.toml`.
- **Any local MCP client over HTTP**: `http://127.0.0.1:27183/mcp/<secret>` (while Ember is open).
- **ChatGPT**: needs an internet-reachable URL. Install `cloudflared` (`winget install Cloudflare.cloudflared`, or `brew install cloudflared` on Mac), flip **Public tunnel** on, and add the shown URL as a connector in ChatGPT's developer mode. Turn it off when you're done; anyone with the URL can reach your notes while it's on.

Tools: `list_notes`, `read_note`, `search_notes`, `create_note`, `write_note`, `append_to_note`, `edit_note`, `set_properties`, `move_note`, `delete_note`, `pin_note`, `get_backlinks`, `list_tags`, `list_images`, `view_image`, `tag_image`, `find_images`, `add_attachment`, `attachment_usage`, `list_boards`, `get_board`, `create_board`, `add_card`, `move_card`, `set_board_columns`, `get_whiteboard`, `add_to_whiteboard`, `connect_on_whiteboard`, plus `search` / `fetch` for ChatGPT.

Try: *"Look at every untagged image in my Ember vault and tag it."*

## Releasing a new version (auto-update)

Releases are built by GitHub Actions (`.github/workflows/release.yml`) on Windows and macOS runners and published to GitHub Releases, which is where installed copies look for updates.

The repo is set in `package.json` (`repository.url`): https://github.com/IceTeaaaaaaaaaaaaaaaaaaaaaaa/Ember-Notes
To release: `npm run release`. This bumps the version, tags it and pushes; the workflow builds the Windows installer and Mac DMGs and publishes them.

Build locally with `npm run dist:win` (Windows) or `npm run dist:mac` (on a Mac); output goes to `release/`.

## Development

```powershell
npm run dev        # hot-reloading dev mode
npm test           # vault + MCP unit tests
npm run test:e2e   # drives the real app on a throwaway vault
node tests/e2e/update.mjs release/win-unpacked/Ember.exe <feed dir> <scratch dir>   # auto-update against a local feed
```

Code map: `src/core` (vault + MCP, shared by app and stdio server) · `src/main` (Electron, IPC, file protocol, tunnel) · `src/renderer` (React UI; `editor/` holds the block schema and Markdown converter).
