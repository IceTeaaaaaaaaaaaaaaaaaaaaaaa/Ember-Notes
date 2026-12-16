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
import { PenLine, Link2, FileText, Crop, FileSymlink, Plus } from "lucide-react";
import { schema, emit, EmberEditor, EmberPartialBlock } from "./schema";
import { api, vaultUrl, NoteMeta } from "../api";

const theme: Theme = {
  ...darkDefaultTheme,
  textColor: { ...darkDefaultTheme.textColor, primary: "#ecebe7", placeholder: "#5d5b58", menu: "#ecebe7", tooltip: "#ecebe7", hovered: "#ffffff", selected: "#1d1208", muted: "#85827d" },
  backgroundColor: {
    ...darkDefaultTheme.backgroundColor,
    editor: "transparent",
    menu: "rgba(40, 40, 46, 0.82)",
    tooltip: "rgba(30, 30, 34, 0.95)",
    hovered: "rgba(255, 255, 255, 0.07)",
    selected: "#ff9f0a",
    muted: "rgba(255,255,255,0.05)",
  },
  border: { color: "rgba(255, 255, 255, 0.08)", colorStrong: "rgba(255, 255, 255, 0.16)" },
  focusRing: { color: "rgba(255, 159, 10, 0.5)" },
  fontFamily: { default: '"Inter Variable", "Segoe UI Variable Text", system-ui, sans-serif' },
  radius: { small: "8px", medium: "12px", large: "16px" },
  shadow: { default: "0 20px 50px -10px rgba(0,0,0,0.6)", subtle: "0 4px 14px rgba(0,0,0,0.35)" },
  accent: { color: "#ff9f0a" },
} as Theme;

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

function slashItems(editor: EmberEditor): DefaultReactSuggestionItem[] {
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
  const defaults = getDefaultReactSlashMenuItems(editor as never);
  // Put Ember's media blocks right after the default media items.
  const lastMedia = defaults.map((d) => d.group).lastIndexOf("Media");
  return [...defaults.slice(0, lastMedia + 1), ...custom, ...defaults.slice(lastMedia + 1)];
}

interface Props {
  initialContent: EmberPartialBlock[] | undefined;
  notes: NoteMeta[];
  onChange: (editor: EmberEditor) => void;
  onReady: (editor: EmberEditor) => void;
}

export function Editor({ initialContent, notes, onChange, onReady }: Props) {
  const editor = useCreateBlockNote(
    {
      schema,
      initialContent: initialContent?.length ? (initialContent as never) : undefined,
      uploadFile,
      resolveFileUrl: async (u: string) => vaultUrl(u.replace(/#v\d+$/, "")) + (u.match(/#v\d+$/)?.[0].replace("#", "?") ?? ""),
      extensions: [syntaxHighlighter],
      tables: { splitCells: true, cellBackgroundColor: true, cellTextColor: true, headers: true },
      placeholders: { default: "Type / for blocks, [[ to link a note", emptyDocument: "Start writing…" },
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
      <SuggestionMenuController triggerCharacter="/" getItems={async (q) => filterSuggestionItems(slashItems(editor), q)} />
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
