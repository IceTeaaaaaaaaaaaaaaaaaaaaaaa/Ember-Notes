// Editor schema: BlockNote defaults + Ember's custom blocks and [[wiki links]].
import { BlockNoteSchema, defaultBlockSpecs, defaultInlineContentSpecs, createCodeBlockSpec } from "@blocknote/core";
import { createReactBlockSpec, createReactInlineContentSpec } from "@blocknote/react";
import { codeBlockOptions } from "@blocknote/code-block";
import { SketchBlockView } from "./SketchBlock";
import { LinkCardView } from "./LinkCardBlock";
import { PdfBlockView } from "./PdfBlock";
import { AssetCardView, PaletteView, CalcTableView } from "./GameBlocks";

export const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));

export const SketchBlock = createReactBlockSpec(
  {
    type: "sketch",
    propSchema: { src: { default: "" }, caption: { default: "" } },
    content: "none",
  },
  { render: (p) => <SketchBlockView {...(p as unknown as Parameters<typeof SketchBlockView>[0])} /> },
);

export const LinkCardBlock = createReactBlockSpec(
  {
    type: "linkCard",
    propSchema: {
      url: { default: "" },
      title: { default: "" },
      description: { default: "" },
      image: { default: "" },
      siteName: { default: "" },
      favicon: { default: "" },
    },
    content: "none",
  },
  { render: (p) => <LinkCardView {...(p as unknown as Parameters<typeof LinkCardView>[0])} /> },
);

export const PdfBlock = createReactBlockSpec(
  {
    type: "pdf",
    propSchema: { url: { default: "" }, name: { default: "" }, height: { default: 640 } },
    content: "none",
  },
  { render: (p) => <PdfBlockView {...(p as unknown as Parameters<typeof PdfBlockView>[0])} /> },
);

export const AssetBlock = createReactBlockSpec(
  {
    type: "robloxAsset",
    propSchema: { assetId: { default: "" }, name: { default: "" }, assetType: { default: "" }, creator: { default: "" }, thumb: { default: "" }, note: { default: "" } },
    content: "none",
  },
  { render: (p) => <AssetCardView {...(p as unknown as Parameters<typeof AssetCardView>[0])} /> },
);

export const PaletteBlock = createReactBlockSpec(
  {
    type: "palette",
    propSchema: { title: { default: "" }, colors: { default: "[]" } },
    content: "none",
  },
  { render: (p) => <PaletteView {...(p as unknown as Parameters<typeof PaletteView>[0])} /> },
);

export const CalcBlock = createReactBlockSpec(
  {
    type: "calcTable",
    propSchema: { title: { default: "" }, data: { default: "" } },
    content: "none",
  },
  { render: (p) => <CalcTableView {...(p as unknown as Parameters<typeof CalcTableView>[0])} /> },
);

export const WikiLink = createReactInlineContentSpec(
  {
    type: "wikilink",
    propSchema: { target: { default: "" }, alias: { default: "" } },
    content: "none",
  },
  {
    render: ({ inlineContent }) => {
      const { target, alias } = inlineContent.props as { target: string; alias: string };
      return (
        <span
          className="wikilink"
          data-target={target}
          title={`Open ${target}`}
          onMouseDown={(e) => {
            e.preventDefault();
            emit("ember:open-link", target);
          }}
        >
          {alias || target}
        </span>
      );
    },
  },
);

export const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    codeBlock: createCodeBlockSpec(codeBlockOptions),
    sketch: SketchBlock(),
    linkCard: LinkCardBlock(),
    pdf: PdfBlock(),
    robloxAsset: AssetBlock(),
    palette: PaletteBlock(),
    calcTable: CalcBlock(),
  },
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    wikilink: WikiLink,
  },
});

export type EmberSchema = typeof schema;
export type EmberEditor = import("@blocknote/core").BlockNoteEditor<EmberSchema["blockSchema"], EmberSchema["inlineContentSchema"], EmberSchema["styleSchema"]>;
export type EmberBlock = import("@blocknote/core").Block<EmberSchema["blockSchema"], EmberSchema["inlineContentSchema"], EmberSchema["styleSchema"]>;
export type EmberPartialBlock = import("@blocknote/core").PartialBlock<EmberSchema["blockSchema"], EmberSchema["inlineContentSchema"], EmberSchema["styleSchema"]>;
