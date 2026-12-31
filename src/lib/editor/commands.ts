import {
  getBlocks,
  hasText,
  holds,
  isEmpty,
  isProse,
  type Block,
} from "./blocks";
import { addImport, getBodyStart, parsePost } from "./mdx";
import type { Token } from "./tokens";

export interface Selection {
  anchor: number;
  head: number;
}

/** A change to the post, and where the cursor goes. */
export interface Edit {
  source: string;
  selection: Selection;
}

export interface Doc {
  source: string;
  blocks: Block[];
}

/** Kinds that the toolbar can turn prose into. */
export type ProseKind =
  "paragraph" | "h2" | "h3" | "h4" | "quote" | "bullet" | "number";

export function caretAt(position: number): Selection {
  return { anchor: position, head: position };
}

function edit(source: string, cursor: number): Edit {
  return { source, selection: caretAt(cursor) };
}

export function replace(
  source: string,
  from: number,
  to: number,
  text: string,
): string {
  return source.slice(0, from) + text + source.slice(to);
}

/** Line breaks to add after this text to get a blank line. */
function getGapAfter(before: string): string {
  if (before === "") return "";
  const breaks = /(\n[ \t]*)*$/.exec(before)?.[0].split("\n").length ?? 1;
  return "\n".repeat(Math.max(0, 3 - breaks));
}

/** Line breaks to add before this text to get a blank line. */
function getGapBefore(after: string): string {
  if (after.trim() === "") return "";
  const breaks = /^([ \t]*\n)*/.exec(after)?.[0].split("\n").length ?? 1;
  return "\n".repeat(Math.max(0, 3 - breaks));
}

/** The indentation and `>` that lines in the same place start with. */
function getLinePrefix(source: string, block: Block): string {
  const lineStart = source.lastIndexOf("\n", block.textFrom - 1) + 1;
  const line = source.slice(lineStart, block.textFrom);
  if (block.wrapper) return /^[ \t]*/.exec(line)?.[0] ?? "";
  const quote = /^[ \t>]*/.exec(line)?.[0] ?? "";
  // Text further on in a list item is indented as far as its first line.
  return quote + line.slice(quote.length).replace(/[^\t]/g, " ");
}

/**
 * Make sure an edit keeps formatting intact when it cuts a text in two: close
 * what is open before the cut, and open it again after.
 */
function getOpenPairs(tokens: Token[], position: number): Token[] {
  return tokens.filter((token) => {
    if (token.side !== "open" || token.to > position) return false;
    const close = findOther(tokens, token);
    return close !== undefined && close.from >= position;
  });
}

function findOther(tokens: Token[], token: Token): Token | undefined {
  return tokens.find(
    (other) => other.pair === token.pair && other.side !== token.side,
  );
}

/** Step out of formatting that starts or ends right at the cursor. */
function leaveMarks(tokens: Token[], position: number): number {
  let result = position;
  for (const token of tokens) {
    if (token.from === result && token.side === "close") result = token.to;
  }
  if (result !== position) return result;
  for (const token of [...tokens].reverse()) {
    if (token.to === result && token.side === "open") result = token.from;
  }
  return result;
}

/** Text between items of the list or element that the block is in. */
function getSeparator(source: string, block: Block): string {
  const indent = /^[ \t]*/.exec(getLinePrefix(source, block))?.[0] ?? "";
  if (block.wrapper === "li") return `\n${indent}`;
  return `\n\n${indent}`;
}

function getNextMarker(item: { marker: string }): string {
  return item.marker
    .replace(/\d+/, (digits) => String(Number(digits) + 1))
    .replace(/\[[xX]\]/, "[ ]");
}

