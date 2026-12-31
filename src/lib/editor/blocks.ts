import {
  endOf,
  getBodyStart,
  getChildren,
  getTags,
  isJsx,
  parsePost,
  startOf,
  type JsxNode,
  type MdxNode,
  type NodeOf,
} from "./mdx";
import { tokenize, type Token } from "./tokens";

export type BlockKind =
  | "paragraph"
  | "heading"
  | "cell"
  | "code"
  /** Shown as source, because the editor has nothing better for it. */
  | "raw"
  /** A component or other thing that is edited as a whole. */
  | "card"
  | "divider"
  /** Imports and exports. */
  | "setup"
  /** The opening tag of a component around other blocks. */
  | "tag";

export interface ListItem {
  ordered: boolean;
  number: number;
  /** `- `, `2. ` or `- [x] `; empty for `<li>`. */
  marker: string;
  spread: boolean;
}

export interface Block {
  id: number;
  kind: BlockKind;
  /** The whole block, including `<p>` or a list marker around it. */
  from: number;
  to: number;
  /** The part that can be typed in. */
  textFrom: number;
  textTo: number;
  tokens: Token[];
  node?: MdxNode;
  /** Heading level. */
  level?: number;
  item?: ListItem;
  /** How many lists it is in. */
  depth: number;
  isQuote: boolean;
  /** Name of the HTML element that belongs to this block. */
  wrapper?: string;
  /** Names of all elements around it. */
  parents: string[];
  table?: { start: number; end: number; row: number; column: number };
  /** End of the top-level block it is in, for inserting after it. */
  topEnd: number;
  /** An empty line that is only a block because the cursor is there. */
  isNew?: boolean;
  /** Why its MDX is invalid. */
  error?: string;
}

/** HTML elements that hold other blocks or a block of text. */
const CONTAINERS = new Set([
  "article",
  "aside",
  "blockquote",
  "center",
  "details",
  "div",
  "figcaption",
  "figure",
  "li",
  "ol",
  "p",
  "section",
  "summary",
  "ul",
]);

/** Elements that are part of a text, even when they are all there is to it. */
const INLINE = new Set([
  ..."a abbr b br cite code del em i img ins kbd mark q s small".split(" "),
  ..."span strong sub sup time u wbr".split(" "),
  "FootnoteAnchor",
  "FootnoteLink",
  "Link",
  "Tooltip",
]);

export function hasText(block: Block): boolean {
  return ["paragraph", "heading", "cell", "code", "raw"].includes(block.kind);
}

/** Paragraphs and headings: the blocks that are ordinary prose. */
export function isProse(block: Block): boolean {
  return block.kind === "paragraph" || block.kind === "heading";
}

export function isEmpty(source: string, block: Block): boolean {
  return source.slice(block.textFrom, block.textTo).trim() === "";
}

interface Context {
  topEnd: number;
  depth: number;
  isQuote: boolean;
  parents: string[];
  item?: ListItem;
  /** Counts the `<li>`s of the nearest `<ol>`. */
  counter?: { value: number };
  /** An element or marker that belongs to the block inside. */
  wrap?: { from: number; to: number; name?: string };
}

function isContainer(node: MdxNode): node is JsxNode {
  return isJsx(node) && CONTAINERS.has(node.name ?? "");
}

function isInline(node: MdxNode): boolean {
  return isJsx(node) && INLINE.has(node.name ?? "");
}

/** Put inline elements that share a line together, as one text. */
function groupNodes(source: string, nodes: MdxNode[]): MdxNode[][] {
  const groups: MdxNode[][] = [];
  for (const node of nodes) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (group && last && isInline(last) && isInline(node)) {
      if (!source.slice(endOf(last), startOf(node)).includes("\n")) {
        group.push(node);
        continue;
      }
    }
    groups.push([node]);
  }
  return groups;
}

function isBlank(source: string, from: number, to: number): boolean {
  return source.slice(from, to).trim() === "";
}

/** End of the spaces after a position; the parser leaves them out. */
function skipSpaces(source: string, position: number): number {
  let end = position;
  while (source[end] === " " || source[end] === "\t") end += 1;
  return end;
}

