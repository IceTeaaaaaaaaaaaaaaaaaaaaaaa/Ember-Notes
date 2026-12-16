// Link card: paste a URL, Ember fetches its title, description and preview image.
import { useState } from "react";
import { Link2, RefreshCw, Globe } from "lucide-react";
import { api } from "../api";

interface P {
  url: string;
  title: string;
  description: string;
  image: string;
  siteName: string;
  favicon: string;
}
interface Props {
  block: { id: string; props: P };
  editor: { updateBlock: (id: string, u: unknown) => void; isEditable: boolean };
}

export function LinkCardView({ block, editor }: Props) {
  const p = block.props;
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [imgOk, setImgOk] = useState(true);

  const load = async (url: string) => {
    if (!url.trim()) return;
    setLoading(true);
    try {
      const prev = await api.linkPreview(url.trim());
      setImgOk(true);
      editor.updateBlock(block.id, { props: prev });
    } finally {
      setLoading(false);
    }
  };

  if (!p.url) {
    return (
      <div className="ember-linkcard empty" contentEditable={false}>
        <Link2 size={17} />
        <input
          className="lc-input"
          placeholder="Paste a link and press Enter…"
          value={value}
          autoFocus
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
              e.preventDefault();
              void load(value);
            }
          }}
          onPaste={(e) => e.stopPropagation()}
        />
        {loading && <RefreshCw size={15} className="spin" />}
      </div>
    );
  }

  let host = p.siteName;
  try {
    host ||= new URL(p.url).hostname;
  } catch {
    /* keep */
  }

  return (
    <div className="ember-linkcard" contentEditable={false}>
      <a
        href={p.url}
        onClick={(e) => {
          e.preventDefault();
          void api.openExternal(p.url);
        }}
      >
        <div className="lc-text">
          <div className="lc-title">{p.title || p.url}</div>
          {p.description && <div className="lc-desc">{p.description}</div>}
          <div className="lc-site">
            {p.favicon ? <img src={p.favicon} alt="" onError={(e) => ((e.target as HTMLImageElement).style.display = "none")} /> : <Globe size={12} />}
            {host}
          </div>
        </div>
        {p.image && imgOk && (
          <div className="lc-thumb">
            <img src={p.image} alt="" onError={() => setImgOk(false)} />
          </div>
        )}
      </a>
      {editor.isEditable && (
        <button className="icon-btn sm lc-refresh" title="Refresh preview" onClick={() => load(p.url)}>
          <RefreshCw size={13} className={loading ? "spin" : ""} />
        </button>
      )}
    </div>
  );
}