/** Start a new block at the cursor, like the Enter key. */
export function splitBlock(
  doc: Doc,
  block: Block,
  from: number,
  to = from,
): Edit | null {
  const { source } = doc;
  if (block.kind === "cell") return null;
  if (!hasText(block)) {
    return edit(replace(source, block.to, block.to, "\n\n"), block.to + 2);
  }
  if (!isProse(block)) {
    const lineStart = source.lastIndexOf("\n", from - 1) + 1;
    const line = source.slice(lineStart, from);
    const text = `\n${/^[ \t>]*/.exec(line)?.[0] ?? ""}`;
    return edit(replace(source, from, to, text), from + text.length);
  }
  if (block.item && isEmpty(source, block)) return leaveList(doc, block);
  if (block.isQuote && !block.wrapper && isEmpty(source, block)) {
    return leaveQuote(doc, block);
  }

  let start = from;
  let end = to;
  if (from === to) {
    start = leaveMarks(block.tokens, from);
    end = start;
  }
  const marker = block.tokens[0];
  if (block.kind === "heading" && marker?.role === "marker") {
    if (end <= marker.to && marker.to < block.textTo) {
      // At the start of a heading: make room above it.
      return edit(replace(source, block.from, block.from, "\n\n"), end + 2);
    }
  }

  const open = getOpenPairs(block.tokens, start);
  const reopen = getOpenPairs(block.tokens, end);
  const closing = open
    .map((token) => findOther(block.tokens, token)!)
    .reverse()
    .map((token) => source.slice(token.from, token.to))
    .join("");
  const opening = reopen
    .map((token) => source.slice(token.from, token.to))
    .join("");

  // Spaces around the cut would end up at the edges of the new blocks.
  while (start > block.textFrom && /[ \t]/.test(source[start - 1])) start -= 1;
  while (end < block.textTo && /\s/.test(source[end])) end += 1;

  let between: string;
  if (block.wrapper) {
    // Repeat the element: </p> and <p>.
    between =
      source.slice(block.textTo, block.to) +
      getSeparator(source, block) +
      source.slice(block.from, block.textFrom);
  } else if (block.item) {
    const lineStart = source.lastIndexOf("\n", block.from - 1) + 1;
    const prefix = source.slice(lineStart, block.from).replace(/[^\s>]/g, " ");
    let gap = "\n";
    if (block.item.spread) gap = `\n${prefix.trimEnd()}\n`;
    between = gap + prefix + getNextMarker(block.item);
  } else {
    const prefix = getLinePrefix(source, block);
    between = `\n${prefix.trimEnd()}\n${prefix}`;
    if (block.kind === "heading") between = "\n\n";
  }

  const text = closing + between + opening;
  return edit(replace(source, start, end, text), start + text.length);
}

/** Enter in an empty list item ends the list. */
function leaveList(doc: Doc, block: Block): Edit {
  const { source } = doc;
  const removed = removeRange(source, block);
  if (block.wrapper) {
    const after = block.topEnd - (source.length - removed.source.length);
    const next = replace(removed.source, after, after, "\n\n");
    return edit(next, after + 2);
  }
  const at = removed.at;
  let text = "\n\n";
  const rest = removed.source.slice(at);
  if (rest !== "" && !/^\n[ \t]*\n/.test(rest)) text += "\n";
  return edit(replace(removed.source, at, at, text), at + 2);
}

function leaveQuote(doc: Doc, block: Block): Edit {
  const removed = removeRange(doc.source, block);
  return edit(
    replace(removed.source, removed.at, removed.at, "\n\n"),
    removed.at + 2,
  );
}

/** Take out a block, with the blank lines before it. */
function removeRange(
  source: string,
  block: Block,
): { source: string; at: number } {
  const before = source.slice(0, block.from);
  let gap = /(\n[ \t>]*)+$/.exec(before)?.[0].length ?? 0;
  // Keep the line break that ends the frontmatter.
  gap = Math.min(gap, Math.max(0, block.from - getBodyStart(source)));
  const at = block.from - gap;
  let { to } = block;
  if (at === getBodyStart(source)) {
    // The first block: the blank line after it would be one too many.
    to += /^\n(?=\n)/.exec(source.slice(to))?.[0].length ?? 0;
  }
  return { source: replace(source, at, to, ""), at };
}

export function removeBlock(doc: Doc, block: Block): Edit {
  if (block.table) {
    const { start: from, end: to } = block.table;
    const removed = removeRange(doc.source, { ...block, from, to });
    return edit(removed.source, findText(removed.source, removed.at));
  }
  const removed = removeRange(doc.source, block);
  return edit(removed.source, findText(removed.source, removed.at));
}

/** From the first of these blocks to the last. */
function getExtent(blocks: Block[]): { from: number; to: number } {
  const first = blocks[0];
  const last = blocks.at(-1)!;
  return {
    from: first.table?.start ?? first.from,
    to: last.table?.end ?? last.to,
  };
}

