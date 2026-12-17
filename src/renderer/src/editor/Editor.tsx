import { useEffect, useMemo } from "react";
import { BlockNoteEditor, filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from "@blocknote/core";
import {
  useCreateBlockNote,
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  FormattingToolbarController,
  FormattingToolbar,
  getFormattingToolbarItems,
  useBlockNoteEditor,
  useComponentsContext,
  useSelectedBlocks,
  DefaultReactSuggestionItem,
} from "@blocknote/react";
import { BlockNoteView, Theme, darkDefaultTheme } from "@blocknote/mantine";
import { syntaxHighlighter } from "@blocknote/code-block";
import { PenLine, Link2, FileText, Crop, FileSymlink, Plus, LayoutTemplate, CalendarClock, AlarmClock, Box, Palette, FunctionSquare } from "lucide-react";
import { useStore } from "../store";
import { isoDate } from "../../../core/templates";
import { DEFAULT_CALC } from "./GameBlocks";
import { schema, emit, EmberEditor, EmberPartialBlock } from "./schema";
import { api, vaultUrl, NoteMeta } from "../api";

// Every color is a CSS variable, so the editor follows light/dark mode and the accent setting.
const vars = {
  ...darkDefaultTheme,
  textColor: { ...darkDefaultTheme.textColor, primary: "var(--text)", placeholder: "rgba(var(--label), 0.3)", menu: "var(--text)", tooltip: "var(--text)", hovered: "var(--text)", selected: "var(--accent-ink)", muted: "rgba(var(--label), 0.55)" },
  backgroundColor: {
    ...darkDefaultTheme.backgroundColor,
    editor: "transparent",
    menu: "rgb(var(--g-40-40-46))",
    tooltip: "rgb(var(--g-30-30-34))",
    hovered: "rgba(var(--fg), 0.07)",
    selected: "var(--accent)",
    muted: "rgba(var(--fg), 0.05)",
  },
  border: { color: "rgba(var(--fg), 0.08)", colorStrong: "rgba(var(--fg), 0.16)" },
  focusRing: { color: "rgba(var(--accent-rgb), 0.5)" },
  fontFamily: { default: 'var(--font)' },
  radius: { small: "8px", medium: "12px", large: "16px" },
  shadow: { default: "0 20px 50px -10px rgba(0,0,0,0.35)", subtle: "0 4px 14px rgba(0,0,0,0.2)" },
  accent: { color: "var(--accent)" },
} as Theme;
const theme = { light: vars, dark: vars };

async function uploadFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let name = file.name;
  if (!name || /^image\.(png|jpe?g|gif|webp)$/i.test(name)) {
    const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg");
    name = `pasted-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.${ext}`;
  }
  return api.saveAttachment(name, bytes);
}

function EditImageButton() {
  const editor = useBlockNoteEditor(schema);
  const Components = useComponentsContext()!;
  const blocks = useSelectedBlocks(editor);
  const b = blocks[0];
  if (blocks.length !== 1 || b.type !== "image" || !(b.props as { url: string }).url) return null;
  const url = (b.props as { url: string }).url;
  return (
    <Components.FormattingToolbar.Button
      mainTooltip="Crop, resize, annotate and tag"
      icon={<Crop size={15} />}
      label="Edit image"
      onClick={() => emit("ember:edit-image", { blockId: b.id, url })}
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 550 }}>
        <Crop size={15} /> Edit
      </span>
    </Components.FormattingToolbar.Button>
  );
}

type Asker = { prompt: (title: string, opts?: { message?: string; value?: string; placeholder?: string; confirmLabel?: string; inputType?: string }) => Promise<string | null>; openTemplates: (mode: "insert") => void };

/** Puts "📅 date" (and "⏰ time") on the current line, turning it into a checklist item. */
async function addDue(editor: EmberEditor, ask: Asker, withTime: boolean) {
  const block = editor.getTextCursorPosition().block;
  const v = await ask.prompt(withTime ? "Remind me" : "Due date", {
    message: withTime ? "Ember shows a notification at this time." : "Shows in the Calendar; you get a notification that morning.",
    value: withTime ? `${isoDate()}T09:00` : isoDate(),
    inputType: withTime ? "datetime-local" : "date",
    confirmLabel: "Set",
  });
  if (!v) return;
  const [date, time] = v.split("T");
  const text = ` 📅 ${date}${time ? ` ⏰ ${time.slice(0, 5)}` : ""}`;
  if (block.type === "paragraph" || block.type === "bulletListItem" || block.type === "numberedListItem") editor.updateBlock(block, { type: "checkListItem" } as never);
  editor.focus();
  editor.setTextCursorPosition(block, "end");
  editor.insertInlineContent([text] as never);
}

