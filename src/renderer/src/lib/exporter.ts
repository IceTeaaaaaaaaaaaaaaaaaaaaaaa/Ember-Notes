// Export a note or board as a standalone web page (images inlined) or a PDF, in the current theme.
import { api, vaultUrl, Board } from "../api";
import { getConverter } from "../editor/Editor";
import { markdownToBlocks, splitFrontmatter } from "../editor/markdown";
import type { EmberPartialBlock } from "../editor/schema";
import { parseCalc, parseSwatches } from "../editor/GameBlocks";
import { computeTable } from "../editor/formula";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

async function dataUrl(src: string): Promise<string> {
  if (!src) return "";
  if (/^https?:/.test(src)) return src;
  try {
    const r = await fetch(vaultUrl(src.replace(/#v\d+$/, "")));
    const b = await r.blob();
    return await new Promise((res) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => res("");
      fr.readAsDataURL(b);
    });
  } catch {
    return "";
  }
}

/** Wiki links become plain emphasized text in the export. */
function flatten(blocks: EmberPartialBlock[]): EmberPartialBlock[] {
  const mapContent = (c: unknown): unknown => {
    if (Array.isArray(c))
      return c.map((ic: { type: string; props?: { target: string; alias: string } }) =>
        ic.type === "wikilink" ? { type: "text", text: ic.props!.alias || ic.props!.target, styles: { bold: true } } : ic,
      );
    if (c && typeof c === "object" && (c as { type?: string }).type === "tableContent") {
      const t = c as { rows: { cells: unknown[] }[] };
      return { ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((cell) => (Array.isArray(cell) ? mapContent(cell) : cell && typeof cell === "object" && "content" in cell ? { ...(cell as object), content: mapContent((cell as { content: unknown }).content) } : cell)) })) };
    }
    return c;
  };
  return blocks.map((b) => ({ ...b, content: mapContent((b as { content?: unknown }).content), children: flatten(((b as { children?: EmberPartialBlock[] }).children ?? []) as EmberPartialBlock[]) })) as EmberPartialBlock[];
}

const STANDARD = new Set(["paragraph", "heading", "bulletListItem", "numberedListItem", "checkListItem", "toggleListItem", "quote", "codeBlock", "table", "divider"]);

