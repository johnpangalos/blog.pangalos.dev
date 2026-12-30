import { getBlocks, hasText, isProse } from "../../../../lib/editor/blocks";
import {
  caretAt,
  deleteRange,
  findText,
  insertBlock,
  insertInline,
  removeBlock,
  type Doc,
  type Edit,
} from "../../../../lib/editor/commands";
import {
  COMPONENTS,
  getFields,
  getImport,
  getValues,
  insertComponent,
  setValues,
  writeComponent,
  writeImage,
  writeLink,
  type Field,
} from "../../../../lib/editor/components";
import {
  endOf,
  isJsx,
  parsePost,
  startOf,
  type MdxNode,
} from "../../../../lib/editor/mdx";
import type { EditorStore } from "../../../../lib/editor/store";
import type { PopoverRequest } from "./FieldsPopover";

function getProblem(source: string): string | null {
  try {
    parsePost(source);
    return null;
  } catch (error) {
    return `Not valid: ${(error as Error).message}`;
  }
}

/** Edit something that is in the post. */
export function requestEdit(
  store: EditorStore,
  node: MdxNode,
  title: string,
  anchor: Element,
): PopoverRequest {
  const { source } = store.getState();
  const from = startOf(node);
  const to = endOf(node);

  return {
    title,
    anchor,
    fields: getFields(node),
    values: getValues(source, node),
    onSave: (values) => {
      const next = setValues(source, node, values);
      const problem = getProblem(next);
      if (problem) return problem;
      const end = to + next.length - source.length;
      store.apply({ source: next, selection: caretAt(findText(next, end)) });
      return null;
    },
    onRemove: () => {
      const doc = store.getState();
      const block = doc.blocks.find((b) => b.from <= from && b.to >= to);
      if (!block) return;
      if (!hasText(block)) {
        store.apply(removeBlock(doc, block));
        return;
      }
      const token = block.tokens.findLast(
        (t) => t.node && startOf(t.node) === from && t.role === "atom",
      );
      if (token) store.apply(deleteRange(doc, block, token.from, token.to));
    },
  };
}

interface Target {
  doc: Doc;
  from: number;
  to: number;
  /** The selected text, when it is only text. */
  text: string;
}

/** Where to put something that goes in a text: a new one if need be. */
export function getTarget(store: EditorStore): Target {
  const doc = store.getState();
  const block = store.getBlock();
  if (!block || !doc.selection || !(isProse(block) || block.kind === "cell")) {
    const edit = insertBlock(doc, block, "", 0);
    const { head } = edit.selection;
    const blocks = getBlocks(edit.source, head);
    return {
      doc: { source: edit.source, blocks },
      from: head,
      to: head,
      text: "",
    };
  }
  const { anchor, head } = doc.selection;
  let from = Math.min(anchor, head);
  const to = Math.max(anchor, head);
  const covered = block.tokens.filter((t) => t.from < to && t.to > from);
  const isPlain = covered.every(
    ({ role }) => role === "text" || role === "soft",
  );
  // Replacing formatted text could cut a pair of tags in half.
  if (!isPlain) from = to;
  return { doc, from, to, text: doc.source.slice(from, to) };
}

/** The link that the cursor is in. */
export function findLink(store: EditorStore): MdxNode | null {
  const { selection } = store.getState();
  const block = store.getBlock();
  if (!selection || !block) return null;
  for (const { node, side } of block.tokens) {
    if (!node || side !== "open") continue;
    const isLink =
      node.type === "link" || (isJsx(node) && node.name === "Link");
    if (!isLink) continue;
    if (startOf(node) <= selection.head && endOf(node) >= selection.head) {
      return node;
    }
  }
  return null;
}

const TEXT: Field = { name: "text", label: "Text" };
const URL_FIELD: Field = { name: "url", label: "URL", placeholder: "https://" };
const IMAGE_FIELDS: Field[] = [
  { name: "url", label: "URL", placeholder: "/picture.png or https://" },
  { name: "alt", label: "Describe it for people who can't see it" },
];

function requestInsert(
  store: EditorStore,
  request: {
    title: string;
    anchor: Element;
    fields: Field[];
    values?: Record<string, string>;
  },
  insert: (values: Record<string, string>) => Edit,
): PopoverRequest {
  return {
    ...request,
    values: request.values ?? {},
    onSave: (values) => {
      const edit = insert(values);
      const problem = getProblem(edit.source);
      if (problem) return problem;
      store.apply(edit);
      return null;
    },
  };
}

export function requestLink(
  store: EditorStore,
  anchor: Element,
): PopoverRequest {
  const link = findLink(store);
  if (link) return requestEdit(store, link, "Link", anchor);
  const { doc, from, to, text } = getTarget(store);
  let fields = [TEXT, URL_FIELD];
  if (text.trim()) fields = [URL_FIELD];
  return requestInsert(
    store,
    { title: "Link", anchor, fields, values: { text } },
    (values) => {
      // The selected text is MDX already, but typed text has to be escaped.
      let label = text;
      if (!text.trim()) label = values.text.replace(/([[\]\\<{*_`])/g, "\\$1");
      return insertInline(doc, { from, to }, writeLink(label, values.url));
    },
  );
}

export function requestImage(
  store: EditorStore,
  anchor: Element,
): PopoverRequest {
  const { doc, to } = getTarget(store);
  return requestInsert(
    store,
    { title: "Image", anchor, fields: IMAGE_FIELDS },
    ({ alt, url }) => insertInline(doc, { from: to, to }, writeImage(alt, url)),
  );
}

export function requestTooltip(
  store: EditorStore,
  anchor: Element,
): PopoverRequest {
  const { doc, from, to, text } = getTarget(store);
  return requestInsert(
    store,
    {
      title: "Tooltip",
      anchor,
      fields: COMPONENTS.Tooltip.fields,
      values: { main: text.trim().replace(/\s*\n\s*/g, " ") },
    },
    (values) =>
      insertInline(
        doc,
        { from, to },
        writeComponent("Tooltip", values),
        getImport("Tooltip"),
      ),
  );
}

export function requestVideo(
  store: EditorStore,
  anchor: Element,
): PopoverRequest {
  return requestInsert(
    store,
    { title: "YouTube", anchor, fields: COMPONENTS.YouTube.fields },
    (values) =>
      insertComponent(store.getState(), store.getBlock(), "YouTube", values),
  );
}