function collectBlocks(source: string): Block[] {
  const blocks: Block[] = [];

  function add(
    kind: BlockKind,
    from: number,
    to: number,
    context: Context,
    extra: Partial<Block> = {},
  ) {
    const { wrap, topEnd, depth, isQuote, parents, item } = context;
    let start = from;
    // The `> ` or indentation before it goes when the block goes.
    const lineStart = source.lastIndexOf("\n", from - 1) + 1;
    if (/^[ \t>]+$/.test(source.slice(lineStart, from))) start = lineStart;
    blocks.push({
      id: 0,
      kind,
      from: wrap?.from ?? start,
      to: wrap?.to ?? to,
      textFrom: from,
      textTo: to,
      tokens: [],
      topEnd,
      depth,
      isQuote,
      parents,
      item,
      wrapper: wrap?.name,
      ...extra,
    });
  }

  function addProse(
    kind: "paragraph" | "heading" | "cell",
    from: number,
    to: number,
    context: Context,
    nodes: MdxNode[],
    extra: Partial<Block> = {},
  ) {
    const tokens = tokenize(source, from, to, nodes);
    add(kind, from, to, context, { tokens, ...extra });
  }

  function visitElement(node: JsxNode, context: Context) {
    const from = startOf(node);
    const to = endOf(node);
    const name = node.name ?? "";
    const tags = getTags(source, node);
    const children = getChildren(node);
    const isComponent = /^[A-Z]/.test(name) || name === "";
    if (!tags || (!isComponent && !CONTAINERS.has(name))) {
      add("card", from, to, context, { node });
      return;
    }

    const inner: Context = {
      ...context,
      wrap: undefined,
      item: undefined,
      parents: [...context.parents, name],
    };
    if (isComponent) {
      add("tag", from, tags.openEnd, context, { node });
      visitAll(children, inner);
      return;
    }

    if (name === "ol" || name === "ul") {
      inner.depth += 1;
      inner.counter = { value: 0 };
    }
    if (name === "blockquote") inner.isQuote = true;
    if (name === "li") {
      if (context.counter) context.counter.value += 1;
      inner.item = {
        ordered: context.parents.at(-1) === "ol",
        number: context.counter?.value ?? 1,
        marker: "",
        spread: false,
      };
    }

    const wrap = { from, to, name };
    if (isBlank(source, tags.openEnd, tags.closeStart)) {
      if (name === "ol" || name === "ul") return;
      addProse("paragraph", tags.openEnd, tags.openEnd, { ...inner, wrap }, []);
      return;
    }
    const content = children.filter(
      (child) => !isBlank(source, startOf(child), endOf(child)),
    );
    if (node.type === "mdxJsxTextElement") {
      if (content.every(isContainer)) {
        for (const child of content) visitElement(child, inner);
        return;
      }
      const { openEnd, closeStart } = tags;
      addProse("paragraph", openEnd, closeStart, { ...inner, wrap }, children);
      return;
    }
    const groups = groupNodes(source, content);
    if (groups.length === 1 && name !== "ol" && name !== "ul") {
      inner.wrap = wrap;
    }
    for (const group of groups) visitGroup(group, inner);
  }

  function visitList(node: NodeOf<"list">, context: Context) {
    const depth = context.depth + 1;
    node.children.forEach((item, index) => {
      const from = startOf(item);
      let first: MdxNode | undefined = item.children[0];
      const isEmptyLine =
        first && source.slice(from, startOf(first)).includes("\n");
      // An empty item with a list below it still has a line of its own.
      if (isEmptyLine) first = undefined;
      const marker = /^\S+[ \t]*(\[[ xX]\][ \t]*)?/;
      const length = marker.exec(source.slice(from))?.[0].length ?? 0;
      let textFrom = from + length;
      if (first) textFrom = startOf(first);
      const inner: Context = {
        ...context,
        depth,
        wrap: undefined,
        item: {
          ordered: Boolean(node.ordered),
          number: (node.start ?? 1) + index,
          marker: source.slice(from, textFrom),
          spread: Boolean(node.spread),
        },
      };
      if (!first) {
        inner.wrap = { from, to: textFrom };
        addProse("paragraph", textFrom, textFrom, inner, []);
      }
      item.children.forEach((child) => {
        if (child === first) {
          const to = skipSpaces(source, endOf(child));
          visit(child, { ...inner, wrap: { from, to } });
          return;
        }
        visit(child, { ...inner, item: undefined, wrap: undefined });
      });
    });
  }

  function visitTable(node: NodeOf<"table">, context: Context) {
    node.children.forEach((row, rowIndex) => {
      row.children.forEach((cell, column) => {
        const raw = source.slice(startOf(cell), endOf(cell));
        const lead = /^\|? ?/.exec(raw)?.[0].length ?? 0;
        // An empty cell may be nothing but its one space.
        const tail = / ?\|?$/.exec(raw.slice(lead))?.[0].length ?? 0;
        const from = startOf(cell) + lead;
        const to = Math.max(from, endOf(cell) - tail);
        const table = {
          start: startOf(node),
          end: endOf(node),
          row: rowIndex,
          column,
        };
        addProse(
          "cell",
          from,
          to,
          { ...context, wrap: undefined },
          cell.children as MdxNode[],
          {
            from,
            to,
            table,
          },
        );
      });
    });
  }

  function visitAll(nodes: MdxNode[], context: Context) {
    for (const group of groupNodes(source, nodes)) visitGroup(group, context);
  }

  function visitGroup(group: MdxNode[], context: Context) {
    const [first] = group;
    if (!isInline(first)) {
      visit(first, context);
      return;
    }
    const from = startOf(first);
    const to = skipSpaces(source, endOf(group.at(-1)!));
    addProse("paragraph", from, to, context, group);
  }

  function visit(node: MdxNode, context: Context) {
    const from = startOf(node);
    const to = endOf(node);
    if (node.type === "paragraph") {
      const content = node.children.filter(
        (child) => !isBlank(source, startOf(child), endOf(child)),
      );
      if (content.length > 0 && content.every(isContainer)) {
        // One wrapped element, or several on neighbouring lines.
        let inner = context;
        if (content.length > 1) inner = { ...context, wrap: undefined };
        for (const child of content) visitElement(child as JsxNode, inner);
        return;
      }
      addProse(
        "paragraph",
        from,
        skipSpaces(source, to),
        context,
        getChildren(node),
      );
    } else if (node.type === "heading") {
      const end = skipSpaces(source, to);
      const { children, depth: level } = node;
      const extra: Partial<Block> = { level };
      const textStart = children[0] && startOf(children[0]);
      const marker = /^#+[ \t]*/.exec(source.slice(from, end))?.[0] ?? "";
      const start = textStart ?? from + marker.length;
      const tokens = tokenize(source, start, end, children as MdxNode[]);
      if (start > from) {
        tokens.unshift({
          role: "marker",
          from,
          to: start,
          text: source.slice(from, start),
          marks: [],
        });
      }
      add("heading", from, end, context, { ...extra, tokens });
    } else if (node.type === "code") {
      visitCode(node, context);
    } else if (node.type === "list") {
      visitList(node, context);
    } else if (node.type === "table") {
      visitTable(node, context);
    } else if (node.type === "blockquote") {
      const inner = { ...context, isQuote: true, wrap: undefined };
      const only = node.children.length === 1;
      if (node.children.length === 0) {
        const end = skipSpaces(source, to);
        addProse(
          "paragraph",
          end,
          end,
          { ...inner, wrap: { from, to: end } },
          [],
        );
      }
      for (const child of node.children) {
        const next: Context = { ...inner };
        if (only && child.type === "paragraph") {
          next.wrap = { from, to: skipSpaces(source, to) };
        }
        visit(child, next);
      }
    } else if (node.type === "thematicBreak") {
      add("divider", from, to, context, { node });
    } else if (node.type === "mdxjsEsm") {
      add("setup", from, to, context, { node });
    } else if (isJsx(node)) {
      visitElement(node, context);
    } else if (node.type === "mdxFlowExpression") {
      add("card", from, to, context, { node });
    } else {
      addRaw(from, to, context);
    }
  }

  function visitCode(node: NodeOf<"code">, context: Context) {
    const from = startOf(node);
    const to = endOf(node);
    const raw = source.slice(from, to);
    const fence = /^(`{3,}|~{3,})[^\n]*\n/.exec(raw);
    const close = /\n[ \t>]*(`{3,}|~{3,})[ \t]*$/.exec(raw);
    if (!fence || !close) {
      addRaw(from, to, context);
      return;
    }
    const textFrom = from + fence[0].length;
    // The closing fence directly follows the first line when it is empty.
    const textTo = Math.max(textFrom, from + close.index);
    add("code", textFrom, textTo, context, {
      from: context.wrap?.from ?? from,
      to: context.wrap?.to ?? to,
      node,
      tokens: highlight(source, textFrom, textTo),
    });
  }

  function addRaw(from: number, to: number, context: Context) {
    add("raw", from, to, context, { tokens: plainText(source, from, to) });
  }

  for (const group of groupNodes(source, parsePost(source).children)) {
    visitGroup(group, {
      topEnd: endOf(group.at(-1)!),
      depth: 0,
      isQuote: false,
      parents: [],
    });
  }
  return blocks;
}