export function getBlocksSource(doc: Doc, selected: Block[]): string {
  const { from, to } = getExtent(selected);
  const text = doc.source.slice(from, to);
  if (isValid(text)) return text;
  // It has half of a list or element in it, so only take what is inside.
  const parts = selected.map((block) => {
    const extent = getExtent([block]);
    return doc.source.slice(extent.from, extent.to);
  });
  return [...new Set(parts)].join("\n\n");
}

/** Remove whole blocks, and put a text in their place if there is one. */
export function replaceBlocks(doc: Doc, selected: Block[], text = ""): Edit {
  const { source } = doc;
  const { from, to } = getExtent(selected);
  const isUsable = (next: string) => isValid(next) || !isValid(source);

  if (text !== "") {
    let before = source.slice(0, from).trimEnd();
    if (before !== "") before += "\n";
    const after = source.slice(to);
    const start = before + getGapAfter(before) + text;
    const next = start + getGapBefore(after) + after;
    if (isUsable(next)) return edit(next, start.length);
  }

  const removed = removeRange(source, { ...selected[0], from, to });
  const { at } = removed;
  const rest = removed.source.slice(at);
  const isFirst = at === getBodyStart(source);
  if (selected[0].depth === 0 && !isFirst && rest.trim() !== "") {
    // What follows can be the rest of a list, without a blank line above it.
    const kept = removed.source.slice(0, at);
    removed.source = `${kept}\n\n${rest.replace(/^\s*\n/, "")}`;
  }
  if (text === "" && isUsable(removed.source)) {
    return edit(removed.source, findText(removed.source, at));
  }

  // One by one, to keep an element that is only partly selected.
  let current: Doc = doc;
  let { selection } = edit(source, from);
  for (const block of [...selected].reverse()) {
    const target = current.blocks.find(
      (b) => b.from === block.from && b.kind === block.kind,
    );
    if (!target) continue;
    const next = removeBlock(current, target);
    ({ selection } = next);
    current = {
      source: next.source,
      blocks: getBlocks(next.source, undefined, current),
    };
  }
  if (text === "") return { source: current.source, selection };
  const above = current.blocks.find((block) => holds(block, selection.head));
  return insertBlock(current, above, text, text.length);
}

/** Put an empty line in the place of blocks, for text that is yet to come. */
export function clearBlocks(doc: Doc, selected: Block[]): Edit {
  const { source, selection } = replaceBlocks(doc, selected, "x");
  const at = selection.head - 1;
  return edit(replace(source, at, at + 1, ""), at);
}

/** The nearest place for a cursor at or before a position. */
export function findText(source: string, position: number): number {
  const blocks = getBlocks(source);
  if (blocks.some((block) => holds(block, position))) return position;
  const texts = blocks.filter(hasText);
  let nearest = texts[0]?.textFrom ?? blocks[0].from;
  for (const block of texts) {
    if (block.textTo <= position) nearest = block.textTo;
  }
  return nearest;
}

/** Join a block with the one before it, like Backspace at its start. */
function joinBackward(doc: Doc, block: Block): Edit | null {
  const { source, blocks } = doc;
  if (block.kind === "cell") return null;
  const index = blocks.findIndex(({ id }) => id === block.id);
  const previous = blocks[index - 1];

  if (isProse(block) && !block.wrapper) {
    const isFirstInQuote = block.isQuote && !previous?.isQuote;
    if (block.item?.marker || isFirstInQuote) {
      return setProseKind(doc, block, block.textFrom, "paragraph");
    }
  }
  if (!previous || previous.kind === "setup") return null;
  if (isEmpty(source, block)) {
    const removed = removeRange(source, block);
    let cursor = previous.textTo;
    if (!hasText(previous)) cursor = previous.from;
    return edit(removed.source, cursor);
  }
  if (!hasText(previous)) return edit(source, previous.from);
  if (previous.kind === "paragraph" && isEmpty(source, previous)) {
    const removed = removeRange(source, previous);
    const by = source.length - removed.source.length;
    return edit(removed.source, block.textFrom - by);
  }
  if (!isProse(previous) || !isProse(block)) {
    return edit(source, previous.textTo);
  }
  // Never pull text out of one element into another.
  if (!/^[\s>]*$/.test(source.slice(previous.to, block.from))) return null;

  let text = source.slice(block.textFrom, block.textTo);
  const marker = block.tokens[0];
  if (block.kind === "heading" && marker?.role === "marker") {
    text = source.slice(marker.to, block.textTo);
  }
  text = text.replace(/[ \t]*\r?\n[ \t>]*/g, " ");
  const rest = source.slice(previous.textTo, previous.to);
  return edit(
    source.slice(0, previous.textTo) + text + rest + source.slice(block.to),
    previous.textTo,
  );
}

