import type { Block } from "./blocks";
import { ATOM, FILLER, type Token } from "./tokens";

/**
 * The browser does the typing. This file draws a block's tokens in an editable
 * element, and reads back what the browser made of it.
 */

/** What an element shows, and where each character is in the block's source. */
interface Shown {
  text: string;
  /** Source position per character, counted from the start of the block. */
  positions: number[];
}

const shownIn = new WeakMap<Node, Shown>();

function getShownText(tokens: Token[]): string {
  return tokens.map((token) => token.text).join("");
}

function getShown(block: Block): Shown {
  const positions: number[] = [];
  for (const { role, from, to, text } of block.tokens) {
    const start = from - block.textFrom;
    const isExact = role === "text" || role === "marker";
    for (let i = 0; i < text.length; i += 1) {
      if (isExact) positions.push(start + i);
      else positions.push(start);
    }
    if (isExact && text.length !== to - from) throw new Error("Bad token");
  }
  positions.push(block.textTo - block.textFrom);
  return { text: getShownText(block.tokens), positions };
}

function makeFiller(): HTMLBRElement {
  const br = document.createElement("br");
  br.dataset.filler = "";
  return br;
}

export type AtomRenderer = (token: Token) => HTMLElement;

function draw(block: Block, renderAtom: AtomRenderer): DocumentFragment {
  const fragment = document.createDocumentFragment();
  let previousClass: string | null = null;
  let last: Text | null = null;
  block.tokens.forEach((token, index) => {
    if (token.role === "atom") {
      const element = renderAtom(token);
      element.contentEditable = "false";
      element.dataset.atom = String(index);
      fragment.append(element);
      last = null;
      return;
    }
    if (token.role === "break") {
      fragment.append(document.createElement("br"));
      last = null;
      return;
    }
    const classes = token.marks.map((mark) => `mdx-${mark}`);
    if (token.role === "marker") classes.push("mdx-marker");
    const className = classes.join(" ");
    // One text node for text that looks the same, as the browser would have.
    if (last && className === previousClass) {
      last.data += token.text;
      return;
    }
    last = document.createTextNode(token.text);
    previousClass = className;
    if (className === "") {
      fragment.append(last);
      return;
    }
    const span = document.createElement("span");
    span.className = className;
    span.append(last);
    fragment.append(span);
  });
  const text = getShownText(block.tokens);
  // An empty last line has no height, so nowhere for the cursor to go.
  if (text === "" || text.endsWith("\n")) fragment.append(makeFiller());
  return fragment;
}

/** Make an element show a block. Does nothing when it already does. */
export function syncElement(
  element: HTMLElement,
  block: Block,
  renderAtom: AtomRenderer,
) {
  const fragment = draw(block, renderAtom);
  const container = document.createElement("div");
  container.append(fragment);
  if (container.innerHTML !== element.innerHTML) {
    element.replaceChildren(...container.childNodes);
  }
  shownIn.set(element, getShown(block));
}

function readNode(node: Node): string {
  if (node instanceof Text) return node.data;
  if (!(node instanceof HTMLElement)) return "";
  if (node.dataset.atom !== undefined) return ATOM;
  if (node.nodeName === "BR") {
    if (node.dataset.filler !== undefined) return "";
    return "\n";
  }
  return [...node.childNodes].map(readNode).join("");
}

function readElement(element: HTMLElement): string {
  return [...element.childNodes].map(readNode).join("");
}

/** Count the characters before a point in the page. */
function getTextOffset(
  element: HTMLElement,
  node: Node,
  offset: number,
): number {
  let count = 0;
  let current = node;
  if (node instanceof Text) count = offset;
  else {
    for (const child of [...node.childNodes].slice(0, offset)) {
      count += readNode(child).length;
    }
  }
  while (current !== element) {
    const parent = current.parentNode;
    if (!parent) return 0;
    // Inside an atom there is no position but the ones around it.
    if (current instanceof HTMLElement && current.dataset.atom !== undefined) {
      count = Math.min(count, 1);
    }
    for (const sibling of parent.childNodes) {
      if (sibling === current) break;
      count += readNode(sibling).length;
    }
    current = parent;
  }
  return count;
}

/** Text nodes, line breaks and atoms, in order. */
function getLeaves(node: Node): Node[] {
  return [...node.childNodes].flatMap((child) => {
    const isGroup =
      child instanceof HTMLElement &&
      child.dataset.atom === undefined &&
      child.nodeName !== "BR";
    if (isGroup) return getLeaves(child);
    return [child];
  });
}

