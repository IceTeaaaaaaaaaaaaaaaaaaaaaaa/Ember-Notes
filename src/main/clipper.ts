// Web clipper: saves the readable part of a web page as a note, with its images in attachments/.
import { net } from "electron";
import path from "node:path";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import TurndownService from "turndown";
import type { Vault } from "../core/vault.js";
import { isoDate } from "../core/templates.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

export async function clipUrl(vault: Vault, rawUrl: string): Promise<string> {
  const url = new URL(rawUrl.trim());
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only web links (http or https) can be clipped.");
  const res = await net.fetch(url.toString(), { headers: { "user-agent": UA, accept: "text/html,*/*" } });
  if (!res.ok) throw new Error(`The page answered ${res.status}.`);
  const html = await res.text();
  const { document } = parseHTML(html);
  // Readability needs absolute links; resolve them before it rewrites the page.
  for (const a of document.querySelectorAll("a[href]")) {
    try {
      a.setAttribute("href", new URL(a.getAttribute("href")!, res.url || url).toString());
    } catch {
      /* keep */
    }
  }
  for (const img of document.querySelectorAll("img")) {
    const src = img.getAttribute("data-src") || img.getAttribute("src") || firstSrcset(img.getAttribute("srcset"));
    if (src) {
      try {
        img.setAttribute("src", new URL(src, res.url || url).toString());
      } catch {
        /* keep */
      }
    }
  }
  const meta = (name: string) =>
    document.querySelector(`meta[property="${name}"]`)?.getAttribute("content") || document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
  const article = new Readability(document as unknown as Document, { charThreshold: 200, keepClasses: true }).parse();
  const title = (article?.title || meta("og:title") || document.title || url.hostname).trim();
  const contentHtml = article?.content || document.body?.innerHTML || "";

  // Download images and point them at the local copies.
  const { document: doc2 } = parseHTML(`<!doctype html><html><body>${contentHtml}</body></html>`);
  let n = 0;
  for (const img of [...doc2.querySelectorAll("img")]) {
    const src = img.getAttribute("src") || "";
    if (!/^https?:/.test(src) || n >= 40) {
      if (!/^https?:/.test(src)) img.remove();
      continue;
    }
    try {
      const r = await net.fetch(src, { headers: { "user-agent": UA, referer: url.toString() } });
      const type = r.headers.get("content-type") || "";
      if (!r.ok || !type.startsWith("image/")) continue;
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.length < 400) continue; // tracking pixels
      let base = path.basename(new URL(src).pathname).replace(/\.[^.]*$/, "") || "image";
      base = base.slice(0, 40);
      const ext = type.split("/")[1].split(";")[0].replace("jpeg", "jpg").replace("svg+xml", "svg");
      const saved = await vault.saveAttachment(`${base}.${ext}`, bytes);
      img.setAttribute("src", saved);
      n++;
    } catch {
      /* leave the remote image */
    }
  }

  const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*" });
  td.remove(["script", "style", "noscript", "iframe", "form", "button"]);
  td.addRule("img", {
    filter: "img",
    replacement: (_c, node) => {
      const el = node as unknown as Element;
      const src = el.getAttribute("src") || "";
      const alt = (el.getAttribute("alt") || "").replace(/[[\]\n]/g, " ").trim();
      return src ? `\n\n![${alt}](${/[\s()]/.test(src) ? `<${src}>` : src})\n\n` : "";
    },
  });
  td.addRule("pre", {
    filter: (node) => node.nodeName === "PRE",
    replacement: (_c, node) => {
      const code = (node as unknown as Element).textContent || "";
      const lang = ((node as unknown as Element).querySelector?.("code")?.getAttribute("class") || "").match(/language-(\w+)/)?.[1] || "";
      return `\n\n\`\`\`${lang}\n${code.replace(/\n$/, "")}\n\`\`\`\n\n`;
    },
  });
  const body = td.turndown(doc2.body.innerHTML).replace(/\n{3,}/g, "\n\n").trim();

  const props: string[] = ["---", `source: ${JSON.stringify(url.toString())}`];
  const author = article?.byline || meta("author");
  if (author) props.push(`author: ${JSON.stringify(author.trim())}`);
  const site = article?.siteName || meta("og:site_name") || url.hostname.replace(/^www\./, "");
  props.push(`site: ${JSON.stringify(site)}`, `clipped: ${isoDate()}`, "tags: [clipping]", "---", "");
  const excerpt = article?.excerpt?.trim();
  const intro = excerpt && !body.slice(0, 400).includes(excerpt.slice(0, 60)) ? `> ${excerpt.replace(/\n/g, " ")}\n\n` : "";
  const meta2 = await vault.createNote(title.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").slice(0, 120), props.join("\n") + intro + body + "\n", "Clippings");
  return meta2.path;
}

function firstSrcset(s: string | null) {
  if (!s) return "";
  const parts = s.split(",").map((p) => p.trim().split(/\s+/));
  return parts[parts.length - 1]?.[0] ?? "";
}
