import { useEffect, type RefObject } from "react";
import type { Block } from "../../../../lib/editor/blocks";
import {
  caretAt,
  getBlocksSource,
  replaceBlocks,
} from "../../../../lib/editor/commands";
import type { EditorStore } from "../../../../lib/editor/store";

/**
 * Selects whole blocks. Browsers keep a text selection inside the block that
 * it started in, so dragging or extending it any further ends up here.
 */
export function useBlockSelection(
  rootRef: RefObject<HTMLElement | null>,
  store: EditorStore,
) {
  useEffect(() => {
    const root = rootRef.current!;
    let dragged: Block | null = null;

    function findAt(target: Element | null): Block | null {
      const element = target?.closest<HTMLElement>("[data-block]");
      if (!element || !root.contains(element)) return null;
      const id = Number(element.dataset.block);
      return store.getState().blocks.find((block) => block.id === id) ?? null;
    }

    function select(anchor: number, head: number) {
      store.selectBlocks(anchor, head);
      document.getSelection()?.removeAllRanges();
      // Takes the cursor out of the text, but still gets the keys.
      root.focus({ preventScroll: true });
    }

    function selectAll() {
      const blocks = store
        .getState()
        .blocks.filter((block) => block.kind !== "setup");
      select(blocks[0].id, blocks.at(-1)!.id);
    }

    function handlePointerDown(e: PointerEvent) {
      const block = findAt(e.target as Element);
      dragged = null;
      if (!block || e.pointerType !== "mouse" || e.button !== 0) return;
      const current = store.getBlock();
      if (e.shiftKey && current && current.id !== block.id) {
        e.preventDefault();
        select(current.id, block.id);
        return;
      }
      dragged = block;
    }

    function handlePointerMove(e: PointerEvent) {
      if (!dragged) return;
      if ((e.buttons & 1) === 0) {
        dragged = null;
        return;
      }
      const over = findAt(document.elementFromPoint(e.clientX, e.clientY));
      const { range } = store.getState();
      if (!over || (over.id === dragged.id && !range)) return;
      e.preventDefault();
      select(dragged.id, over.id);
    }

    function stopDragging() {
      dragged = null;
    }

    // A click follows on the drag, and would put the cursor back.
    function handleMouseDown(e: MouseEvent) {
      if (e.shiftKey && store.getState().range) e.preventDefault();
    }

    function getHead(): Block | undefined {
      const { range, blocks } = store.getState();
      return blocks.find((block) => block.id === range?.head);
    }

    function handleKeyDown(e: KeyboardEvent) {
      const { range, blocks } = store.getState();
      const isModified = e.metaKey || e.ctrlKey;
      const isSelectAll = isModified && e.key.toLowerCase() === "a";
      const isVertical = e.key === "ArrowUp" || e.key === "ArrowDown";
      if (!range) {
        // The second time, once the text of a block is selected.
        const { selection } = store.getState();
        const block = store.getBlock();
        if (!isSelectAll || !block || !selection) return;
        const { anchor, head } = selection;
        const length = Math.abs(anchor - head);
        if (length < block.textTo - block.textFrom) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        selectAll();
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
        let step = 1;
        if (e.key === "ArrowUp") step = -1;
        const next = blocks[blocks.indexOf(getHead()!) + step];
        if (next && next.kind !== "setup") select(range.anchor, next.id);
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

    function handleClipboard(e: ClipboardEvent) {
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

    // In the capture phase, so before the editor's own handling.
    root.addEventListener("pointerdown", handlePointerDown);
    root.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("pointermove", handlePointerMove);
    document.addEventListener("pointerup", stopDragging);
    document.addEventListener("pointercancel", stopDragging);
    root.addEventListener("keydown", handleKeyDown, true);
    root.addEventListener("copy", handleClipboard, true);
    root.addEventListener("cut", handleClipboard, true);
    root.addEventListener("paste", handleClipboard, true);
    return () => {
      root.removeEventListener("pointerdown", handlePointerDown);
      root.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerup", stopDragging);
      document.removeEventListener("pointercancel", stopDragging);
      root.removeEventListener("keydown", handleKeyDown, true);
      root.removeEventListener("copy", handleClipboard, true);
      root.removeEventListener("cut", handleClipboard, true);
      root.removeEventListener("paste", handleClipboard, true);
    };
  }, [rootRef, store]);
}
