// Fetches Open Graph metadata for link-card blocks.
import { net } from "electron";

export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  image: string;
  siteName: string;
  favicon: string;
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .trim();

function meta(html: string, ...keys: string[]): string {
  for (const k of keys) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, "i");
    const m = html.match(re1) ?? html.match(re2);
    if (m?.[1]) return decode(m[1]);
  }
  return "";
}

export async function fetchLinkPreview(raw: string): Promise<LinkPreview> {
  const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const u = new URL(url);
  const fallback: LinkPreview = { url, title: u.hostname, description: "", image: "", siteName: u.hostname.replace(/^www\./, ""), favicon: `${u.origin}/favicon.ico` };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await net.fetch(url, {
      signal: ctrl.signal,
      headers: { "user-agent": "Mozilla/5.0 (compatible; EmberNotes/0.1; link preview)", accept: "text/html" },
    });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return fallback;
    const html = (await res.text()).slice(0, 600_000);
    const abs = (v: string) => {
      try {
        return v ? new URL(v, res.url || url).toString() : "";
      } catch {
        return "";
      }
    };
    const iconHref = html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*href=["']([^"']+)["']/i)?.[1] ?? "";
    return {
      url,
      title: meta(html, "og:title", "twitter:title") || decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "") || fallback.title,
      description: meta(html, "og:description", "twitter:description", "description").slice(0, 300),
      image: abs(meta(html, "og:image", "og:image:url", "twitter:image")),
      siteName: meta(html, "og:site_name") || fallback.siteName,
      favicon: abs(iconHref) || fallback.favicon,
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
