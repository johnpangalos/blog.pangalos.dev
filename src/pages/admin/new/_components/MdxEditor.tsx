import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { hasText, isEmpty, type Block } from "../../../../lib/editor/blocks";
import {
  addTableColumn,
  addTableRow,
  breakLine,
  caretAt,
  deleteBackward,
  deleteForward,
  deleteRange,
  diffText,
  escapeSource,
  insertBlock,
  pasteText,
  removeBlock,
  replace,
  splitBlock,
  toggleMark,
  typeText,
  type Edit,
} from "../../../../lib/editor/commands";
import {
  getCursorBox,
  readChange,
  readSelection,
  syncElement,
  writeSelection,
} from "../../../../lib/editor/dom";
import { startOf, type MdxNode } from "../../../../lib/editor/mdx";
import type { EditorStore } from "../../../../lib/editor/store";
import { renderAtom } from "./atoms";
import { Card, getCardLabel } from "./Card";
import "./editor.css";
import type { PopoverRequest } from "./FieldsPopover";
import { requestEdit } from "./popovers";
import { useBlockSelection } from "./useBlockSelection";

type OpenPopover = (request: PopoverRequest) => void;

const IS_MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "");

export function isShortcut(e: KeyboardEvent, key: string): boolean {
  let modifier = e.ctrlKey;
  if (IS_MAC) modifier = e.metaKey;
  return modifier && !e.altKey && e.key.toLowerCase() === key;
}

function getElement(root: HTMLElement, block: Block): HTMLElement | null {
  return root.querySelector(`[data-block="${block.id}"]`);
}

/** Everything about a block that its element depends on. */
function getSignature(block: Block, source: string): string {
  const { kind, level, item, depth, isQuote, parents, error, table } = block;
  return JSON.stringify([
    kind,
    level,
    item,
    depth,
    isQuote,
    parents,
    error,
    table?.row,
    table?.column,
    source.slice(block.textFrom, block.textTo),
  ]);
}

const EditableText = memo(
  function EditableText({
    block,
    label,
    placeholder,
    isComposing,
  }: {
    block: Block;
    signature: string;
    label: string;
    placeholder?: string;
    isComposing: RefObject<boolean>;
  }) {
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
      const element = ref.current!;
      // Redrawing would cancel the word that a phone keyboard is working on.
      if (isComposing.current && element === document.activeElement) return;
      syncElement(element, block, renderAtom);
    });
    return (
      <div
        ref={ref}
        className="mdx-text"
        data-block={block.id}
        data-placeholder={placeholder}
        role="textbox"
        aria-label={label}
        aria-multiline="true"
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        spellCheck={block.kind !== "code"}
      />
    );
  },
  (a, b) =>
    a.signature === b.signature &&
    a.label === b.label &&
    a.placeholder === b.placeholder &&
    a.block.id === b.block.id,
);

function getLabel(block: Block): string {
  if (block.kind === "heading") return `Heading ${block.level}`;
  if (block.kind === "code") return "Code";
  if (block.kind === "cell") return "Table cell";
  if (block.kind === "raw") return "MDX source";
  if (block.item) return "List item";
  if (block.isQuote) return "Quote";
  return "Paragraph";
}

function getBullet(block: Block): string | null {
  if (!block.item) return null;
  if (/\[[xX]\]/.test(block.item.marker)) return "☑";
  if (/\[ \]/.test(block.item.marker)) return "☐";
  if (block.item.ordered) return `${block.item.number}.`;
  return "•";
}