async function customHtml(b: EmberPartialBlock): Promise<string> {
  const p = ((b as { props?: Record<string, string> }).props ?? {}) as Record<string, string>;
  switch (b.type) {
    case "image":
    case "sketch": {
      const src = await dataUrl(p.url || p.src);
      const cap = p.caption || "";
      return src ? `<figure><img src="${src}" alt="${esc(cap)}"${p.previewWidth ? ` style="max-width:${Number(p.previewWidth)}px"` : ""}>${cap ? `<figcaption>${esc(cap)}</figcaption>` : ""}</figure>` : "";
    }
    case "video":
    case "audio":
    case "file":
    case "pdf":
      return `<p class="file">📎 ${esc(p.name || (p.url || "").split("/").pop() || "file")}</p>`;
    case "linkCard":
      return `<a class="card" href="${esc(p.url)}"><b>${esc(p.title || p.url)}</b>${p.description ? `<span>${esc(p.description)}</span>` : ""}<small>${esc(p.siteName || p.url)}</small></a>`;
    case "robloxAsset":
      return `<a class="card asset" href="https://create.roblox.com/store/asset/${esc(p.assetId)}">${p.thumb ? `<img src="${esc(p.thumb)}" alt="">` : ""}<div><b>${esc(p.name || "Roblox asset")}</b><span>${esc([p.assetType, p.creator && `by ${p.creator}`].filter(Boolean).join(" · "))}</span><code>rbxassetid://${esc(p.assetId)}</code>${p.note ? `<span>${esc(p.note)}</span>` : ""}</div></a>`;
    case "palette":
      return `<div class="palette"><b>${esc(p.title || "Palette")}</b><div>${parseSwatches(p.colors)
        .map((c) => `<span class="sw"><i style="background:${esc(c.hex)}"></i>${esc(c.name || "")}<code>${esc(c.hex.toUpperCase())}</code></span>`)
        .join("")}</div></div>`;
    case "calcTable": {
      const d = parseCalc(p.data);
      const { values } = computeTable(d);
      return `${p.title ? `<p><b>${esc(p.title)}</b></p>` : ""}<table><thead><tr>${d.columns.map((c) => `<th>${esc(c.name)}</th>`).join("")}</tr></thead><tbody>${values
        .map((r) => `<tr>${r.map((v) => `<td>${esc(typeof v === "number" ? v.toLocaleString(undefined, { maximumFractionDigits: 4 }) : v)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`;
    }
    default:
      return "";
  }
}

function theme() {
  const cs = getComputedStyle(document.documentElement);
  const light = document.documentElement.classList.contains("light");
  return {
    light,
    accent: cs.getPropertyValue("--accent").trim() || "#ff9f0a",
    bg: light ? "#ffffff" : "#141416",
    fg: light ? "#1d1d1f" : "#f2f2f4",
    muted: light ? "#6e6e73" : "#9a9aa2",
    line: light ? "rgba(0,0,0,.1)" : "rgba(255,255,255,.12)",
    soft: light ? "#f4f4f6" : "#1e1e22",
  };
}

function page(title: string, body: string, extraCss = "") {
  const t = theme();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
*{box-sizing:border-box}html{background:${t.bg};color-scheme:${t.light ? "light" : "dark"}}
body{margin:0 auto;max-width:820px;padding:48px 40px 64px;background:${t.bg};color:${t.fg};font:15.5px/1.65 "Inter Variable",Inter,"Segoe UI",system-ui,-apple-system,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1.doc-title{font-size:34px;line-height:1.15;margin:0 0 6px;letter-spacing:-.02em}
.doc-meta{color:${t.muted};font-size:12.5px;margin-bottom:28px}
h1,h2,h3{line-height:1.25;letter-spacing:-.01em;margin:1.4em 0 .4em}h1{font-size:26px}h2{font-size:21px}h3{font-size:17px}
p{margin:.35em 0}a{color:${t.accent}}
blockquote{margin:.6em 0;padding:.2em 1em;border-left:3px solid ${t.accent};color:${t.muted}}
code{font:13px/1.5 "JetBrains Mono Variable","JetBrains Mono",Consolas,monospace;background:${t.soft};padding:1px 5px;border-radius:5px}
pre{background:${t.soft};padding:14px 16px;border-radius:10px;overflow:auto}pre code{background:none;padding:0}
table{border-collapse:collapse;margin:.8em 0;width:auto;min-width:50%}th,td{border:1px solid ${t.line};padding:6px 10px;text-align:left;vertical-align:top}th{background:${t.soft};font-weight:600}
ul,ol{padding-left:1.4em;margin:.3em 0}li{margin:.15em 0}
input[type=checkbox]{accent-color:${t.accent};margin-right:6px}
hr{border:0;border-top:1px solid ${t.line};margin:1.6em 0}
figure{margin:1em 0}figure img{max-width:100%;border-radius:10px;display:block}figcaption{color:${t.muted};font-size:12.5px;margin-top:6px}
.card{display:flex;gap:14px;align-items:center;border:1px solid ${t.line};border-radius:12px;padding:12px 14px;margin:.8em 0;text-decoration:none;color:inherit;background:${t.soft}}
.card b{display:block}.card span,.card small{display:block;color:${t.muted};font-size:13px}.card img{width:64px;height:64px;object-fit:cover;border-radius:8px}
.palette{margin:.8em 0}.palette>div{display:flex;flex-wrap:wrap;gap:10px;margin-top:6px}.sw{display:flex;flex-direction:column;gap:2px;font-size:12px;width:96px}.sw i{display:block;height:48px;border-radius:9px;border:1px solid ${t.line}}
.file{color:${t.muted}}
@page{margin:14mm 12mm}@media print{body{padding:0 8px}}
${extraCss}
</style></head><body>${body}</body></html>`;
}

export async function noteToHtml(path: string): Promise<{ html: string; title: string }> {
  const note = await api.readNote(path);
  const { body } = splitFrontmatter(note.content);
  const blocks = flatten(markdownToBlocks(getConverter(), body, (n) => (n.includes("/") ? n : `attachments/${n}`)));
  const conv = getConverter();
  const out: string[] = [];
  let group: EmberPartialBlock[] = [];
  const flush = async () => {
    if (!group.length) return;
    out.push(await conv.blocksToHTMLLossy(group as never));
    group = [];
  };
  for (const b of blocks) {
    if (STANDARD.has(String(b.type ?? "paragraph"))) group.push(b);
    else {
      await flush();
      out.push(await customHtml(b));
    }
  }
  await flush();
  const meta = `${esc(note.folder || "")}${note.folder ? " · " : ""}${new Date(note.mtime).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`;
  return { title: note.title, html: page(note.title, `<h1 class="doc-title">${esc(note.title)}</h1><div class="doc-meta">${meta}</div>${out.join("\n")}`) };
}

export async function boardToHtml(board: Board): Promise<string> {
  const t = theme();
  const cols = await Promise.all(
    board.columns.map(async (c) => {
      const cards = await Promise.all(
        (board.cards[c] ?? []).map(async (k) => {
          const cover = k.cover ? await dataUrl(k.cover) : "";
          const chips = [k.priority && `<i class="chip p-${esc(k.priority.toLowerCase())}">${esc(k.priority)}</i>`, k.type && `<i class="chip">${esc(k.type)}</i>`, k.due && `<i class="chip">📅 ${esc(k.due)}</i>`, ...k.tags.map((x) => `<i class="chip">#${esc(x)}</i>`)].filter(Boolean).join("");
          return `<div class="k">${cover ? `<img src="${cover}" alt="">` : ""}<b>${esc(k.title)}</b>${k.preview ? `<span>${esc(k.preview)}</span>` : ""}${chips ? `<div class="chips">${chips}</div>` : ""}${k.tasks ? `<small>☑ ${k.tasks.done}/${k.tasks.total}</small>` : ""}</div>`;
        }),
      );
      return `<section><h3>${esc(c)} <small>${cards.length}</small></h3>${cards.join("") || `<p class="none">No cards</p>`}</section>`;
    }),
  );
  return page(
    board.name,
    `<h1 class="doc-title">${esc(board.name)}</h1><div class="doc-meta">Board · ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</div><div class="board">${cols.join("")}</div>`,
    `body{max-width:none}.board{display:flex;gap:14px;align-items:flex-start}
section{flex:1 1 0;min-width:0;background:${t.soft};border-radius:12px;padding:10px;break-inside:avoid}section h3{margin:2px 4px 10px;font-size:14px}section h3 small{color:${t.muted};font-weight:500}
.k{background:${t.bg};border:1px solid ${t.line};border-radius:9px;padding:9px 10px;margin-bottom:8px;break-inside:avoid}.k b{display:block;font-size:13.5px}.k span{display:block;color:${t.muted};font-size:12px;margin-top:2px}.k img{width:100%;border-radius:6px;margin-bottom:6px}.k small{color:${t.muted};font-size:11px}
.chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.chip{font-style:normal;font-size:10.5px;padding:1px 7px;border-radius:99px;background:${t.soft};color:${t.muted}}.p-high{background:#ff453a22;color:#ff453a}.p-medium{background:#ff9f0a22;color:#e08600}.none{color:${t.muted};font-size:12px;margin:4px}`,
  );
}