function slashItems(editor: EmberEditor, ask: Asker): DefaultReactSuggestionItem[] {
  const custom: DefaultReactSuggestionItem[] = [
    {
      title: "Sketch",
      subtext: "Draw by hand",
      aliases: ["draw", "drawing", "whiteboard", "pen", "sketch"],
      group: "Media",
      icon: <PenLine size={18} />,
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor as never, { type: "sketch" } as never),
    },
    {
      title: "Link card",
      subtext: "Rich preview of a web page",
      aliases: ["bookmark", "url", "web", "embed", "link"],
      group: "Media",
      icon: <Link2 size={18} />,
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor as never, { type: "linkCard" } as never),
    },
    {
      title: "PDF",
      subtext: "Embed a readable PDF",
      aliases: ["pdf", "document"],
      group: "Media",
      icon: <FileText size={18} />,
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor as never, { type: "pdf" } as never),
    },
  ];
  const planning: DefaultReactSuggestionItem[] = [
    {
      title: "Template",
      subtext: "Insert a template here",
      aliases: ["template", "tpl", "snippet"],
      group: "Planning",
      icon: <LayoutTemplate size={18} />,
      onItemClick: () => ask.openTemplates("insert"),
    },
    {
      title: "Due date",
      subtext: "Checklist item with a date",
      aliases: ["due", "date", "deadline", "todo"],
      group: "Planning",
      icon: <CalendarClock size={18} />,
      onItemClick: () => void addDue(editor, ask, false),
    },
    {
      title: "Reminder",
      subtext: "Get a notification at a time",
      aliases: ["remind", "reminder", "alarm", "notify"],
      group: "Planning",
      icon: <AlarmClock size={18} />,
      onItemClick: () => void addDue(editor, ask, true),
    },
  ];
  const gamedev: DefaultReactSuggestionItem[] = [
    {
      title: "Roblox asset",
      subtext: "Card for an asset ID or Creator Store link",
      aliases: ["roblox", "asset", "rbxassetid", "mesh", "sound", "decal", "animation"],
      group: "Game dev",
      icon: <Box size={18} />,
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor as never, { type: "robloxAsset" } as never),
    },
    {
      title: "Color palette",
      subtext: "Swatches with hex and Color3 values",
      aliases: ["palette", "colors", "colours", "swatch", "color3"],
      group: "Game dev",
      icon: <Palette size={18} />,
      onItemClick: () =>
        insertOrUpdateBlockForSlashMenu(editor as never, {
          type: "palette",
          props: { title: "Palette", colors: JSON.stringify([{ hex: "#ff9f0a", name: "Primary" }, { hex: "#1c1c1e", name: "Background" }, { hex: "#f5f5f7", name: "Text" }]) },
        } as never),
    },
    {
      title: "Balance table",
      subtext: "Numbers with formulas; export to Luau",
      aliases: ["balance", "calc", "formula", "stats", "spreadsheet", "economy", "dps", "luau"],
      group: "Game dev",
      icon: <FunctionSquare size={18} />,
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor as never, { type: "calcTable", props: { title: "Weapons", data: JSON.stringify(DEFAULT_CALC) } } as never),
    },
  ];
  const defaults = getDefaultReactSlashMenuItems(editor as never);
  // Put Ember's media blocks right after the default media items.
  const lastMedia = defaults.map((d) => d.group).lastIndexOf("Media");
  return [...defaults.slice(0, lastMedia + 1), ...custom, ...defaults.slice(lastMedia + 1), ...planning, ...gamedev];
}

interface Props {
  initialContent: EmberPartialBlock[] | undefined;
  notes: NoteMeta[];
  onChange: (editor: EmberEditor) => void;
  onReady: (editor: EmberEditor) => void;
}

