// Blocks for game development: Roblox asset cards, color palettes and balance tables.
import { useEffect, useMemo, useState } from "react";
import { Box, Copy, ExternalLink, RefreshCw, Music, Image as ImageIcon, Clapperboard, Plus, Trash2, FunctionSquare, Code2, X, Palette } from "lucide-react";
import { api } from "../api";
import { CalcData, computeTable, toLuau, toMarkdownTable, colKey } from "./formula";

interface BlockProps<P> {
  block: { id: string; props: P };
  editor: { updateBlock: (id: string, u: unknown) => void; isEditable: boolean };
}

const stop = {
  onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  onPaste: (e: React.ClipboardEvent) => e.stopPropagation(),
  onCopy: (e: React.ClipboardEvent) => e.stopPropagation(),
  onCut: (e: React.ClipboardEvent) => e.stopPropagation(),
};

const toast = (text: string) => window.dispatchEvent(new CustomEvent("ember:toast", { detail: { text, icon: "ok" } }));
const copy = (text: string, what: string) => {
  void navigator.clipboard.writeText(text);
  toast(`Copied ${what}`);
};

// ---------------- Roblox asset card ----------------

export interface AssetProps {
  assetId: string;
  name: string;
  assetType: string;
  creator: string;
  thumb: string;
  note: string;
}

export function AssetCardView({ block, editor }: BlockProps<AssetProps>) {
  const p = block.props;
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const load = async (raw: string) => {
    if (!raw.trim()) return;
    setLoading(true);
    setErr("");
    try {
      const a = await api.robloxAsset(raw.trim());
      editor.updateBlock(block.id, { props: { assetId: a.id, name: a.name, assetType: a.type, creator: a.creator, thumb: a.thumb } });
      if (!a.name) setErr("Roblox didn't return details for this ID. It may be private or deleted; the ID is saved anyway.");
    } catch (e) {
      setErr(String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    } finally {
      setLoading(false);
    }
  };

  // Pasted IDs arrive with only assetId set: fetch the details once.
  useEffect(() => {
    if (p.assetId && !p.name && !p.thumb) void load(p.assetId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.assetId]);

  if (!p.assetId) {
    return (
      <div className="ember-asset empty" contentEditable={false}>
        <Box size={17} />
        <input
          className="lc-input"
          placeholder="Paste a Roblox asset ID, rbxassetid:// or Creator Store link…"
          value={value}
          autoFocus
          onChange={(e) => setValue(e.target.value)}
          {...stop}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
              e.preventDefault();
              void load(value);
            }
          }}
        />
        {loading && <RefreshCw size={15} className="spin" />}
        {err && <span className="asset-err">{err}</span>}
      </div>
    );
  }

  const Icon = /audio/i.test(p.assetType) ? Music : /animation|emote/i.test(p.assetType) ? Clapperboard : /image|decal/i.test(p.assetType) ? ImageIcon : Box;
  const rbx = `rbxassetid://${p.assetId}`;
  const store = `https://create.roblox.com/store/asset/${p.assetId}`;
  return (
    <div className="ember-asset" contentEditable={false}>
      <div className="asset-thumb">{p.thumb ? <img src={p.thumb} alt="" /> : <Icon size={28} />}</div>
      <div className="asset-info">
        <div className="asset-name">{p.name || `Asset ${p.assetId}`}</div>
        <div className="asset-meta">
          <span className="asset-type">
            <Icon size={12} /> {p.assetType || "Asset"}
          </span>
          {p.creator && <span>by {p.creator}</span>}
        </div>
        <button className="asset-id" title="Copy" onClick={() => copy(rbx, rbx)}>
          {rbx} <Copy size={11} />
        </button>
        <input
          className="asset-note"
          placeholder="Where is it used? (e.g. Sword swing SFX)"
          defaultValue={p.note}
          {...stop}
          onBlur={(e) => e.target.value !== p.note && editor.updateBlock(block.id, { props: { note: e.target.value } })}
          readOnly={!editor.isEditable}
        />
        {err && <span className="asset-err">{err}</span>}
      </div>
      <div className="asset-actions">
        <button className="icon-btn sm" title="Copy the ID number" onClick={() => copy(p.assetId, p.assetId)}>
          <Copy size={13} />
        </button>
        <button className="icon-btn sm" title="Open in the Creator Store" onClick={() => api.openExternal(store)}>
          <ExternalLink size={13} />
        </button>
        <button className="icon-btn sm" title="Refresh details" onClick={() => load(p.assetId)}>
          <RefreshCw size={13} className={loading ? "spin" : ""} />
        </button>
      </div>
    </div>
  );
}

