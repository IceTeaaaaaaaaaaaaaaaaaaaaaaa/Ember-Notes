// Blocks <-> Obsidian Markdown.
//
// Standard blocks (text, headings, lists, checklists, quotes, code, tables) go through BlockNote's
// Markdown converter. Media and Ember-only blocks are written as a hidden marker comment plus a
// plain Markdown fallback line that Obsidian renders:
//
//   <!-- ember:{"type":"image","props":{"previewWidth":420,...}} -->
//   ![A caption](attachments/shot.png)
//
// On load, the marker restores the exact block and the fallback line is skipped. Obsidian-style
// embeds (![[file.png]]) and [[wiki links]] written in Obsidian are understood too.
import type { EmberEditor, EmberBlock, EmberPartialBlock } from "./schema";
import { paletteFallback, parseCalc, PaletteProps } from "./GameBlocks";
import { toMarkdownTable } from "./formula";

const MARKER = /^<!-- ember:(\{.*\}) -->\s*$/;
const MARKER_TYPES = new Set(["image", "video", "audio", "file", "sketch", "linkCard", "pdf", "robloxAsset", "palette", "calcTable"]);
/** Blocks whose plain-Markdown fallback spans several lines (skipped up to the next blank line on load). */
const MULTILINE_FALLBACK = new Set(["calcTable"]);
const WL_OPEN = "";
const WL_CLOSE = "";
const WL_SEP = "";

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|mkv|ogv)$/i;
const AUDIO_EXT = /\.(mp3|wav|ogg|m4a|flac)$/i;

// Props that are always the same and needn't be stored in the marker.
const DROP_DEFAULTS: Record<string, unknown> = { backgroundColor: "default", textAlignment: "left", showPreview: true };

// ---------------- frontmatter ----------------

export function splitFrontmatter(content: string): { frontmatter: string; body: string } {
  const m = content.match(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/);
  if (!m) return { frontmatter: "", body: content };
  return { frontmatter: m[0].replace(/\r?\n?$/, "\n"), body: content.slice(m[0].length).replace(/^\r?\n/, "") };
}

// ---------------- serialize ----------------

const linkUrl = (u: string) => (/[\s()<>]/.test(u) ? `<${u}>` : u);
const altText = (s: string) => s.replace(/[[\]\n]/g, " ").trim();
const isLocal = (u: string) => !/^[a-z]+:/i.test(u);

function fallbackLine(b: EmberBlock): string {
  const p = b.props as Record<string, string>;
  switch (b.type) {
    case "image":
      return `![${altText(p.caption || p.name || "")}](${linkUrl(p.url)})`;
    case "sketch":
      return `![${altText(p.caption || "sketch")}](${linkUrl(p.src)})`;
    case "video":
    case "audio":
    case "pdf":
      return isLocal(p.url) ? `![${altText(p.name || "")}](${linkUrl(p.url)})` : `[${altText(p.name || p.url)}](${linkUrl(p.url)})`;
    case "file":
      return `[${altText(p.name || p.url.split("/").pop() || "file")}](${linkUrl(p.url)})`;
    case "linkCard":
      return `[${altText(p.title || p.url)}](${linkUrl(p.url)})`;
    case "robloxAsset":
      return `[${altText([p.name || "Roblox asset", p.assetType, `rbxassetid://${p.assetId}`].filter(Boolean).join(" · "))}](https://create.roblox.com/store/asset/${p.assetId})${p.note ? ` — ${p.note.replace(/\n/g, " ")}` : ""}`;
    case "palette":
      return paletteFallback(p as unknown as PaletteProps);
    case "calcTable":
      return (p.title ? `**${p.title}**\n\n` : "") + toMarkdownTable(parseCalc(p.data));
    default:
      return "";
  }
}