/** Join a block with the one after it, like Delete at its end. */
function joinForward(doc: Doc, block: Block): Edit | null {
  const index = doc.blocks.findIndex(({ id }) => id === block.id);
  const next = doc.blocks[index + 1];
  if (!next || block.kind === "cell") return null;
  if (!hasText(next)) return edit(doc.source, next.from);
  if (next.item?.marker) {
    // Join the text, rather than only taking the marker off.
    return joinBackward(doc, { ...next, item: undefined });
  }
  return joinBackward(doc, next);
}

/** Leave no `****` or link without text behind. */
function includeEmptied(
  tokens: Token[],
  range: { from: number; to: number },
): { from: number; to: number } {
  for (const open of tokens) {
    if (open.side !== "open" || open.to !== range.from) continue;
    const close = findOther(tokens, open);
    if (close?.from !== range.to) continue;
    return includeEmptied(tokens, { from: open.from, to: close.to });
  }
  return range;
}

function isValid(source: string): boolean {
  try {
    parsePost(source);
    return true;
  } catch {
    return false;
  }
}

/** Delete part of a block. Half a pair of tags takes the other half along. */
export function deleteRange(
  doc: Doc,
  block: Block,
  from: number,
  to: number,
): Edit {
  const range = includeEmptied(block.tokens, { from, to });
  return replaceText(doc, block, range.from, range.to, "");
}

function replaceText(
  doc: Doc,
  block: Block,
  from: number,
  to: number,
  text: string,
): Edit {
  let { source } = doc;
  let cursor = from;
  const ranges = [{ from, to, text }];
  for (const token of block.tokens) {
    if (token.role !== "atom" || token.pair === undefined) continue;
    if (token.from < from || token.to > to) continue;
    // The start of a Markdown link is only a `[`, but goes with its URL.
    const other = findOther(block.tokens, token);
    if (!other || (other.from >= from && other.to <= to)) continue;
    ranges.push({ from: other.from, to: other.to, text: "" });
  }
  ranges.sort((a, b) => b.from - a.from);
  let { textTo } = block;
  for (const range of ranges) {
    const by = range.text.length - (range.to - range.from);
    source = replace(source, range.from, range.to, range.text);
    textTo += by;
    if (range.to <= from && range.from < from) cursor += by;
  }
  return edit(joinTagLines(source, block, textTo), cursor + text.length);
}

/**
 * A line with nothing but tags starts a new block in MDX, which breaks a tag
 * that ends on another line. Joining the lines solves that.
 */
function joinTagLines(source: string, block: Block, textTo: number): string {
  if (!isProse(block) || block.isQuote || isValid(source)) return source;
  const text = source.slice(block.textFrom, textTo).replace(/[\r\n]/g, " ");
  const joined = replace(source, block.textFrom, textTo, text);
  if (isValid(joined)) return joined;
  return source;
}

/** Replace part of a block with typed text. */
export function typeText(
  doc: Doc,
  block: Block,
  from: number,
  to: number,
  text: string,
): Edit {
  if (text === "") return deleteRange(doc, block, from, to);
  let typed = text;
  if (block.kind === "cell") {
    typed = text.replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|");
  }
  // Typing ``` starts a code block, before it swallows the rest of the post.
  const isFence =
    block.kind === "paragraph" &&
    doc.source.slice(block.textFrom, block.textTo) + typed === "```" &&
    canChangeKind(block);
  if (isFence) {
    const code = "```\n\n```";
    return edit(
      replace(doc.source, block.from, block.to, code),
      block.from + 4,
    );
  }
  return replaceText(doc, block, from, to, typed);
}