// ---------------- Color palette ----------------

export interface PaletteProps {
  title: string;
  colors: string; // JSON [{hex, name}]
}
type Swatch = { hex: string; name: string };

const rgb = (hex: string) => {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
};
const color3 = (hex: string) => `Color3.fromRGB(${rgb(hex).join(", ")})`;
const lum = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

export function parseSwatches(json: string): Swatch[] {
  try {
    const v = JSON.parse(json || "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.hex === "string") : [];
  } catch {
    return [];
  }
}

export function PaletteView({ block, editor }: BlockProps<PaletteProps>) {
  const colors = useMemo(() => parseSwatches(block.props.colors), [block.props.colors]);
  const save = (next: Swatch[]) => editor.updateBlock(block.id, { props: { colors: JSON.stringify(next) } });
  const [adding, setAdding] = useState("#ff9f0a");

  const luau = () =>
    `local Palette = {\n${colors.map((c, i) => `\t${(c.name || `Color${i + 1}`).replace(/[^\p{L}\p{N}_]/gu, "") || `Color${i + 1}`} = ${color3(c.hex)},`).join("\n")}\n}\n\nreturn Palette`;

  return (
    <div className="ember-palette" contentEditable={false}>
      <div className="pal-head">
        <Palette size={14} />
        <input
          className="pal-title"
          defaultValue={block.props.title}
          placeholder="Palette name"
          {...stop}
          readOnly={!editor.isEditable}
          onBlur={(e) => e.target.value !== block.props.title && editor.updateBlock(block.id, { props: { title: e.target.value } })}
        />
        <span className="spacer" />
        {colors.length > 0 && (
          <button className="text-btn" onClick={() => copy(luau(), "the palette as a Luau table")}>
            <Code2 size={13} /> Copy as Luau
          </button>
        )}
      </div>
      <div className="pal-swatches">
        {colors.map((c, i) => (
          <div key={i} className="pal-swatch">
            <label className="pal-color" style={{ background: c.hex, color: lum(c.hex) > 0.6 ? "#000" : "#fff" }} title="Change color">
              <input
                type="color"
                value={c.hex}
                disabled={!editor.isEditable}
                onChange={(e) => save(colors.map((x, j) => (j === i ? { ...x, hex: e.target.value } : x)))}
              />
              {editor.isEditable && (
                <button
                  className="pal-del"
                  title="Remove"
                  onClick={(e) => {
                    e.preventDefault();
                    save(colors.filter((_, j) => j !== i));
                  }}
                >
                  <X size={11} />
                </button>
              )}
            </label>
            <input
              className="pal-name"
              defaultValue={c.name}
              placeholder="Name"
              {...stop}
              readOnly={!editor.isEditable}
              onBlur={(e) => e.target.value !== c.name && save(colors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
            />
            <button className="pal-code" title="Copy hex" onClick={() => copy(c.hex.toUpperCase(), c.hex.toUpperCase())}>
              {c.hex.toUpperCase()}
            </button>
            <button className="pal-code" title="Copy Color3" onClick={() => copy(color3(c.hex), color3(c.hex))}>
              RGB {rgb(c.hex).join(", ")}
            </button>
          </div>
        ))}
        {editor.isEditable && (
          <div className="pal-swatch add">
            <label className="pal-color pal-new" title="Pick a color">
              <input type="color" value={adding} onChange={(e) => setAdding(e.target.value)} />
              <span style={{ background: adding }} />
            </label>
            <button className="text-btn" onClick={() => save([...colors, { hex: adding, name: "" }])}>
              <Plus size={13} /> Add color
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function paletteFallback(p: PaletteProps) {
  const list = parseSwatches(p.colors)
    .map((c) => `${c.hex.toUpperCase()}${c.name ? ` ${c.name}` : ""}`)
    .join(" · ");
  return `🎨 **${p.title || "Palette"}:** ${list || "(empty)"}`;
}

// ---------------- Balance table ----------------

export interface CalcProps {
  title: string;
  data: string; // JSON CalcData
}

export const DEFAULT_CALC: CalcData = {
  columns: [{ name: "Weapon" }, { name: "Damage" }, { name: "Fire Rate" }, { name: "DPS", formula: "Damage * [Fire Rate]" }, { name: "Price" }, { name: "DPS per 100 Robux", formula: "round(DPS / Price * 100, 1)" }],
  rows: [
    ["Pistol", "12", "3", "", "0", ""],
    ["Rifle", "18", "6", "", "199", ""],
    ["Sniper", "90", "0.8", "", "349", ""],
  ],
};

export function parseCalc(json: string): CalcData {
  try {
    const d = JSON.parse(json);
    if (Array.isArray(d.columns) && Array.isArray(d.rows)) return d;
  } catch {
    /* fall through */
  }
  return DEFAULT_CALC;
}

const fmt = (v: string | number) => (typeof v === "number" ? (Number.isFinite(v) ? v.toLocaleString(undefined, { maximumFractionDigits: 4 }) : "∞") : v);

export function CalcTableView({ block, editor }: BlockProps<CalcProps>) {
  const data = useMemo(() => parseCalc(block.props.data), [block.props.data]);
  const { values, errors } = useMemo(() => computeTable(data), [data]);
  const [editCol, setEditCol] = useState<number | null>(null);
  const save = (d: CalcData) => editor.updateBlock(block.id, { props: { data: JSON.stringify(d) } });
  const ro = !editor.isEditable;

  const setCell = (r: number, c: number, v: string) => {
    if ((data.rows[r]?.[c] ?? "") === v) return;
    save({ ...data, rows: data.rows.map((row, i) => (i === r ? data.columns.map((_, j) => (j === c ? v : (row[j] ?? ""))) : row)) });
  };
  const setCol = (c: number, patch: Partial<CalcData["columns"][number]>) => save({ ...data, columns: data.columns.map((col, j) => (j === c ? { ...col, ...patch } : col)) });
  const addRow = () => save({ ...data, rows: [...data.rows, data.columns.map(() => "")] });
  const delRow = (r: number) => save({ ...data, rows: data.rows.filter((_, i) => i !== r) });
  const addCol = (formula: boolean) => {
    const name = formula ? `Result ${data.columns.filter((c) => c.formula).length + 1}` : `Column ${data.columns.length + 1}`;
    const first = data.columns.find((c, i) => i > 0 && !c.formula);
    save({
      columns: [...data.columns, formula ? { name, formula: first ? `[${first.name}] * 2` : "1" } : { name }],
      rows: data.rows.map((r) => [...r, ""]),
    });
    setEditCol(data.columns.length);
  };
  const delCol = (c: number) => {
    if (data.columns.length <= 1) return;
    save({ columns: data.columns.filter((_, j) => j !== c), rows: data.rows.map((r) => r.filter((_, j) => j !== c)) });
    setEditCol(null);
  };
  const keys = data.columns.map((c) => colKey(c.name));

  return (
    <div className="ember-calc" contentEditable={false}>
      <div className="calc-head">
        <FunctionSquare size={14} />
        <input
          className="pal-title"
          defaultValue={block.props.title}
          placeholder="Table name (used for the Luau export)"
          {...stop}
          readOnly={ro}
          onBlur={(e) => e.target.value !== block.props.title && editor.updateBlock(block.id, { props: { title: e.target.value } })}
        />
        <span className="spacer" />
        <button className="text-btn" title="Copy a ModuleScript that returns this table" onClick={() => copy(toLuau(data, block.props.title || "Data"), "the table as a Luau module")}>
          <Code2 size={13} /> Copy as Luau
        </button>
        <button className="text-btn" onClick={() => copy(toMarkdownTable(data), "the table as Markdown")}>
          <Copy size={13} /> Markdown
        </button>
      </div>
      <div className="calc-scroll">
        <table>
          <thead>
            <tr>
              {data.columns.map((c, i) => (
                <th key={i} className={c.formula ? "f" : ""} onClick={() => !ro && setEditCol(editCol === i ? null : i)} title={c.formula ? `= ${c.formula}` : "Click to rename"}>
                  {c.formula && <FunctionSquare size={12} />} {c.name}
                </th>
              ))}
              {!ro && <th className="calc-addcol" />}
            </tr>
          </thead>
          <tbody>
            {values.map((row, r) => (
              <tr key={r}>
                {data.columns.map((c, i) =>
                  c.formula ? (
                    <td key={i} className={`f ${errors[r][i] ? "err" : ""}`} title={errors[r][i] ?? `= ${c.formula}`}>
                      {errors[r][i] ? "⚠" : fmt(row[i])}
                    </td>
                  ) : (
                    <td key={i} className={typeof row[i] === "number" ? "n" : ""}>
                      <input key={`${r}:${i}:${data.rows[r]?.[i] ?? ""}`} defaultValue={data.rows[r]?.[i] ?? ""} readOnly={ro} {...stop} onBlur={(e) => setCell(r, i, e.target.value)} onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      }} />
                    </td>
                  ),
                )}
                {!ro && (
                  <td className="calc-rowdel">
                    <button className="icon-btn sm" title="Delete row" onClick={() => delRow(r)}>
                      <Trash2 size={12} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!ro && (
        <div className="calc-foot">
          <button className="text-btn" onClick={addRow}>
            <Plus size={13} /> Row
          </button>
          <button className="text-btn" onClick={() => addCol(false)}>
            <Plus size={13} /> Value column
          </button>
          <button className="text-btn" onClick={() => addCol(true)}>
            <FunctionSquare size={13} /> Formula column
          </button>
        </div>
      )}
      {editCol !== null && data.columns[editCol] && !ro && (
        <div className="calc-edit">
          <label>
            Name
            <input key={`n${editCol}`} defaultValue={data.columns[editCol].name} {...stop} onBlur={(e) => e.target.value.trim() && setCol(editCol, { name: e.target.value.trim() })} />
          </label>
          {data.columns[editCol].formula !== undefined ? (
            <label className="grow">
              Formula
              <input
                key={`f${editCol}`}
                className="mono"
                defaultValue={data.columns[editCol].formula}
                {...stop}
                onBlur={(e) => setCol(editCol, { formula: e.target.value })}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
              />
              <small>
                Use column names ({keys.slice(0, 4).join(", ")}…) or [Name With Spaces]. + − × ÷ ^, round(x, digits), min, max, floor, ceil, if(a &gt; b, x, y).
              </small>
            </label>
          ) : (
            <button className="text-btn" onClick={() => setCol(editCol, { formula: "0" })}>
              <FunctionSquare size={13} /> Make it a formula
            </button>
          )}
          {editCol > 0 && (
            <button className="text-btn danger" onClick={() => delCol(editCol)}>
              <Trash2 size={13} /> Delete column
            </button>
          )}
          <button className="icon-btn sm" onClick={() => setEditCol(null)} title="Done">
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