function findPoint(
  element: HTMLElement,
  offset: number,
): { node: Node; offset: number } {
  let rest = offset;
  const leaves = getLeaves(element);
  for (const [index, leaf] of leaves.entries()) {
    const { length } = readNode(leaf);
    if (leaf instanceof Text) {
      // After a line break, the cursor belongs on the next line.
      const isNextLine =
        rest === length &&
        leaf.data.endsWith("\n") &&
        index + 1 < leaves.length;
      if (rest <= length && !isNextLine) return { node: leaf, offset: rest };
    } else if (rest === 0) {
      const parent = leaf.parentNode!;
      return {
        node: parent,
        offset: [...parent.childNodes].indexOf(leaf as ChildNode),
      };
    }
    rest -= length;
  }
  return { node: element, offset: element.childNodes.length };
}

/** Source positions of the selection in an element, from the block's start. */
export function readSelection(
  element: HTMLElement,
): { anchor: number; head: number } | null {
  const selection = document.getSelection();
  const shown = shownIn.get(element);
  if (!selection || !shown) return null;
  const { anchorNode, focusNode, anchorOffset, focusOffset } = selection;
  if (!element.contains(anchorNode) || !element.contains(focusNode)) {
    return null;
  }
  const anchor = getTextOffset(element, anchorNode!, anchorOffset);
  const head = getTextOffset(element, focusNode!, focusOffset);
  return {
    anchor: shown.positions[Math.min(anchor, shown.text.length)],
    head: shown.positions[Math.min(head, shown.text.length)],
  };
}

function getLength(node: Node): number {
  if (node instanceof Text) return node.data.length;
  return node.childNodes.length;
}

/** Safari can keep a cursor past the end of an element that was redrawn. */
function isStale(selection: globalThis.Selection): boolean {
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  if (!anchorNode || !focusNode) return true;
  return (
    anchorOffset > getLength(anchorNode) || focusOffset > getLength(focusNode)
  );
}

/** Where the cursor is on screen; null when it has no height there. */
export function getCursorBox(element: HTMLElement): DOMRect | null {
  const selection = document.getSelection();
  const node = selection?.focusNode;
  if (!selection || !node || !element.contains(node)) return null;
  const range = document.createRange();
  range.setStart(node, Math.min(selection.focusOffset, getLength(node)));
  const box = range.getBoundingClientRect();
  if (box.height === 0) return null;
  return box;
}

/** Put the cursor on screen at a source position, unless it is there. */
export function writeSelection(
  element: HTMLElement,
  selection: { anchor: number; head: number },
) {
  const current = readSelection(element);
  const onScreen = document.getSelection();
  if (document.activeElement !== element) element.focus();
  else if (
    onScreen &&
    !isStale(onScreen) &&
    current?.anchor === selection.anchor &&
    current.head === selection.head
  ) {
    return;
  }
  const { positions } = shownIn.get(element)!;
  const find = (position: number) => {
    const offset = positions.findIndex((p) => p >= position);
    return findPoint(element, Math.max(0, offset));
  };
  const anchor = find(selection.anchor);
  const head = find(selection.head);
  onScreen?.setBaseAndExtent(
    anchor.node,
    anchor.offset,
    head.node,
    head.offset,
  );
}

/** What the browser changed in an element, as a source edit. */
export function readChange(
  element: HTMLElement,
  diff: (
    before: string,
    after: string,
    cursor: number,
  ) => { from: number; to: number; text: string },
): { from: number; to: number; text: string } | null {
  const shown = shownIn.get(element);
  if (!shown) return null;
  const after = readElement(element);
  const selection = document.getSelection();
  let cursor = after.length;
  if (selection?.focusNode && element.contains(selection.focusNode)) {
    cursor = getTextOffset(element, selection.focusNode, selection.focusOffset);
  }
  const change = diff(shown.text, after, cursor);
  const from = shown.positions[change.from];
  const to = shown.positions[change.to];

  // While a phone keyboard is composing a word the element isn't redrawn, so
  // keep track of what it shows from here.
  const by = change.text.length - (to - from);
  shownIn.set(element, {
    text: after,
    positions: [
      ...shown.positions.slice(0, change.from),
      ...[...Array(change.text.length).keys()].map((i) => from + i),
      ...shown.positions.slice(change.to).map((position) => position + by),
    ],
  });

  const text = change.text
    .replaceAll(FILLER, "")
    .replaceAll(ATOM, "")
    .replaceAll("\u00a0", " ");
  if (text === "" && from === to) return null;
  return { from, to, text };
}