function CodeHeader({ block, store }: { block: Block; store: EditorStore }) {
  const { node } = block;
  let language = "";
  if (node?.type === "code") {
    language = [node.lang, node.meta].filter(Boolean).join(" ");
  }

  function save(value: string) {
    if (value === language || !node) return;
    const { source } = store.getState();
    const from = startOf(node);
    const line = source.slice(from, source.indexOf("\n", from));
    const fence = /^(`+|~+)/.exec(line)![0];
    const next = replace(
      source,
      from,
      from + line.length,
      fence + value.replaceAll("`", "").trim(),
    );
    store.apply({ source: next, selection: caretAt(block.textFrom) });
  }

  return (
    <div className="flex items-center justify-between px-4 pt-2 font-sans text-xs text-stone-400">
      <input
        key={language}
        aria-label="Language"
        defaultValue={language}
        placeholder="language"
        autoCapitalize="off"
        autoComplete="off"
        onBlur={(e) => save(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        className="w-32 bg-transparent py-1 text-base outline-none placeholder:text-stone-500 focus:text-white sm:text-xs"
      />
      <button
        type="button"
        onClick={() => store.apply(removeBlock(store.getState(), block))}
        className="px-1 py-1 hover:text-white"
      >
        Remove
      </button>
    </div>
  );
}

function TableView({
  cells,
  isSelected,
  store,
  renderText,
}: {
  cells: Block[];
  isSelected: boolean;
  store: EditorStore;
  renderText: (block: Block) => React.ReactNode;
}) {
  const rows: Block[][] = [];
  for (const cell of cells) {
    const { row } = cell.table!;
    rows[row] ??= [];
    rows[row].push(cell);
  }
  const buttons: [string, (cell: Block) => Edit][] = [
    ["Add row", (cell) => addTableRow(store.getState(), cell)],
    ["Add column", (cell) => addTableColumn(store.getState(), cell)],
    ["Remove table", (cell) => removeBlock(store.getState(), cell)],
  ];
  return (
    <div className="mdx-block" data-selected={isSelected || undefined}>
      <table className="mdx-table">
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell) => (
                <td key={cell.id}>{renderText(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-1 flex gap-4 font-sans text-xs text-stone-500 dark:text-stone-400">
        {buttons.map(([label, command]) => (
          <button
            key={label}
            type="button"
            onClick={() => store.apply(command(cells[0]))}
            className="py-1 hover:underline"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Whether the cursor is on the first or last line of its element. */
function isOnEdge(element: HTMLElement, side: "top" | "bottom"): boolean {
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
function revealCursor(element: HTMLElement) {
  const box = getCursorBox(element) ?? element.getBoundingClientRect();
  const bar = element
    .closest("[data-editor]")
    ?.querySelector("[role=toolbar]")
    ?.getBoundingClientRect();
  const top = Math.max(0, bar?.bottom ?? 0) + VIEW_MARGIN;
  const view = window.visualViewport;
  let bottom = window.innerHeight - VIEW_MARGIN;
  if (view) bottom = view.offsetTop + view.height - VIEW_MARGIN;
  if (box.top < top) window.scrollBy(0, box.top - top);
  else if (box.bottom > bottom) {
    window.scrollBy(0, Math.min(box.bottom - bottom, box.top - top));
  }
}

export default function MdxEditor({
  store,
  openPopover,
}: {
  store: EditorStore;
  openPopover: OpenPopover;
}) {
  const { source, blocks, cursorRequest } = useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  useBlockSelection(rootRef, store);
  const selected = new Set(store.getSelectedBlocks());
  const isComposing = useRef(false);
  const handled = useRef(cursorRequest);

  // Runs after the elements show the new blocks.
  useLayoutEffect(() => {
    if (handled.current === cursorRequest) return;
    handled.current = cursorRequest;
    const { selection } = store.getState();
    const block = store.getBlock();
    if (isComposing.current || !selection || !block) return;
    const element = getElement(rootRef.current!, block);
    if (!element) return;
    if (!hasText(block)) {
      element.focus({ preventScroll: true });
      revealCursor(element);
      return;
    }
    // Also when the block is the same: the browser may have changed the page.
    syncElement(element, block, renderAtom);
    const { textFrom, textTo } = block;
    const clamp = (position: number) =>
      Math.min(Math.max(position, textFrom), textTo) - textFrom;
    writeSelection(element, {
      anchor: clamp(selection.anchor),
      head: clamp(selection.head),
    });
    revealCursor(element);
  }, [cursorRequest, store]);

  const openPopoverRef = useRef(openPopover);
  useEffect(() => {
    openPopoverRef.current = openPopover;
  });

  useEffect(() => {
    const root = rootRef.current!;

    function find(target: EventTarget | null): {
      element: HTMLElement;
      block: Block;
    } | null {
      if (!(target instanceof Node)) return null;
      let start: Element | null = target.parentElement;
      if (target instanceof Element) start = target;
      const element = start?.closest<HTMLElement>("[data-block]");
      if (!element || !root.contains(element)) return null;
      const id = Number(element.dataset.block);
      const block = store.getState().blocks.find((b) => b.id === id);
      if (!block) return null;
      return { element, block };
    }

    /** The selection in a block, as positions in the source. */
    function getRange(element: HTMLElement, block: Block) {
      const relative = readSelection(element);
      const anchor = block.textFrom + (relative?.anchor ?? 0);
      const head = block.textFrom + (relative?.head ?? 0);
      return {
        anchor,
        head,
        from: Math.min(anchor, head),
        to: Math.max(anchor, head),
      };
    }

    function moveToCell(block: Block, by: number, isRow: boolean): boolean {
      const { blocks } = store.getState();
      const cells = blocks.filter((b) => b.table?.start === block.table?.start);
      let next = cells[cells.indexOf(block) + by];
      if (isRow) {
        next = cells.find(
          ({ table }) =>
            table!.row === block.table!.row + by &&
            table!.column === block.table!.column,
        )!;
      }
      if (!next) return false;
      store.requestCursor(caretAt(next.textTo));
      return true;
    }

    // Browsers call Enter a line break here, with or without Shift. Phones say
    // that Shift is down when a capital comes next, so only trust a real key.
    let isShiftDown = false;
    function trackShift(e: KeyboardEvent) {
      if (e.key === "Shift") isShiftDown = e.type === "keydown";
      else if (!e.shiftKey) isShiftDown = false;
    }

    function handleEnter(element: HTMLElement, block: Block) {
      const doc = store.getState();
      const { from, to } = getRange(element, block);
      let edit: Edit | null;
      if (isShiftDown) edit = breakLine(doc, block, from, to);
      else if (block.kind !== "cell") edit = splitBlock(doc, block, from, to);
      else {
        if (moveToCell(block, 1, true)) return;
        edit = addTableRow(doc, block);
      }
      if (edit) store.apply(edit);
    }

    function handleBeforeInput(e: InputEvent) {
      const found = find(e.target);
      if (!found) return;
      const { block, element } = found;
      const doc = store.getState();
      const { from, to, anchor, head } = getRange(element, block);
      let edit: Edit | null = null;

      switch (e.inputType) {
        case "historyUndo":
          e.preventDefault();
          store.undo();
          return;
        case "historyRedo":
          e.preventDefault();
          store.redo();
          return;
        case "formatBold":
        case "formatItalic": {
          e.preventDefault();
          let mark: "strong" | "emphasis" = "strong";
          if (e.inputType === "formatItalic") mark = "emphasis";
          edit = toggleMark(doc, block, { anchor, head }, mark);
          if (edit) store.apply(edit);
          return;
        }
        case "insertParagraph":
        case "insertLineBreak":
          e.preventDefault();
          handleEnter(element, block);
          return;
      }

      if (!e.inputType.startsWith("delete")) return;
      if (e.isComposing || e.inputType === "deleteByDrag") return;
      const isForward = e.inputType.endsWith("Forward");
      if (from !== to) {
        e.preventDefault();
        store.apply(deleteRange(doc, block, from, to));
        return;
      }
      if (isForward) edit = deleteForward(doc, block, from);
      else edit = deleteBackward(doc, block, from);
      const isAtEdge =
        (isForward && from >= block.textTo) ||
        (!isForward && from <= block.textFrom);
      if (edit) store.apply(edit);
      if (edit || isAtEdge) e.preventDefault();
    }

    function handleInput(e: Event) {
      const found = find(e.target);
      if (!found) return;
      const { block, element } = found;
      const doc = store.getState();
      const change = readChange(element, diffText);
      if (change) {
        const from = block.textFrom + change.from;
        const to = block.textFrom + change.to;
        const isCode = block.kind === "code" || block.kind === "raw";
        if (!isCode && change.text.includes("\n")) {
          // Some phone keyboards send Enter as ordinary text.
          const edit = splitBlock(doc, block, from, to);
          if (edit) store.apply(edit);
        } else {
          const edit = typeText(doc, block, from, to, change.text);
          store.apply(edit, { isTyping: true });
        }
      }
      if (isComposing.current) return;
      // What the browser made of it can differ from what the source became.
      const now = store.getState();
      const current = now.blocks.find(({ id }) => id === block.id);
      if (current && element.isConnected) {
        syncElement(element, current, renderAtom);
      }
      if (!change && now.selection) store.requestCursor(now.selection);
    }

    function handleCompositionEnd() {
      isComposing.current = false;
      // Safari sends its last input event after this one.
      setTimeout(() => {
        const { selection } = store.getState();
        if (selection && !isComposing.current) store.requestCursor(selection);
      });
    }

    function handleCompositionStart() {
      isComposing.current = true;
    }

    function handlePaste(e: ClipboardEvent) {
      const found = find(e.target);
      const text = e.clipboardData?.getData("text/plain");
      if (!found || !hasText(found.block)) return;
      e.preventDefault();
      if (!text) return;
      const { from, to } = getRange(found.element, found.block);
      store.apply(pasteText(store.getState(), found.block, from, to, text));
    }

    function handleCopy(e: ClipboardEvent) {
      const found = find(e.target);
      if (!found || !e.clipboardData) return;
      const { block, element } = found;
      const doc = store.getState();
      let { from, to } = getRange(element, block);
      if (!hasText(block)) ({ from, to } = block);
      if (from === to) return;
      e.preventDefault();
      e.clipboardData.setData("text/plain", doc.source.slice(from, to));
      if (e.type !== "cut") return;
      if (hasText(block)) store.apply(deleteRange(doc, block, from, to));
      else store.apply(removeBlock(doc, block));
    }

    function moveTo(block: Block, side: "start" | "end", x?: number) {
      const element = getElement(root, block);
      if (!element) return;
      if (!hasText(block)) {
        store.requestCursor(caretAt(block.from));
        return;
      }
      let position = block.textFrom;
      if (side === "end") position = block.textTo;
      store.requestCursor(caretAt(position));
      const selection = document.getSelection();
      if (x === undefined || !selection?.rangeCount) return;
      // Stay at the same distance from the left.
      const line = selection.getRangeAt(0).getBoundingClientRect();
      const y = line.top + line.height / 2;
      const point = document.caretPositionFromPoint?.(x, y);
      if (point && element.contains(point.offsetNode)) {
        selection.collapse(point.offsetNode, point.offset);
      }
    }

    /** Shift and an arrow at the edge of a block: select whole blocks. */
    function extendToBlock(
      e: KeyboardEvent,
      element: HTMLElement,
      block: Block,
    ) {
      let step = 0;
      if (e.key === "ArrowUp" && isOnEdge(element, "top")) step = -1;
      if (e.key === "ArrowDown" && isOnEdge(element, "bottom")) step = 1;
      const { blocks } = store.getState();
      const next = blocks[blocks.indexOf(block) + step];
      if (step === 0 || !next || next.kind === "setup") return;
      e.preventDefault();
      store.selectBlocks(block.id, next.id);
      document.getSelection()?.removeAllRanges();
      root.focus({ preventScroll: true });
    }

    function handleArrow(e: KeyboardEvent, element: HTMLElement, block: Block) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const { blocks } = store.getState();
      const { from, to } = getRange(element, block);
      if (e.shiftKey) {
        extendToBlock(e, element, block);
        return;
      }
      const isText = hasText(block);
      const isBack = e.key === "ArrowUp" || e.key === "ArrowLeft";
      let isLeaving = !isText;
      if (isText && from === to) {
        if (e.key === "ArrowUp") isLeaving = isOnEdge(element, "top");
        if (e.key === "ArrowDown") isLeaving = isOnEdge(element, "bottom");
        if (e.key === "ArrowLeft") isLeaving = from === block.textFrom;
        if (e.key === "ArrowRight") isLeaving = from === block.textTo;
      }
      if (!isLeaving) return;
      let step = 1;
      if (isBack) step = -1;
      const isVertical = e.key === "ArrowUp" || e.key === "ArrowDown";
      let next = blocks[blocks.indexOf(block) + step];
      if (isVertical && block.table) {
        if (moveToCell(block, step, true)) {
          e.preventDefault();
          return;
        }
        const { start } = block.table;
        const isOutside = (b: Block) => b.table?.start !== start;
        const index = blocks.indexOf(block);
        if (isBack) next = blocks.slice(0, index).findLast(isOutside)!;
        else next = blocks.slice(index).find(isOutside)!;
      }
      if (!next) return;
      e.preventDefault();
      let side: "start" | "end" = "start";
      if (isBack) side = "end";
      let x: number | undefined;
      const selection = document.getSelection();
      if (isVertical && isText && selection?.rangeCount) {
        x = selection.getRangeAt(0).getBoundingClientRect().left;
      }
      moveTo(next, side, x);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (isShortcut(e, "z")) {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (isShortcut(e, "y")) {
        e.preventDefault();
        store.redo();
        return;
      }
      const found = find(e.target);
      if (!found) return;
      const { element, block } = found;
      const doc = store.getState();
      if (isShortcut(e, "b") || isShortcut(e, "i")) {
        e.preventDefault();
        let mark: "strong" | "emphasis" = "strong";
        if (e.key.toLowerCase() === "i") mark = "emphasis";
        const edit = toggleMark(doc, block, getRange(element, block), mark);
        if (edit) store.apply(edit);
        return;
      }
      if ((e.key === "Backspace" || e.key === "Delete") && hasText(block)) {
        // WebKit has no input event when there is nothing to delete, but at
        // the edge of a block this joins it with the next.
        const { from, to } = getRange(element, block);
        let edit: Edit | null = null;
        let isAtEdge = from === to && from === block.textFrom;
        if (e.key === "Delete") isAtEdge = from === to && to === block.textTo;
        if (!isAtEdge) return;
        e.preventDefault();
        if (e.key === "Delete") edit = deleteForward(doc, block, from);
        else edit = deleteBackward(doc, block, from);
        if (edit) store.apply(edit);
        return;
      }
      if (isShortcut(e, "a") && hasText(block)) {
        e.preventDefault();
        store.requestCursor({ anchor: block.textFrom, head: block.textTo });
        return;
      }
      if (e.key.startsWith("Arrow")) {
        handleArrow(e, element, block);
        return;
      }
      if (e.key === "Tab" && block.kind === "cell") {
        let by = 1;
        if (e.shiftKey) by = -1;
        if (moveToCell(block, by, false)) e.preventDefault();
        return;
      }
      if (e.key === "Tab" && block.kind === "code" && !e.shiftKey) {
        e.preventDefault();
        const { from, to } = getRange(element, block);
        store.apply(typeText(doc, block, from, to, "  "));
        return;
      }
      if (hasText(block)) return;
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        store.apply(removeBlock(doc, block));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const edit = splitBlock(doc, block, block.from);
        if (edit) store.apply(edit);
      } else if (e.key === " ") {
        e.preventDefault();
        element.click();
      }
    }

    function edit(node: MdxNode, title: string, anchor: Element) {
      openPopoverRef.current(requestEdit(store, node, title, anchor));
    }

    function handleClick(e: MouseEvent) {
      const found = find(e.target);
      if (!found) return;
      const { block, element } = found;
      if (!hasText(block)) {
        if (block.node) edit(block.node, getCardLabel(block), element);
        return;
      }
      const atom = (e.target as Element).closest<HTMLElement>("[data-atom]");
      if (!atom) return;
      const token = block.tokens[Number(atom.dataset.atom)];
      if (!token?.node) return;
      let title = "MDX";
      if (token.node.type === "link") title = "Link";
      if (token.node.type === "image") title = "Image";
      if ("name" in token.node && token.node.name) title = token.node.name;
      edit(token.node, title, atom);
    }

    function handleSelectionChange() {
      if (isComposing.current) return;
      const found = find(document.activeElement);
      if (!found) return;
      const { block, element } = found;
      if (!hasText(block)) {
        store.select(caretAt(block.from));
        return;
      }
      if (!readSelection(element)) return;
      const { anchor, head } = getRange(element, block);
      store.select({ anchor, head });
    }

    document.addEventListener("keydown", trackShift);
    document.addEventListener("keyup", trackShift);
    root.addEventListener("beforeinput", handleBeforeInput);
    root.addEventListener("input", handleInput);
    root.addEventListener("compositionstart", handleCompositionStart);
    root.addEventListener("compositionend", handleCompositionEnd);
    root.addEventListener("paste", handlePaste);
    root.addEventListener("copy", handleCopy);
    root.addEventListener("cut", handleCopy);
    root.addEventListener("keydown", handleKeyDown);
    root.addEventListener("click", handleClick);
    root.addEventListener("focusin", handleSelectionChange);
    document.addEventListener("selectionchange", handleSelectionChange);
    return () => {
      document.removeEventListener("keydown", trackShift);
      document.removeEventListener("keyup", trackShift);
      root.removeEventListener("beforeinput", handleBeforeInput);
      root.removeEventListener("input", handleInput);
      root.removeEventListener("compositionstart", handleCompositionStart);
      root.removeEventListener("compositionend", handleCompositionEnd);
      root.removeEventListener("paste", handlePaste);
      root.removeEventListener("copy", handleCopy);
      root.removeEventListener("cut", handleCopy);
      root.removeEventListener("keydown", handleKeyDown);
      root.removeEventListener("click", handleClick);
      root.removeEventListener("focusin", handleSelectionChange);
      document.removeEventListener("selectionchange", handleSelectionChange);
    };
  }, [store]);

  const isBlankPost = blocks.length === 1 && isEmpty(source, blocks[0]);

  function renderText(block: Block) {
    let placeholder: string | undefined;
    if (isBlankPost) placeholder = "Write something…";
    return (
      <EditableText
        key={block.id}
        block={block}
        signature={getSignature(block, source)}
        label={getLabel(block)}
        placeholder={placeholder}
        isComposing={isComposing}
      />
    );
  }

  function renderBlock(block: Block) {
    const { kind, id } = block;
    const isSelected = selected.has(block) || undefined;
    if (!hasText(block)) {
      return (
        <div
          key={id}
          className="mdx-block"
          data-kind={kind}
          data-selected={isSelected}
        >
          <button
            type="button"
            className="mdx-card"
            data-block={id}
            data-kind={kind}
            aria-label={`${getCardLabel(block)}, edit`}
          >
            <Card block={block} source={source} />
          </button>
        </div>
      );
    }
    if (kind === "code") {
      return (
        <div key={id} className="mdx-block mdx-code" data-selected={isSelected}>
          <CodeHeader block={block} store={store} />
          {renderText(block)}
        </div>
      );
    }
    if (kind === "raw") {
      return (
        <div key={id} className="mdx-block" data-selected={isSelected}>
          <div className="mdx-raw" data-error={block.error}>
            {renderText(block)}
          </div>
          {block.error && (
            <div
              role="alert"
              className="mt-1 font-sans text-sm text-red-700 dark:text-red-400"
            >
              {block.error}{" "}
              <button
                type="button"
                className="underline"
                onClick={() =>
                  store.apply(escapeSource(store.getState(), block))
                }
              >
                Use as plain text
              </button>
            </div>
          )}
        </div>
      );
    }
    const bullet = getBullet(block);
    // Room for the bullet, per level.
    let style: React.CSSProperties | undefined;
    if (block.depth > 0) style = { paddingLeft: `${block.depth * 1.6}em` };
    return (
      <div
        key={id}
        className="mdx-block relative"
        data-selected={isSelected}
        data-kind={kind}
        data-level={block.level}
        data-list={bullet && ""}
        data-quote={block.isQuote || undefined}
        style={style}
      >
        {bullet && (
          <span
            aria-hidden="true"
            className="absolute -ml-[1.5em] select-none text-slate-500"
          >
            {bullet}
          </span>
        )}
        {renderText(block)}
      </div>
    );
  }

  const elements: React.ReactNode[] = [];
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (!block.table) {
      elements.push(renderBlock(block));
      continue;
    }
    const { start } = block.table;
    const cells = blocks.filter((b) => b.table?.start === start);
    elements.push(
      <TableView
        key={block.id}
        cells={cells}
        isSelected={selected.has(block)}
        store={store}
        renderText={renderText}
      />,
    );
    index += cells.length - 1;
  }

  return (
    <div className="mdx-editor p-4">
      <div ref={rootRef} tabIndex={-1} className="outline-none">
        {elements}
      </div>
      {/* Clicking below the post continues it. */}
      <div
        aria-hidden="true"
        className="min-h-32 cursor-text"
        onMouseDown={(e) => {
          e.preventDefault();
          const doc = store.getState();
          const last = doc.blocks.at(-1)!;
          const isFree = last.kind === "paragraph" && !last.wrapper;
          if (isFree && isEmpty(doc.source, last)) {
            store.requestCursor(caretAt(last.textTo));
            return;
          }
          store.apply(insertBlock(doc, last, "", 0));
        }}
      />
    </div>
  );
}
