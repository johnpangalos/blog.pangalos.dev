import { hasText, type Block } from "../../../../lib/editor/blocks";
import { caretAt } from "../../../../lib/editor/commands";
import {
  getCursorBox,
  isWritten,
  readEnds,
  readSelection,
} from "../../../../lib/editor/dom";
import type { EditorStore } from "../../../../lib/editor/store";

export function getElement(
  root: HTMLElement,
  block: Block,
): HTMLElement | null {
  return root.querySelector(`[data-block="${block.id}"]`);
}

function getBlockOf(store: EditorStore, element: Element): Block | null {
  const id = Number((element as HTMLElement).dataset.block);
  return store.getState().blocks.find((block) => block.id === id) ?? null;
}

/** The block that an event is about. */
export function findBlock(
  root: HTMLElement,
  store: EditorStore,
  target: EventTarget | null,
): { element: HTMLElement; block: Block } | null {
  if (!(target instanceof Element)) return null;
  let element = target.closest<HTMLElement>("[data-block]");
  // The post is one editable element, so typing is about where the cursor is.
  if (target === root) element = readEnds(root)?.head ?? null;
  if (!element || !root.contains(element)) return null;
  const block = getBlockOf(store, element);
  if (!block) return null;
  return { element, block };
}

/** Markdown syntax only shows in the block with the cursor. */
export function setActive(root: HTMLElement, element: HTMLElement | null) {
  for (const old of root.querySelectorAll("[data-active]")) {
    if (old !== element) old.removeAttribute("data-active");
  }
  element?.setAttribute("data-active", "");
}

/** Tell the store what is selected on screen. */
export function followSelection(root: HTMLElement, store: EditorStore) {
  const { activeElement } = document;
  if (activeElement !== root) {
    const found = findBlock(root, store, activeElement);
    if (found) store.select(caretAt(found.block.from));
    return;
  }
  if (store.getState().range && isWritten()) return;
  const ends = readEnds(root);
  if (!ends) return;
  const anchor = getBlockOf(store, ends.anchor);
  const head = getBlockOf(store, ends.head);
  if (!anchor || !head) return;
  const isCaret = document.getSelection()!.isCollapsed;
  if (anchor !== head || (!hasText(head) && !isCaret)) {
    setActive(root, null);
    store.selectBlocks(anchor.id, head.id);
    return;
  }
  const selection = readSelection(ends.head);
  if (!hasText(head) || !selection) {
    // Next to a block is no place for the cursor.
    let position = head.from;
    if (hasText(head)) position = head.textFrom;
    store.requestCursor(caretAt(position));
    return;
  }
  setActive(root, ends.head);
  store.select({
    anchor: head.textFrom + selection.anchor,
    head: head.textFrom + selection.head,
  });
}

/** Whether the cursor is on the first or last line of its block. */
export function isOnEdge(
  element: HTMLElement,
  side: "top" | "bottom",
): boolean {
  const box = getCursorBox(element);
  if (!box) return true;
  const range = document.createRange();
  range.selectNodeContents(element);
  const text = range.getBoundingClientRect();
  if (side === "top") return box.top - text.top < box.height * 0.7;
  return text.bottom - box.bottom < box.height * 0.7;
}

const VIEW_MARGIN = 16;

/** Keep the cursor clear of the toolbar, and of the keyboard of a phone. */
export function revealCursor(element: HTMLElement) {
  const box = getCursorBox(element) ?? element.getBoundingClientRect();
  const bar = element
    .closest("[data-editor]")
    ?.querySelector("[role=toolbar]")
    ?.getBoundingClientRect();
  // The part of the page above the keyboard. Browsers disagree on what the
  // place of an element counts from, but it is the same for the page itself.
  const page = document.documentElement.getBoundingClientRect();
  const view = window.visualViewport;
  let viewTop = 0;
  let viewBottom = window.innerHeight;
  if (view) {
    viewTop = page.top + view.pageTop;
    viewBottom = viewTop + view.height;
  }
  const top = Math.max(viewTop, bar?.bottom ?? 0) + VIEW_MARGIN;
  const bottom = viewBottom - VIEW_MARGIN;
  if (box.top < top) window.scrollBy(0, box.top - top);
  else if (box.bottom > bottom) {
    window.scrollBy(0, Math.min(box.bottom - bottom, box.top - top));
  }
}
