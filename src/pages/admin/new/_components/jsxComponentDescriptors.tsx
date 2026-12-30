import type { JsxComponentDescriptor, JsxEditorProps } from "@mdxeditor/editor";
import { NestedLexicalEditor } from "@mdxeditor/editor";
import { ComponentProps, getAttrValue, type PropField } from "./ComponentProps";

type JsxNode = JsxEditorProps["mdastNode"];

function AlertBanner({ label, color }: { label: string; color: string }) {
  return (
    <div
      className="flex w-full justify-center py-6"
      style={{
        backgroundImage: `repeating-linear-gradient(120deg, ${color} 0, ${color} 30px, #374151 30px, #374151 60px)`,
      }}
      contentEditable={false}
    >
      <div className="flex items-center justify-center border-4 border-black bg-white px-4 py-2">
        <span className="text-xl font-medium text-black">{label}</span>
      </div>
    </div>
  );
}

const TOOLTIP_FIELDS: PropField[] = [
  { name: "main", label: "Text" },
  { name: "hover", label: "Hover", multiline: true },
  { name: "to", label: "Link", placeholder: "optional URL", optional: true },
];

function TooltipEditor({ mdastNode }: JsxEditorProps) {
  const main = getAttrValue(mdastNode.attributes, "main");
  return (
    <span className="inline-flex" contentEditable={false}>
      <ComponentProps mdastNode={mdastNode} fields={TOOLTIP_FIELDS}>
        <span
          role="button"
          className="cursor-pointer border-b-2 border-dotted border-fuchsia-700 dark:border-fuchsia-400"
        >
          {main || <span className="opacity-60">empty tooltip</span>}
        </span>
      </ComponentProps>
    </span>
  );
}

const YOUTUBE_FIELDS: PropField[] = [
  { name: "videoId", label: "ID", placeholder: "e.g. dQw4w9WgXcQ" },
  {
    name: "title",
    label: "Title",
    placeholder: "optional title",
    optional: true,
  },
];

function YouTubeEditor({ mdastNode }: JsxEditorProps) {
  const videoId = getAttrValue(mdastNode.attributes, "videoId");
  const title = getAttrValue(mdastNode.attributes, "title");

  function renderTrigger() {
    if (!videoId) {
      return (
        <span
          role="button"
          className="cursor-pointer border-b-2 border-dotted border-red-700 opacity-60"
        >
          empty video
        </span>
      );
    }
    return (
      <span
        role="button"
        className="inline-block cursor-pointer overflow-hidden rounded border-2 border-red-700"
      >
        <img
          src={`https://img.youtube.com/vi/${videoId}/hqdefault.jpg`}
          alt={title || "YouTube thumbnail"}
          className="!m-0 block w-[240px]"
        />
      </span>
    );
  }

  return (
    <div className="flex w-full justify-center py-2" contentEditable={false}>
      <ComponentProps mdastNode={mdastNode} fields={YOUTUBE_FIELDS}>
        {renderTrigger()}
      </ComponentProps>
    </div>
  );
}

const LINK_FIELDS: PropField[] = [{ name: "to", label: "URL" }];

function LinkEditor({ mdastNode }: JsxEditorProps) {
  return (
    <span className="rounded bg-orange-100 box-decoration-clone px-1 text-orange-700 dark:bg-orange-950 dark:text-orange-300">
      <NestedLexicalEditor<JsxNode>
        getContent={(node) => node.children as never}
        getUpdatedMdastNode={(node, children) =>
          ({ ...node, children }) as JsxNode
        }
        contentEditableProps={{
          className: "!inline !bg-transparent !p-0 [&>p]:!inline",
        }}
      />
      <span contentEditable={false}>
        <ComponentProps mdastNode={mdastNode} fields={LINK_FIELDS}>
          <span
            role="button"
            aria-label="Edit link URL"
            className="-my-2 -mr-1 cursor-pointer px-2 py-2"
          >
            ↗
          </span>
        </ComponentProps>
      </span>
    </span>
  );
}

const FOOTNOTE_FIELDS: PropField[] = [
  { name: "number", label: "Number", numeric: true },
];

function FootnoteEditor({ mdastNode }: JsxEditorProps) {
  return (
    <span contentEditable={false}>
      <ComponentProps mdastNode={mdastNode} fields={FOOTNOTE_FIELDS}>
        <sup
          role="button"
          className="cursor-pointer px-0.5 text-orange-600 dark:text-orange-400"
        >
          {getAttrValue(mdastNode.attributes, "number") || "?"}
        </sup>
      </ComponentProps>
    </span>
  );
}

/** Components without an editor stay in place and are saved untouched. */
function UnknownComponent({ mdastNode }: JsxEditorProps) {
  return (
    <span
      contentEditable={false}
      title="Switch to MDX to edit this component"
      className="rounded bg-stone-200 px-1.5 py-0.5 font-mono text-xs text-stone-700 dark:bg-stone-700 dark:text-stone-200"
    >
      {`<${mdastNode.name}>`}
    </span>
  );
}

function toProps(fields: PropField[]): JsxComponentDescriptor["props"] {
  return fields.map((field) => {
    let type: "string" | "expression" = "string";
    if (field.numeric) type = "expression";
    return { name: field.name, type, required: !field.optional };
  });
}

export const blogJsxComponentDescriptors: JsxComponentDescriptor[] = [
  {
    name: "Tooltip",
    kind: "text",
    source: "../../components/Tooltip.astro",
    defaultExport: true,
    props: toProps(TOOLTIP_FIELDS),
    hasChildren: false,
    Editor: TooltipEditor,
  },
  {
    name: "Link",
    kind: "text",
    source: "../../components/Link.tsx",
    defaultExport: true,
    props: toProps(LINK_FIELDS),
    hasChildren: true,
    Editor: LinkEditor,
  },
  {
    name: "FootnoteLink",
    kind: "text",
    source: "../../components/FootnoteLink.tsx",
    defaultExport: true,
    props: toProps(FOOTNOTE_FIELDS),
    hasChildren: false,
    Editor: FootnoteEditor,
  },
  {
    name: "FootnoteAnchor",
    kind: "text",
    source: "../../components/FootnoteAnchor.tsx",
    defaultExport: true,
    props: toProps(FOOTNOTE_FIELDS),
    hasChildren: false,
    Editor: FootnoteEditor,
  },
  {
    name: "NerdAlert",
    kind: "flow",
    source: "../../components/NerdAlert.tsx",
    defaultExport: true,
    props: [],
    hasChildren: false,
    Editor: () => <AlertBanner label="NERD ALERT" color="#facc15" />,
  },
  {
    name: "SpoilerAlert",
    kind: "flow",
    source: "../../components/SpoilerAlert.tsx",
    defaultExport: true,
    props: [],
    hasChildren: false,
    Editor: () => <AlertBanner label="SPOILER ALERT" color="#f97316" />,
  },
  {
    name: "YouTube",
    kind: "flow",
    source: "../../components/YouTube.tsx",
    defaultExport: true,
    props: toProps(YOUTUBE_FIELDS),
    hasChildren: false,
    Editor: YouTubeEditor,
  },
  {
    name: "*",
    kind: "text",
    props: [],
    hasChildren: false,
    Editor: UnknownComponent,
  },
];