/** Shift+Enter: a line break within the block. */
export function breakLine(
  doc: Doc,
  block: Block,
  from: number,
  to: number,
): Edit | null {
  if (block.kind === "heading") return null;
  if (block.kind === "cell") return replaceText(doc, block, from, to, "<br />");
  if (!isProse(block)) return splitBlock(doc, block, from, to);
  // A backslash with nothing after it would only be a backslash.
  if (to >= block.textTo) return replaceText(doc, block, from, to, "<br />");
  let start = from;
  while (start > block.textFrom && doc.source[start - 1] === " ") start -= 1;
  const text = `\\\n${getLinePrefix(doc.source, block)}`;
  return replaceText(doc, block, start, to, text);
}

/** Backspace: decides what one step back means at this position. */
export function deleteBackward(
  doc: Doc,
  block: Block,
  position: number,
): Edit | null {
  if (position <= block.textFrom) return joinBackward(doc, block);
  const token = block.tokens.find(
    ({ from, to }) => to === position && from < to,
  );
  if (!token) return null;
  const isHeadingMarker = token === block.tokens[0] && block.kind === "heading";
  const isWhole = token.role === "atom" || token.role === "break";
  if (isWhole || (isHeadingMarker && token.role === "marker")) {
    return deleteRange(doc, block, token.from, token.to);
  }
  return null;
}

export function deleteForward(
  doc: Doc,
  block: Block,
  position: number,
): Edit | null {
  if (position >= block.textTo) return joinForward(doc, block);
  const token = block.tokens.find(
    ({ from, to }) => from === position && from < to,
  );
  if (token?.role === "atom" || token?.role === "break") {
    return deleteRange(doc, block, token.from, token.to);
  }
  return null;
}

/** Whether the block can become a heading, list or quote. */
export function canChangeKind(block: Block): boolean {
  if (!isProse(block)) return false;
  return block.parents.every((name) => name === "p");
}

export function getProseKind(block: Block): ProseKind {
  if (block.kind === "heading") {
    if (block.level === 3) return "h3";
    if (block.level && block.level > 3) return "h4";
    return "h2";
  }
  if (block.item?.ordered) return "number";
  if (block.item) return "bullet";
  if (block.isQuote) return "quote";
  return "paragraph";
}

const PREFIXES: Record<ProseKind, string> = {
  paragraph: "",
  h2: "## ",
  h3: "### ",
  h4: "#### ",
  quote: "> ",
  bullet: "- ",
  number: "1. ",
};

export function setProseKind(
  doc: Doc,
  block: Block,
  cursor: number,
  kind: ProseKind,
): Edit | null {
  if (!canChangeKind(block)) return null;
  const { source, blocks } = doc;
  const index = blocks.findIndex(({ id }) => id === block.id);

  let textFrom = block.textFrom;
  const marker = block.tokens[0];
  if (block.kind === "heading" && marker?.role === "marker") {
    textFrom = marker.to;
  }
  let text = source.slice(textFrom, block.textTo);
  let lineBreak = "\n";
  if (kind === "quote") lineBreak = "\n> ";
  if (kind === "bullet") lineBreak = "\n  ";
  if (kind === "number") lineBreak = "\n   ";
  if (kind.startsWith("h")) lineBreak = " ";
  let offset = Math.max(0, cursor - textFrom);
  const beforeCursor = text.slice(0, offset);
  const relayed = (part: string) =>
    part.replace(/[ \t]*\r?\n[ \t>]*/g, lineBreak);
  text = relayed(text);
  offset = relayed(beforeCursor).length;

  let prefix = PREFIXES[kind];
  const before = source.slice(0, block.from);
  const after = source.slice(block.to);

  // Join a list right above, instead of starting another one.
  const above = blocks[index - 1];
  let gapBefore = "";
  let keepBefore = before.length;
  const isList = kind === "bullet" || kind === "number";
  if (isList && above?.item?.marker && getProseKind(above) === kind) {
    prefix = getNextMarker(above.item);
    keepBefore = above.to;
    const aboveLine = source.lastIndexOf("\n", above.from - 1) + 1;
    gapBefore = `\n${source.slice(aboveLine, above.from)}`;
  } else {
    gapBefore = getGapAfter(before);
  }
  const gapAfter = getGapBefore(after);

  const start = before.slice(0, keepBefore) + gapBefore + prefix;
  return edit(start + text + gapAfter + after, start.length + offset);
}