function markerBlock(b: EmberBlock): string {
  // "#v123" is a cache-buster added after an image is edited in place; never persist it.
  const p = Object.fromEntries(Object.entries(b.props as Record<string, unknown>).map(([k, v]) => [k, typeof v === "string" ? v.replace(/#v\d+$/, "") : v]));
  b = { ...b, props: p } as EmberBlock;
  const main = (p.url ?? p.src ?? p.assetId ?? (b.type === "palette" || b.type === "calcTable" ? "y" : "")) as string;
  if (!main) return ""; // an empty upload placeholder isn't worth saving
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) if (DROP_DEFAULTS[k] !== v && v !== "" && v !== undefined) props[k] = v;
  const json = JSON.stringify({ type: b.type, props }).replace(/-->/g, "--\\u003e");
  return `<!-- ember:${json} -->\n${fallbackLine(b)}`;
}

/** Replace wikilink inline nodes with placeholder text so the Markdown converter leaves them alone. */
function protectWikilinks(blocks: EmberBlock[]): EmberPartialBlock[] {
  const mapContent = (content: unknown): unknown => {
    if (!Array.isArray(content)) {
      if (content && typeof content === "object" && (content as { type?: string }).type === "tableContent") {
        const t = content as { rows: { cells: unknown[] }[] };
        return {
          ...t,
          rows: t.rows.map((r) => ({
            ...r,
            cells: r.cells.map((c) =>
              Array.isArray(c) ? mapContent(c) : c && typeof c === "object" && "content" in c ? { ...(c as object), content: mapContent((c as { content: unknown }).content) } : c,
            ),
          })),
        };
      }
      return content;
    }
    return content.map((ic: { type: string; props?: { target: string; alias: string } }) =>
      ic.type === "wikilink"
        ? { type: "text", text: WL_OPEN + ic.props!.target + (ic.props!.alias ? WL_SEP + ic.props!.alias : "") + WL_CLOSE, styles: {} }
        : ic,
    );
  };
  return blocks.map((b) => ({ ...b, content: mapContent(b.content), children: protectWikilinks(b.children as EmberBlock[]) })) as EmberPartialBlock[];
}

const restoreWikilinks = (md: string) =>
  md.replace(new RegExp(`${WL_OPEN}([^${WL_CLOSE}]*)${WL_CLOSE}`, "g"), (_m, inner: string) => `[[${inner.replace(WL_SEP, "|")}]]`);

/** Undo the converter's escaping of characters Obsidian users type on purpose. */
const tidy = (md: string) => {
  // Obsidian notes conventionally use "-" bullets; the converter writes "*". Leave code fences alone.
  let fence: string | null = null;
  const lines = md.split("\n").map((line) => {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) fence = fence ? (f[1][0] === fence ? null : fence) : f[1][0];
    if (fence || f) return line;
    return line.replace(/^(\s*)\* /, "$1- ");
  });
  return lines
    .join("\n")
    .replace(/\\\[\\\[([^\]\n]+?)\\?\]\\?\]/g, "[[$1]]")
    .replace(/(^|\s)\\#(?=[\p{L}\p{N}_])/gu, "$1#")
    .replace(/\n{3,}/g, "\n\n");
};

export function blocksToMarkdown(editor: EmberEditor, blocks: EmberBlock[]): string {
  const parts: string[] = [];
  let group: EmberBlock[] = [];
  const flush = () => {
    if (!group.length) return;
    const md = editor.blocksToMarkdownLossy(protectWikilinks(group) as never);
    parts.push(tidy(restoreWikilinks(md)).trim());
    group = [];
  };
  for (const b of blocks) {
    if (MARKER_TYPES.has(b.type)) {
      flush();
      const m = markerBlock(b);
      if (m) parts.push(m);
      if (b.children?.length) parts.push(blocksToMarkdown(editor, b.children as EmberBlock[]).trim());
    } else if (b.children?.some((c) => MARKER_TYPES.has(c.type))) {
      // A media block nested under a list item: write the parent, then the media at top level.
      group.push({ ...b, children: b.children.filter((c) => !MARKER_TYPES.has(c.type)) } as EmberBlock);
      flush();
      parts.push(blocksToMarkdown(editor, b.children.filter((c) => MARKER_TYPES.has(c.type)) as EmberBlock[]).trim());
    } else group.push(b);
  }
  flush();
  const out = parts.filter(Boolean).join("\n\n");
  return out ? out + "\n" : "";
}

// ---------------- parse ----------------

function embedBlock(target: string, alias: string | undefined, resolve: (name: string) => string): EmberPartialBlock | null {
  const url = resolve(target.trim());
  const name = target.split("/").pop()!;
  if (IMAGE_EXT.test(target)) {
    const width = alias && /^\d+(x\d+)?$/.test(alias) ? Number(alias.split("x")[0]) : undefined;
    return { type: "image", props: { url, name, ...(width ? { previewWidth: width } : {}) } } as EmberPartialBlock;
  }
  if (VIDEO_EXT.test(target)) return { type: "video", props: { url, name } } as EmberPartialBlock;
  if (AUDIO_EXT.test(target)) return { type: "audio", props: { url, name } } as EmberPartialBlock;
  if (/\.pdf$/i.test(target)) return { type: "pdf", props: { url, name } } as EmberPartialBlock;
  if (/\.[a-z0-9]{1,6}$/i.test(target) && !/\.md$/i.test(target)) return { type: "file", props: { url, name } } as EmberPartialBlock;
  return null; // ![[Note]] transclusion stays as text
}

type Inline = { type: string; text?: string; styles?: Record<string, unknown>; props?: Record<string, unknown>; content?: Inline[]; href?: string };

function splitWikilinks(content: unknown): unknown {
  if (!Array.isArray(content)) {
    if (content && typeof content === "object" && (content as { type?: string }).type === "tableContent") {
      const t = content as { rows: { cells: unknown[] }[] };
      return {
        ...t,
        rows: t.rows.map((r) => ({
          ...r,
          cells: r.cells.map((c) =>
            Array.isArray(c) ? splitWikilinks(c) : c && typeof c === "object" && "content" in c ? { ...(c as object), content: splitWikilinks((c as { content: unknown }).content) } : c,
          ),
        })),
      };
    }
    return content;
  }
  const out: Inline[] = [];
  for (const ic of content as Inline[]) {
    if (ic.type !== "text" || !ic.text || !ic.text.includes("[[")) {
      out.push(ic);
      continue;
    }
    const re = /(!?)\[\[([^\]\n]+?)\]\]/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(ic.text))) {
      if (m[1]) continue; // inline ![[embed]] stays text
      if (m.index > last) out.push({ ...ic, text: ic.text.slice(last, m.index) });
      const [target, alias = ""] = m[2].split("|");
      out.push({ type: "wikilink", props: { target: target.trim(), alias: alias.trim() } });
      last = m.index + m[0].length;
    }
    if (last < ic.text.length) out.push({ ...ic, text: ic.text.slice(last) });
  }
  return out;
}

