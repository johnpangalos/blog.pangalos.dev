import {
  decodeEntity,
  endOf,
  getChildren,
  getTags,
  isJsx,
  startOf,
  type MdxNode,
} from "./mdx";

/** Stands for one atom in the text of an editable element. */
export const ATOM = "\uFFFC";
/** Gives the cursor somewhere to go next to an atom. */
export const FILLER = "\u200B";

export type Role =
  /** Ordinary text. */
  | "text"
  /** Syntax such as `**`, only shown while the block has focus. */
  | "marker"
  /** A line break in the source that readers see as a space. */
  | "soft"
  /** A line break that readers see. */
  | "break"
  /** Something that is edited as a whole, such as a tooltip. */
  | "atom"
  | "filler";

/** A piece of a block. All pieces together cover its source exactly. */
export interface Token {
  role: Role;
  from: number;
  to: number;
  /** What the editable element contains for this piece. */
  text: string;
  /** Formatting around it: "strong", "emphasis", "link", "Link"... */
  marks: string[];
  /** Opening and closing pieces of the same thing share a number. */
  pair?: number;
  side?: "open" | "close";
  /** Set for atoms. */
  node?: MdxNode;
  /** The character an entity such as `&darr;` stands for. */
  label?: string;
}

const HTML_MARKS: Record<string, string> = {
  b: "strong",
  strong: "strong",
  i: "emphasis",
  em: "emphasis",
  s: "delete",
  del: "delete",
  code: "inlineCode",
};

const SPECIAL = /\\[!-/:-@[-`{-~]|&#?\w+;|[ \t]*\r?\n[ \t>]*/g;

export function tokenize(
  source: string,
  from: number,
  to: number,
  nodes: MdxNode[],
): Token[] {
  const tokens: Token[] = [];

  function add(
    role: Role,
    start: number,
    end: number,
    marks: string[],
    extra: Partial<Token> = {},
  ) {
    if (start >= end) return;
    let text = source.slice(start, end);
    if (role === "atom") text = ATOM;
    if (role === "soft") text = " ";
    if (role === "break") text = "\n";
    tokens.push({ role, from: start, to: end, text, marks, ...extra });
  }

  function addText(start: number, end: number, marks: string[]) {
    let position = start;
    for (const match of source.slice(start, end).matchAll(SPECIAL)) {
      const at = start + match.index;
      const next = at + match[0].length;
      add("text", position, at, marks);
      position = next;
      if (match[0].startsWith("\\")) {
        add("marker", at, at + 1, marks);
        add("text", at + 1, next, marks);
      } else if (match[0].startsWith("&")) {
        const label = decodeEntity(match[0]);
        if (label === match[0]) add("text", at, next, marks);
        else add("atom", at, next, marks, { label });
      } else {
        add("soft", at, next, marks);
      }
    }
    add("text", position, end, marks);
  }

  function addPair(
    node: MdxNode,
    mark: string,
    marks: string[],
    openEnd: number,
    closeStart: number,
    openRole: Role = "marker",
    closeRole: Role = "marker",
  ) {
    const inner = [...marks, mark];
    const pair = startOf(node);
    add(openRole, pair, openEnd, inner, { pair, side: "open", node });
    addNodes(getChildren(node), openEnd, closeStart, inner);
    add(closeRole, closeStart, endOf(node), inner, {
      pair,
      side: "close",
      node,
    });
  }

  /** Returns where the node ends. */
  function addNode(node: MdxNode, marks: string[]): number {
    const start = startOf(node);
    const end = endOf(node);
    const children = getChildren(node);

    if (node.type === "text") {
      addText(start, end, marks);
      return end;
    }
    if (node.type === "paragraph") {
      // The text in an element that has a line to itself.
      addNodes(children, start, end, marks);
      return end;
    }
    if (node.type === "break") {
      // Include the indentation or `>` that the next line starts with.
      const indent = /^[ \t>]*/.exec(source.slice(end, to))?.[0] ?? "";
      add("break", start, end + indent.length, marks);
      return end + indent.length;
    }
    if (node.type === "inlineCode") {
      const ticks = /^`+/.exec(source.slice(start, end))?.[0].length ?? 1;
      const inner = [...marks, "inlineCode"];
      add("marker", start, start + ticks, inner, { pair: start, side: "open" });
      add("text", start + ticks, end - ticks, inner);
      add("marker", end - ticks, end, inner, { pair: start, side: "close" });
      return end;
    }
    if (isJsx(node)) {
      const tags = getTags(source, node);
      if (!tags && node.name === "br") {
        const rest = source.slice(end, to);
        const lineEnd = /^[ \t]*\r?\n[ \t>]*/.exec(rest)?.[0] ?? "";
        add("break", start, end + lineEnd.length, marks);
        return end + lineEnd.length;
      }
      if (!tags) {
        add("atom", start, end, marks, { node });
        return end;
      }
      const name = node.name ?? "fragment";
      const mark = HTML_MARKS[name] ?? name;
      const { openEnd, closeStart } = tags;
      addPair(node, mark, marks, openEnd, closeStart, "atom", "atom");
      return end;
    }

    const first = children[0];
    const last = children.at(-1);
    const isWrapped = first && startOf(first) > start;
    if (node.type === "link" && first && last) {
      // A bare https://example.com has no syntax around it.
      if (!isWrapped) addText(start, end, [...marks, "link"]);
      else {
        addPair(node, "link", marks, start + 1, endOf(last), "marker", "atom");
      }
      return end;
    }
    if (
      first &&
      last &&
      (node.type === "strong" ||
        node.type === "emphasis" ||
        node.type === "delete" ||
        node.type === "linkReference")
    ) {
      addPair(node, node.type, marks, startOf(first), endOf(last));
      return end;
    }
    // Images, expressions, footnotes and anything Markdown gains later.
    add("atom", start, end, marks, { node });
    return end;
  }

  function addNodes(
    children: MdxNode[],
    start: number,
    end: number,
    marks: string[],
  ) {
    let position = start;
    for (const child of children) {
      addText(position, startOf(child), marks);
      position = addNode(child, marks);
    }
    addText(position, end, marks);
  }

  addNodes(nodes, from, to, []);
  return addFillers(tokens);
}

function addFillers(tokens: Token[]): Token[] {
  const result: Token[] = [];
  let previous: Token | undefined;
  function fill(at: number) {
    result.push({ role: "filler", from: at, to: at, text: FILLER, marks: [] });
  }
  for (const token of tokens) {
    const afterEdge = !previous || previous.role === "atom";
    if (token.role === "atom" && afterEdge) fill(token.from);
    result.push(token);
    previous = token;
  }
  if (previous?.role === "atom") fill(previous.to);
  return result;
}