const ASSET_RE = /^\s*(?:rbxassetid:\/\/\d{4,}|https?:\/\/(?:www\.|create\.)?roblox\.com\/(?:[a-z]{2}\/)?(?:store\/asset|library|catalog|marketplace\/asset)\/\d{4,}\S*)\s*$/i;

export function Editor({ initialContent, notes, onChange, onReady }: Props) {
  const s = useStore();
  const editor = useCreateBlockNote(
    {
      schema,
      initialContent: initialContent?.length ? (initialContent as never) : undefined,
      uploadFile,
      resolveFileUrl: async (u: string) => vaultUrl(u.replace(/#v\d+$/, "")) + (u.match(/#v\d+$/)?.[0].replace("#", "?") ?? ""),
      extensions: [syntaxHighlighter],
      tables: { splitCells: true, cellBackgroundColor: true, cellTextColor: true, headers: true },
      placeholders: { default: "Type / for blocks, [[ to link a note", emptyDocument: "Start writing…" },
      // A pasted Roblox asset link or rbxassetid:// becomes an asset card.
      pasteHandler: ({ event, editor: ed, defaultPasteHandler }) => {
        const text = event.clipboardData?.getData("text/plain") ?? "";
        const m = text.match(ASSET_RE);
        if (!m) return defaultPasteHandler();
        const id = text.match(/(\d{4,})/)![1];
        const cur = ed.getTextCursorPosition().block;
        const empty = Array.isArray(cur.content) && cur.content.length === 0;
        const block = { type: "robloxAsset", props: { assetId: id } } as never;
        if (empty) ed.replaceBlocks([cur], [block]);
        else ed.insertBlocks([block], cur, "after");
        return true;
      },
    },
    [],
  ) as unknown as EmberEditor;

  useEffect(() => {
    onReady(editor);
    // Image editor finished: point the block at the new/updated file.
    const onSaved = (e: Event) => {
      const { blockId, url } = (e as CustomEvent).detail as { blockId: string; url: string };
      if (editor.getBlock(blockId)) editor.updateBlock(blockId, { props: { url } } as never);
    };
    window.addEventListener("ember:image-saved", onSaved);
    return () => window.removeEventListener("ember:image-saved", onSaved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  const noteTitles = useMemo(() => notes.map((n) => n.title), [notes]);

  return (
    <BlockNoteView editor={editor as unknown as BlockNoteEditor} theme={theme} slashMenu={false} formattingToolbar={false} onChange={() => onChange(editor)} className="ember-editor">
      <SuggestionMenuController triggerCharacter="/" getItems={async (q) => filterSuggestionItems(slashItems(editor, s), q)} />
      <SuggestionMenuController
        triggerCharacter="[["
        getItems={async (q) => {
          const query = q.replace(/\]+$/, "").trim();
          const ql = query.toLowerCase();
          const matches = noteTitles
            .filter((t) => t.toLowerCase().includes(ql))
            .sort((a, b) => (a.toLowerCase().startsWith(ql) ? 0 : 1) - (b.toLowerCase().startsWith(ql) ? 0 : 1) || a.localeCompare(b))
            .slice(0, 8);
          const items: DefaultReactSuggestionItem[] = matches.map((t) => ({
            title: t,
            group: "Link to note",
            icon: <FileSymlink size={16} />,
            onItemClick: () => editor.insertInlineContent([{ type: "wikilink", props: { target: t, alias: "" } } as never, " "]),
          }));
          if (query && !noteTitles.some((t) => t.toLowerCase() === ql)) {
            items.push({
              title: `New note “${query}”`,
              group: "Link to note",
              icon: <Plus size={16} />,
              onItemClick: () => editor.insertInlineContent([{ type: "wikilink", props: { target: query, alias: "" } } as never, " "]),
            });
          }
          return items;
        }}
      />
      <FormattingToolbarController
        formattingToolbar={() => (
          <FormattingToolbar>
            {getFormattingToolbarItems()}
            <EditImageButton key="ember-edit-image" />
          </FormattingToolbar>
        )}
      />
    </BlockNoteView>
  );
}

// A detached editor used only for Markdown conversion (never mounted).
let converter: EmberEditor | null = null;
export function getConverter(): EmberEditor {
  converter ??= BlockNoteEditor.create({ schema }) as unknown as EmberEditor;
  return converter;
}