function postProcess(blocks: EmberPartialBlock[], resolve: (n: string) => string): EmberPartialBlock[] {
  return blocks.map((b) => {
    const nb = { ...b } as EmberPartialBlock & { content?: unknown; children?: EmberPartialBlock[]; props?: Record<string, unknown> };
    nb.content = splitWikilinks(nb.content) as never;
    if (nb.children) nb.children = postProcess(nb.children, resolve);
    // Images written as ![](attachments/My%20shot.png) or by bare name.
    if ((nb.type === "image" || nb.type === "video" || nb.type === "audio" || nb.type === "file") && nb.props?.url) {
      let u = String(nb.props.url);
      if (isLocal(u)) {
        try {
          u = decodeURI(u);
        } catch {
          /* keep */
        }
        if (!u.includes("/")) u = resolve(u);
        nb.props = { ...nb.props, url: u };
      }
    }
    return nb;
  });
}

export function markdownToBlocks(editor: EmberEditor, body: string, resolveEmbed: (name: string) => string): EmberPartialBlock[] {
  const lines = body.split(/\r?\n/);
  const blocks: EmberPartialBlock[] = [];
  let buf: string[] = [];
  let fence: string | null = null;

  const flush = () => {
    const text = buf.join("\n");
    buf = [];
    if (!text.trim()) return;
    blocks.push(...postProcess(editor.tryParseMarkdownToBlocks(text) as EmberPartialBlock[], resolveEmbed));
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      buf.push(line);
      continue;
    }
    if (fence) {
      buf.push(line);
      continue;
    }
    const m = line.match(MARKER);
    if (m) {
      try {
        const data = JSON.parse(m[1]) as { type: string; props: Record<string, unknown> };
        flush();
        blocks.push({ type: data.type, props: data.props } as EmberPartialBlock);
        const next = lines[i + 1];
        if (MULTILINE_FALLBACK.has(data.type)) {
          while (i + 1 < lines.length && lines[i + 1].trim() && !MARKER.test(lines[i + 1])) i++;
          // a table fallback may start with a bold title and a blank line
          if (data.type === "calcTable" && /^\*\*.*\*\*$/.test(lines[i]?.trim() ?? "") && !lines[i + 1]?.trim()) {
            i++;
            while (i + 1 < lines.length && lines[i + 1].trim() && !MARKER.test(lines[i + 1])) i++;
          }
        } else if (next !== undefined && next.trim() && !MARKER.test(next)) i++; // skip the fallback line
        continue;
      } catch {
        /* not ours: treat as text */
      }
    }
    const emb = line.match(/^\s*!\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]\s*$/);
    if (emb) {
      const b = embedBlock(emb[1], emb[2], resolveEmbed);
      if (b) {
        flush();
        blocks.push(b);
        continue;
      }
    }
    buf.push(line);
  }
  flush();
  return blocks;
}
