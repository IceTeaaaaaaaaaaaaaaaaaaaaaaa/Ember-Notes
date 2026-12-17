# Ember

A block-based note app with a liquid-glass look, light and dark mode, for Windows, Mac and Android that works directly on an **Obsidian vault**, with Kanban boards, free-form whiteboards and a built-in **MCP server** so Claude Code, Codex and ChatGPT can read, write and organize your notes.

## Install

Download the latest build from [Releases](https://github.com/IceTeaaaaaaaaaaaaaaaaaaaaaaa/Ember-Notes/releases/latest):

- **Windows**: `Ember-Setup-<version>.exe`. Installs per user, no admin needed. Updates itself: new versions download in the background and install when you restart Ember.
- **Android**: `Ember-<version>.apk`. Open it on your phone and allow installing from your browser when Android asks. Notes are kept inside the app on the phone (they don't sync with the PC). Ember checks GitHub for a newer APK and offers to download it; installing over the old one keeps your notes.
- **Mac**: releases are Windows-only for now (GitHub can't start Mac build machines for this account). On a Mac you can build it yourself with `npm run dist:mac`.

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
| **Templates** | Pick a template when you make a note (top-bar button, folder menu or `Ctrl+K`), or type `/template` to insert one. Built in: Daily note, Meeting, Project, Weekly review, Journal, Book notes, Homework, Class notes, Exam prep, Game design doc, Level design, Update log, Bug report, Recipe, Trip plan, Workout and Shopping list. Save any note as your own template (⋯ → Save as template); it lives in `Templates/` and can replace a built-in. Today's note uses the "Daily note" template. |
| **Tabs & split view** | Keep notes open as tabs (`Ctrl+T`, `Ctrl+W`, `Ctrl+Tab`, `Ctrl+1–9`; Ctrl+click or middle-click opens in a new tab). Drag a tab or note to the right edge, or press `Ctrl+Shift+\`, to read and write two notes side by side. |
| **Graph** | A map of your notes and their `[[links]]` (`Ctrl+Shift+G`). Drag, zoom, highlight by name, hide orphans; click a dot to open the note. |
| **Version history** | Ember keeps snapshots as you write, and always before an AI agent changes a note over MCP. ⋯ → Version history (`Ctrl+Shift+H`) shows what changed and restores any version. Stored in `.ember/history`. |
| **Due dates & reminders** | `/due` or `/reminder` adds `📅 2026-05-02 ⏰ 14:00` to a checklist item (Obsidian Tasks style). Board cards get due dates, priority, type and place from their menu. You get a desktop notification when they're due. The **Calendar** (`Ctrl+Shift+C`) shows daily notes and due items by month. |
| **Quick capture** | Press `Ctrl+Shift+Space` in any app: type a thought, press Enter, and it's added to today's note. Ember keeps running in the tray when you close the window, so this always works (Settings → Capture). |
| **Search images & PDFs** | Ember reads the text in your screenshots, photos and PDFs on your PC (no cloud), so searching "invoice" finds a photographed receipt. |
| **Web clipper** | Paste a link into `Ctrl+K` → "Clip this page" to save the article as a clean note with its images in `Clippings/`. Settings → Web & search has a bookmarklet that sends the page you're on to Ember. |
| **Export** | ⋯ → Export as PDF or as a single web page, for notes and boards, with your theme and images included. |
| **Roblox dev** | **Asset cards**: paste `rbxassetid://123` or a Creator Store link and get the thumbnail, name and type. **Color palettes** (`/palette`): swatches with hex and `Color3.fromRGB(...)` to copy, or the whole palette as Luau. **Balance tables** (`/balance`): tables with formula columns (e.g. `Damage * [Fire Rate]`) that copy as a Luau module table. **Bug tracker** board preset with Bugs, To do, Doing, Testing and Live lists; cards have priority, place and steps to reproduce. |
| **Tags** | Every `#tag` and front-matter tag in a cloud sized by use; pick one to list its notes. Sidebar → Tags or `Ctrl+K` → Browse tags. |
| **Trash** | Deleted notes go to the vault's `.trash` folder. Sidebar → Trash shows them with a preview; **Restore** puts a note back in its old folder, or delete it for good. |
| **Focus mode** | `Ctrl+Shift+F` (or the ⤢ button on a note) hides the sidebar, tabs and top bar so only the note is left. `Esc` brings everything back. |
| **Focus timer** | The timer button in the top bar starts a 25 minute focus session, then a 5 minute break, with a progress ring and a notification. Click to pause; right-click to restart, take a break or stop. |
| **Random note** | `Ctrl+K` → "Open a random note" to rediscover something old. |
| **Background themes** | Settings → Appearance: Glow, Contours (map lines that change with each page and follow your cursor or phone tilt), Winter (snow and fairy lights), Autumn, Halloween, Spring, Summer, Aurora, Night sky, Rain, Ocean and Synthwave. **Auto** follows the real season. Glow strength: Soft, Normal or Strong. |
| **Phone tab bar** | On Android and narrow windows, a floating bar at the bottom: Notes, Today, Search, Boards, More. |
| **Live sync** | Edits from Obsidian or an AI agent show up immediately in the open note or board. |

Shortcuts: `Ctrl+K` search and commands · `Ctrl+N` new note · `Ctrl+T` new tab · `Ctrl+Shift+Space` quick capture (anywhere) · `Ctrl+\` sidebar · `Ctrl+,` settings.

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

Releases are built by GitHub Actions (`.github/workflows/release.yml`) on a Windows runner and published to GitHub Releases, which is where installed copies look for updates.

The repo is set in `package.json` (`repository.url`): https://github.com/IceTeaaaaaaaaaaaaaaaaaaaaaaa/Ember-Notes
To release: `npm run release`. This bumps the version, tags it and pushes; the workflow builds the Windows installer and the Android APK and publishes both.

The Android app is the same UI built with Capacitor (`android/`, `src/mobile/`): `src/mobile/bridge.ts` answers the same calls the desktop preload does, running the shared vault code in the WebView with phone storage (`src/mobile/fs.ts`). `npm run build:mobile` builds it into `android/`; open that folder in Android Studio to run it on a device. APKs are signed with the key in the repository secrets `ANDROID_KEYSTORE_BASE64` (the PKCS12 file, base64) and `ANDROID_KEYSTORE_PASSWORD` (alias `ember`), so each version installs over the last. Without those secrets the build falls back to a throwaway debug key.

Build locally with `npm run dist:win` (Windows) or `npm run dist:mac` (on a Mac); output goes to `release/`.

## Development

```powershell
npm run dev        # hot-reloading dev mode
npm test           # vault + MCP unit tests
npm run test:e2e   # drives the real app on a throwaway vault
node tests/e2e/features.mjs <scratch dir>   # templates, tabs, split, graph, calendar, reminders, clipper, OCR, capture, export
node tests/e2e/polish.mjs <scratch dir>     # tags, trash, focus mode, focus timer, palette, phone-width layout
npm run test:mobile                         # the Android build's UI in Chrome at phone size
node tests/e2e/update.mjs release/win-unpacked/Ember.exe <feed dir> <scratch dir>   # auto-update against a local feed
```

Code map: `src/core` (vault + MCP, shared by app and stdio server) · `src/main` (Electron, IPC, file protocol, tunnel) · `src/renderer` (React UI; `editor/` holds the block schema and Markdown converter).
