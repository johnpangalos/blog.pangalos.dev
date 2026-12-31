import { useEffect, type RefObject } from "react";
import { flushSync } from "react-dom";
import { hasText, type Block } from "../../../../lib/editor/blocks";
import {
  caretAt,
  clearBlocks,
  getBlocksSource,
  replaceBlocks,
} from "../../../../lib/editor/commands";
import { isWritten, selectElements } from "../../../../lib/editor/dom";
import type { EditorStore } from "../../../../lib/editor/store";
import {
  findBlock,
  followSelection,
  getElement,
  isOnEdge,
  revealCursor,
  setActive,
} from "./cursor";

const SNAP_DELAY = 250;

/**
 * What can be done with a selection of several blocks. It always takes whole
 * blocks, so that no edit can leave half of a list, table or component.
 */
export function useBlockSelection(
  rootRef: RefObject<HTMLElement | null>,
  store: EditorStore,
  /** Changes when there is a new root element. */
  generation: number,
) {
  useEffect(() => {
    const root = rootRef.current!;

    function select(anchor: Block, head: Block) {
      const { blocks } = store.getState();
      const first = getElement(root, anchor);
      const last = getElement(root, head);
      if (!first || !last) return;
      store.selectBlocks(anchor.id, head.id);
      setActive(root, null);
      const isBackward = blocks.indexOf(anchor) > blocks.indexOf(head);
      selectElements(first, last, isBackward);
    }

    function selectAll() {
      const blocks = store
        .getState()
        .blocks.filter((block) => block.kind !== "setup");
      select(blocks[0], blocks.at(-1)!);
    }

    /** Shift and an arrow at the edge of a block: on to the next one. */
    function extend(e: KeyboardEvent, from: Block) {
      const { range, blocks } = store.getState();
      let step = 1;
      if (e.key === "ArrowUp") step = -1;
      const next = blocks[blocks.indexOf(from) + step];
      if (!next || next.kind === "setup") return;
      e.preventDefault();
      const anchor = blocks.find((block) => block.id === range?.anchor) ?? from;
      select(anchor, next);
      revealCursor(getElement(root, next)!);
    }

    function handleKeyInText(e: KeyboardEvent, isSelectAll: boolean) {
      const found = findBlock(root, store, e.target);
      if (!found) return;
      const { block, element } = found;
      if (isSelectAll) {
        // The second time, once the text of a block is selected.
        const { selection } = store.getState();
        if (!selection) return;
        const length = Math.abs(selection.anchor - selection.head);
        if (length < block.textTo - block.textFrom) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        selectAll();
        return;
      }
      if (!e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
      let isLeaving = false;
      if (e.key === "ArrowUp") isLeaving = isOnEdge(element, "top");
      if (e.key === "ArrowDown") isLeaving = isOnEdge(element, "bottom");
      if (!hasText(block)) isLeaving = e.key.startsWith("Arrow");
      if (isLeaving) extend(e, block);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.target instanceof HTMLInputElement) return;
      followSelection(root, store);
      const { range, blocks } = store.getState();
      const isModified = e.metaKey || e.ctrlKey;
      const isSelectAll = isModified && e.key.toLowerCase() === "a";
      const isVertical = e.key === "ArrowUp" || e.key === "ArrowDown";
      if (!range) {
        handleKeyInText(e, isSelectAll);
        return;
      }

      // Undo, copy and the like work as usual.
      if (isModified && !isSelectAll) return;
      e.stopImmediatePropagation();
      const selected = store.getSelectedBlocks();
      if (selected.length === 0) return;
      if (isSelectAll) {
        e.preventDefault();
        selectAll();
      } else if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        store.apply(replaceBlocks(store.getState(), selected));
      } else if (isVertical && e.shiftKey) {
        e.preventDefault();
        extend(
          e,
          blocks.find((block) => block.id === range.head)!,
        );
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        store.requestCursor(caretAt(selected[0].textFrom));
      } else if (e.key.startsWith("Arrow") || e.key === "Escape") {
        e.preventDefault();
        store.requestCursor(caretAt(selected.at(-1)!.textTo));
      } else if (e.key.length === 1 && !e.altKey) {
        e.preventDefault();
        store.apply(replaceBlocks(store.getState(), selected, e.key));
      }
    }

    /** Phones say little about keys, so this is what counts there. */
    function handleBeforeInput(e: InputEvent) {
      if (e.target !== root || e.isComposing) return;
      followSelection(root, store);
      const selected = store.getSelectedBlocks();
      if (selected.length === 0 || e.inputType.startsWith("history")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.inputType.startsWith("format")) return;
      const text = e.data ?? e.dataTransfer?.getData("text/plain") ?? "";
      store.apply(replaceBlocks(store.getState(), selected, text));
    }

    /** What a composed word does to the page can't be prevented. */
    function handleCompositionStart() {
      const selected = store.getSelectedBlocks();
      if (selected.length === 0) return;
      flushSync(() => store.apply(clearBlocks(store.getState(), selected)));
    }

    function handleClipboard(e: ClipboardEvent) {
      if (e.target instanceof HTMLInputElement) return;
      followSelection(root, store);
      const selected = store.getSelectedBlocks();
      if (selected.length === 0 || !e.clipboardData) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const doc = store.getState();
      if (e.type === "paste") {
        const text = e.clipboardData.getData("text/plain").trim();
        if (text) store.apply(replaceBlocks(doc, selected, text));
        return;
      }
      e.clipboardData.setData("text/plain", getBlocksSource(doc, selected));
      if (e.type === "cut") store.apply(replaceBlocks(doc, selected));
    }

    // iOS always shows what exactly is selected, so make that the whole blocks,
    // once the finger rests. A mouse is still busy then, and needs no help.
    let isTouch = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function handlePointerDown(e: PointerEvent) {
      isTouch = e.pointerType === "touch";
    }
    function handleSelectionChange() {
      clearTimeout(timer);
      if (isTouch) timer = setTimeout(snap, SNAP_DELAY);
    }
    function snap() {
      const { range, blocks } = store.getState();
      if (!range || isWritten() || document.activeElement !== root) return;
      const anchor = blocks.find((block) => block.id === range.anchor);
      const head = blocks.find((block) => block.id === range.head);
      if (anchor && head) select(anchor, head);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("selectionchange", handleSelectionChange);
    // In the capture phase, so before the editor's own handling.
    root.addEventListener("keydown", handleKeyDown, true);
    root.addEventListener("beforeinput", handleBeforeInput, true);
    root.addEventListener("compositionstart", handleCompositionStart, true);
    root.addEventListener("copy", handleClipboard, true);
    root.addEventListener("cut", handleClipboard, true);
    root.addEventListener("paste", handleClipboard, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("selectionchange", handleSelectionChange);
      root.removeEventListener("keydown", handleKeyDown, true);
      root.removeEventListener("beforeinput", handleBeforeInput, true);
      root.removeEventListener(
        "compositionstart",
        handleCompositionStart,
        true,
      );
      root.removeEventListener("copy", handleClipboard, true);
      root.removeEventListener("cut", handleClipboard, true);
      root.removeEventListener("paste", handleClipboard, true);
    };
  }, [rootRef, store, generation]);
}
