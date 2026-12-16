// Editor schema: BlockNote defaults + Ember's custom blocks and [[wiki links]].
import { BlockNoteSchema, defaultBlockSpecs, defaultInlineContentSpecs, createCodeBlockSpec } from "@blocknote/core";
import { createReactBlockSpec, createReactInlineContentSpec } from "@blocknote/react";
import { codeBlockOptions } from "@blocknote/code-block";
import { SketchBlockView } from "./SketchBlock";
import { LinkCardView } from "./LinkCardBlock";
import { PdfBlockView } from "./PdfBlock";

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