const CODE = new RegExp(
  [
    /(?<comment>\/\/.*|\/\*[\s\S]*?\*\/|(?<=^|\s)#(?![[!]).*|<!--[\s\S]*?-->)/,
    /(?<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)/,
    /(?<number>\b\d[\w.]*)/,
    /(?<keyword>\b(?:async|await|break|case|catch|class|const|continue|def|do|elif|else|enum|export|extends|false|fi|fn|for|from|func|function|if|impl|import|in|interface|let|loop|match|mod|mut|new|nil|null|package|pub|return|self|static|struct|switch|then|this|throw|true|try|type|undefined|use|var|void|while|yield)\b)/,
  ]
    .map(({ source }) => source)
    .join("|"),
  "gm",
);

/** Rough syntax colours, good enough for any language while writing. */
function highlight(source: string, from: number, to: number): Token[] {
  const tokens: Token[] = [];
  const add = (start: number, end: number, marks: string[]) => {
    const text = source.slice(start, end);
    if (text) tokens.push({ role: "text", from: start, to: end, text, marks });
  };
  let position = from;
  for (const match of source.slice(from, to).matchAll(CODE)) {
    const at = from + match.index;
    const kind = Object.keys(match.groups!).find((key) => match.groups![key]);
    add(position, at, []);
    position = at + match[0].length;
    add(at, position, [`code-${kind}`]);
  }
  add(position, to, []);
  return tokens;
}

function plainText(source: string, from: number, to: number): Token[] {
  if (from >= to) return [];
  return [{ role: "text", from, to, text: source.slice(from, to), marks: [] }];
}

function makeBlock(from: number, to: number, extra: Partial<Block>): Block {
  return {
    id: 0,
    kind: "paragraph",
    from,
    to,
    textFrom: from,
    textTo: to,
    tokens: [],
    topEnd: to,
    depth: 0,
    isQuote: false,
    parents: [],
    ...extra,
  };
}

/** Whether a block can hold a cursor at this position. */
export function holds(block: Block, position: number): boolean {
  if (!hasText(block)) return position === block.from;
  return position >= block.textFrom && position <= block.textTo;
}

/**
 * Markdown has no empty paragraphs, so a new one only exists as a cursor on a
 * blank line. Add a block there, so there is something to type in.
 */
function addBlockAtCursor(source: string, blocks: Block[], cursor: number) {
  if (cursor < getBodyStart(source)) return;
  if (blocks.some((block) => holds(block, cursor))) return;
  const lineStart = source.lastIndexOf("\n", cursor - 1) + 1;
  const prefix = source.slice(lineStart, cursor);
  const rest = source.slice(cursor);
  if (!/^[ \t>]*$/.test(prefix) || !/^[ \t]*(\r?\n|$)/.test(rest)) return;
  let index = blocks.findIndex((block) => block.from >= cursor);
  if (index === -1) index = blocks.length;
  const around = blocks[index - 1];
  let topEnd = cursor;
  if (around && around.topEnd > cursor) topEnd = around.topEnd;
  blocks.splice(
    index,
    0,
    makeBlock(cursor, cursor, {
      from: lineStart,
      topEnd,
      isQuote: prefix.includes(">"),
      isNew: true,
    }),
  );
}

function describeError(error: unknown): string {
  if (error instanceof Error && "reason" in error) return String(error.reason);
  return String(error);
}

function move(block: Block, by: number): Block {
  let { table } = block;
  if (table) {
    table = { ...table, start: table.start + by, end: table.end + by };
  }
  return {
    ...block,
    from: block.from + by,
    to: block.to + by,
    textFrom: block.textFrom + by,
    textTo: block.textTo + by,
    topEnd: block.topEnd + by,
    table,
    tokens: block.tokens.map((token) => ({
      ...token,
      from: token.from + by,
      to: token.to + by,
    })),
  };
}

/** How many characters two texts share at the start and at the end. */
export function getCommonEnds(a: string, b: string): [number, number] {
  const limit = Math.min(a.length, b.length);
  let start = 0;
  while (start < limit && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < limit - start && a.at(-1 - end) === b.at(-1 - end)) end += 1;
  return [start, end];
}

/**
 * While the MDX is invalid (say, halfway through typing a tag) keep the blocks
 * there were, and show the part that changed as source.
 */
function patchBlocks(
  previous: { source: string; blocks: Block[] },
  source: string,
  error: string,
): Block[] {
  const [start, end] = getCommonEnds(previous.source, source);
  const changedTo = previous.source.length - end;
  const by = source.length - previous.source.length;
  const before = previous.blocks.filter((b) => b.to < start && !b.error);
  const after = previous.blocks.filter((b) => b.from > changedTo && !b.error);
  const middle = previous.blocks.filter(
    (b) => !before.includes(b) && !after.includes(b),
  );
  let from = start;
  let to = source.length - end;
  for (const block of middle) {
    from = Math.min(from, block.from);
    to = Math.max(to, block.to + by);
  }
  // A paragraph keeps looking like one; its tags are part of the source now.
  const [first] = middle;
  const broken = makeBlock(from, to, {
    kind: "raw",
    error,
    level: first?.level,
    depth: first?.depth ?? 0,
    tokens: plainText(source, from, to),
  });
  return [...before, broken, ...after.map((block) => move(block, by))];
}

function getKey(source: string, block: Block): string {
  return `${block.kind}:${source.slice(block.from, block.to)}`;
}

let nextId = 1;

/** Keep the ids of blocks that are the same, so their elements stay too. */
function assignIds(
  source: string,
  blocks: Block[],
  previous?: { source: string; blocks: Block[] },
) {
  const old = previous?.blocks ?? [];
  const oldKeys = old.map((block) => getKey(previous!.source, block));
  const keys = blocks.map((block) => getKey(source, block));
  const limit = Math.min(old.length, blocks.length);
  let start = 0;
  while (start < limit && oldKeys[start] === keys[start]) start += 1;
  let end = 0;
  while (end < limit - start && oldKeys.at(-1 - end) === keys.at(-1 - end)) {
    end += 1;
  }
  blocks.forEach((block, index) => {
    let match: Block | undefined;
    if (index < blocks.length - end) {
      if (index < old.length - end) match = old[index];
    } else {
      match = old[index - blocks.length + old.length];
    }
    block.id = match?.id ?? nextId++;
  });
}

export function getBlocks(
  source: string,
  cursor?: number,
  previous?: { source: string; blocks: Block[] },
): Block[] {
  let blocks: Block[];
  try {
    blocks = collectBlocks(source);
  } catch (error) {
    const start = getBodyStart(source);
    const known = previous ?? { source: source.slice(0, start), blocks: [] };
    blocks = patchBlocks(known, source, describeError(error));
  }
  if (cursor !== undefined) addBlockAtCursor(source, blocks, cursor);
  if (!blocks.some((block) => block.kind !== "setup")) {
    blocks.push(makeBlock(source.length, source.length, {}));
  }
  assignIds(source, blocks, previous);
  return blocks;
}
