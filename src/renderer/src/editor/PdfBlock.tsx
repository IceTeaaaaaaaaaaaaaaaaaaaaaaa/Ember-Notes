// PDF block: an inline, scrollable PDF viewer for a file in attachments/.
import { useRef, useState } from "react";
import { FileText, Upload, FolderOpen, ChevronsUpDown } from "lucide-react";
import { api, vaultUrl } from "../api";

interface Props {
  block: { id: string; props: { url: string; name: string; height: number } };
  editor: { updateBlock: (id: string, u: unknown) => void; isEditable: boolean };
}

export function PdfBlockView({ block, editor }: Props) {
  const { url, name, height } = block.props;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const p = await api.saveAttachment(f.name, new Uint8Array(await f.arrayBuffer()));
      editor.updateBlock(block.id, { props: { url: p, name: f.name } });
    } finally {
      setBusy(false);
    }
  };

  if (!url) {
    return (
      <div className="ember-pdf empty" contentEditable={false} onClick={() => input.current?.click()}>
        <Upload size={17} />
        {busy ? "Adding PDF…" : "Choose a PDF to embed"}
        <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>
    );
  }

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = height;
    const frame = (e.currentTarget.parentElement as HTMLElement).querySelector("iframe")!;
    frame.style.pointerEvents = "none";
    const onMove = (ev: PointerEvent) => (frame.style.height = `${Math.max(240, startH + ev.clientY - startY)}px`);
    const onUp = (ev: PointerEvent) => {
      frame.style.pointerEvents = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      editor.updateBlock(block.id, { props: { height: Math.round(Math.max(240, startH + ev.clientY - startY)) } });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div className="ember-pdf" contentEditable={false}>
      <div className="pdf-head">
        <FileText size={15} />
        <span className="label">{name || url.split("/").pop()}</span>
        <button className="icon-btn sm" title="Show in folder" onClick={() => api.showFile(url)}>
          <FolderOpen size={14} />
        </button>
      </div>
      <iframe src={vaultUrl(url)} style={{ height }} title={name} />
      {editor.isEditable && (
        <div className="pdf-resize" onPointerDown={startResize} title="Drag to resize">
          <ChevronsUpDown size={13} />
        </div>
      )}
    </div>
  );
}