const MARKERS = { strong: "**", emphasis: "*" } as const;
export type Mark = keyof typeof MARKERS;

/** The text pieces that a selection covers. */
function getSelectedText(block: Block, from: number, to: number): Token[] {
  return block.tokens.filter((token) => {
    if (token.role !== "text") return false;
    if (from === to) return token.from <= from && token.to >= to;
    return token.from < to && token.to > from;
  });
}

export function hasMark(
  block: Block,
  from: number,
  to: number,
  mark: string,
): boolean {
  const selected = getSelectedText(block, from, to);
  return (
    selected.length > 0 && selected.every(({ marks }) => marks.includes(mark))
  );
}

/** Make the selection bold or italic, or undo that. */
export function toggleMark(
  doc: Doc,
  block: Block,
  selection: Selection,
  mark: Mark,
): Edit | null {
  if (!isProse(block) && block.kind !== "cell") return null;
  const { source } = doc;
  let from = Math.min(selection.anchor, selection.head);
  let to = Math.max(selection.anchor, selection.head);
  if (from === to) {
    // Without a selection, take the word at the cursor.
    while (from > block.textFrom && /[\p{L}\p{N}'’]/u.test(source[from - 1])) {
      from -= 1;
    }
    while (to < block.textTo && /[\p{L}\p{N}'’]/u.test(source[to])) to += 1;
  }
  while (from < to && /\s/.test(source[from])) from += 1;
  while (to > from && /\s/.test(source[to - 1])) to -= 1;
  if (from === to) return null;

  const isOn = hasMark(block, from, to, mark);
  // The pieces of this mark that the selection touches all go.
  const removed = block.tokens.filter((token) => {
    if (!token.side || token.marks.at(-1) !== mark) return false;
    const other = findOther(block.tokens, token);
    if (!other) return false;
    const start = Math.min(token.from, other.from);
    const end = Math.max(token.to, other.to);
    return start < to && end > from;
  });
  if (!isOn) {
    // Include all of what was partly bold already.
    for (const token of removed) {
      from = Math.min(from, token.from);
      to = Math.max(to, token.to);
    }
    // Don't cut through a link or other formatting.
    for (const token of block.tokens) {
      if (token.side !== "open" || removed.includes(token)) continue;
      const close = findOther(block.tokens, token);
      if (!close) continue;
      const startsInside = from >= token.to && from <= close.from;
      const endsInside = to >= token.to && to <= close.from;
      if (startsInside !== endsInside) {
        from = Math.min(from, token.from);
        to = Math.max(to, close.to);
      }
    }
  }

  let text = "";
  let position = from;
  const inside = removed.filter((t) => t.from >= from && t.to <= to);
  for (const token of inside) {
    text += source.slice(position, token.from);
    position = token.to;
  }
  text += source.slice(position, to);
  if (!isOn) {
    const open = MARKERS[mark];
    let next = replace(source, from, to, open + text + open);
    let start = from + open.length;
    // `**` next to punctuation doesn't always count as bold; tags do.
    const check = getBlocks(next).find((b) => holds(b, start));
    if (!check || !hasMark(check, start, start + text.length, mark)) {
      const tag = { strong: "b", emphasis: "i" }[mark];
      next = replace(source, from, to, `<${tag}>${text}</${tag}>`);
      start = from + tag.length + 2;
    }
    return {
      source: next,
      selection: { anchor: start, head: start + text.length },
    };
  }

  let next = source;
  let shift = 0;
  for (const token of [...removed].reverse()) {
    next = replace(next, token.from, token.to, "");
    if (token.to <= from) shift += token.to - token.from;
  }
  const start = from - shift;
  return {
    source: next,
    selection: { anchor: start, head: start + text.length },
  };
}

export interface NeededImport {
  name: string;
  path: string;
}

function withImport(result: Edit, needed?: NeededImport): Edit {
  if (!needed) return result;
  const source = addImport(result.source, needed.name, needed.path);
  const by = source.length - result.source.length;
  const { anchor, head } = result.selection;
  return { source, selection: { anchor: anchor + by, head: head + by } };
}

/** Put something in the text, in place of the selection. */
export function insertInline(
  doc: Doc,
  { from, to }: { from: number; to: number },
  code: string,
  needed?: NeededImport,
): Edit {
  const source = replace(doc.source, from, to, code);
  return withImport(edit(source, from + code.length), needed);
}

/** Put a new block after the one with the cursor, or in its place if empty. */
export function insertBlock(
  doc: Doc,
  block: Block | undefined,
  code: string,
  /** Where the cursor goes, counted from the start of the code. */
  cursor: number,
  needed?: NeededImport,
): Edit {
  const { source } = doc;
  const last = doc.blocks.at(-1)!;
  const target = block ?? last;
  let at = target.topEnd;
  let to = at;
  const isReplaced =
    target.kind === "paragraph" &&
    isEmpty(source, target) &&
    target.depth === 0 &&
    !target.isQuote &&
    target.parents.every((name) => name === "p");
  if (isReplaced) {
    at = target.from;
    to = target.to;
  }
  const before = source.slice(0, at);
  const after = source.slice(to);
  const start = getGapAfter(before);
  const end = getGapBefore(after);
  return withImport(
    edit(
      before + start + code + end + after,
      before.length + start.length + cursor,
    ),
    needed,
  );
}

/** Paste text. Blank lines in it start new blocks. */
export function pasteText(
  doc: Doc,
  block: Block,
  from: number,
  to: number,
  pasted: string,
): Edit {
  let text = pasted.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
  const selected = doc.source.slice(from, to);
  const isUrl = /^https?:\/\/\S+$/.test(text.trim());
  if (isUrl && selected.trim() !== "" && isProse(block)) {
    return edit(
      replace(doc.source, from, to, `[${selected}](${text.trim()})`),
      from + selected.length + text.trim().length + 4,
    );
  }
  if (block.kind === "cell") {
    text = text
      .trim()
      .replace(/\s*\n\s*/g, " ")
      .replace(/\|/g, "\\|");
  } else if (block.wrapper || block.item || block.isQuote) {
    // Blank lines would end the list or element around it.
    if (isProse(block)) text = text.trim().replace(/\s*\n\s*/g, " ");
  }
  return edit(replace(doc.source, from, to, text), from + text.length);
}

/** Make invalid MDX valid by treating `<` and `{` as ordinary text. */
export function escapeSource(doc: Doc, block: Block): Edit {
  const raw = doc.source.slice(block.from, block.to);
  const escaped = raw.replace(/(^|[^\\])([<{])/g, "$1\\$2");
  return edit(
    replace(doc.source, block.from, block.to, escaped),
    block.from + escaped.length,
  );
}

const EMPTY_ROW = (columns: number) => `|${"  |".repeat(columns)}`;

export function makeTable(rows: number, columns: number): string {
  const lines = [EMPTY_ROW(columns), `|${" - |".repeat(columns)}`];
  for (let row = 1; row < rows; row += 1) lines.push(EMPTY_ROW(columns));
  return lines.join("\n");
}

export function addTableRow(doc: Doc, cell: Block): Edit {
  const { end, start } = cell.table!;
  const columns = doc.blocks.filter(
    (b) => b.table?.start === start && b.table.row === 0,
  ).length;
  const row = `\n${EMPTY_ROW(columns)}`;
  return edit(replace(doc.source, end, end, row), end + 3);
}

export function addTableColumn(doc: Doc, cell: Block): Edit {
  const { start, end } = cell.table!;
  const lines = doc.source.slice(start, end).split("\n");
  const wider = lines.map((line, index) => {
    let text = line.trimEnd();
    if (!text.endsWith("|") || text.endsWith("\\|")) text += " |";
    if (index === 1) return `${text} - |`;
    return `${text}  |`;
  });
  return edit(
    replace(doc.source, start, end, wider.join("\n")),
    start + wider[0].length - 2,
  );
}

/** What an input event changed, as one replacement. */
export function diffText(
  before: string,
  after: string,
  /** The cursor in the new text, which settles where "aa" got its last a. */
  cursor: number,
): { from: number; to: number; text: string } {
  const mostEnd = Math.min(before.length, after.length - cursor);
  let end = 0;
  while (end < mostEnd && before.at(-1 - end) === after.at(-1 - end)) end += 1;
  const mostStart = Math.min(before.length, after.length) - end;
  let start = 0;
  while (start < mostStart && before[start] === after[start]) start += 1;
  return {
    from: start,
    to: before.length - end,
    text: after.slice(start, after.length - end),
  };
}
