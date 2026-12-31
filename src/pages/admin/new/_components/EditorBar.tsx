import { useSyncExternalStore, type ReactNode } from "react";
import { isProse } from "../../../../lib/editor/blocks";
import {
  canChangeKind,
  getProseKind,
  hasMark,
  insertBlock,
  makeTable,
  setProseKind,
  toggleMark,
  type Edit,
  type ProseKind,
} from "../../../../lib/editor/commands";
import {
  insertComponent,
  insertFootnote,
} from "../../../../lib/editor/components";
import type { EditorStore } from "../../../../lib/editor/store";
import type { PopoverRequest } from "./FieldsPopover";
import {
  findLink,
  getTarget,
  requestImage,
  requestLink,
  requestTooltip,
  requestVideo,
} from "./popovers";

export type EditorMode = "rich" | "mdx";

export interface ActionsProps {
  mode: EditorMode;
  onModeChange: (mode: EditorMode) => void;
  status: string;
  isError: boolean;
  isSaving: boolean;
  /** Published posts only get "Update"; drafts can be saved or published. */
  isPublished: boolean;
  onSave: (draft: boolean) => void;
}

const BAR =
  "sticky top-0 z-10 flex flex-col gap-1 rounded-t border-b border-stone-300 bg-stone-100 p-1.5 font-sans dark:border-stone-600 dark:bg-stone-800";

/**
 * With the keyboard of a phone open, the screen shows a part of the area that
 * `sticky` goes by. Without this, Safari leaves the bar above that part.
 */
function pinToScreen(bar: HTMLElement | null) {
  const view = window.visualViewport;
  if (!bar || !view) return;
  function update() {
    let top = 0;
    // Zoomed in, the bar would only be in the way.
    if (view!.scale <= 1) top = view!.offsetTop;
    bar!.style.top = `${top}px`;
  }
  update();
  view.addEventListener("scroll", update);
  view.addEventListener("resize", update);
  return () => {
    view.removeEventListener("scroll", update);
    view.removeEventListener("resize", update);
  };
}

const ROW = "flex flex-wrap items-center gap-1.5 sm:flex-nowrap";
const PRIMARY =
  "h-8 whitespace-nowrap rounded bg-fuchsia-700 px-3 text-sm font-bold text-white hover:bg-fuchsia-800 disabled:opacity-50 dark:bg-fuchsia-600 dark:hover:bg-fuchsia-700";
const SECONDARY =
  "h-8 whitespace-nowrap rounded border border-stone-300 bg-white px-3 text-sm font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-50 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700";
const SELECT =
  "h-9 min-w-0 rounded border border-stone-300 bg-white px-1 text-base text-stone-900 disabled:opacity-50 dark:border-stone-600 dark:bg-stone-900 dark:text-white sm:h-8 sm:text-sm";

/** Phones have no room for these, and can use the block type menu. */
const WIDE_ONLY = "hidden sm:flex";

function SaveButtons({ isPublished, isSaving, onSave }: ActionsProps) {
  if (isPublished) {
    return (
      <button
        type="button"
        disabled={isSaving}
        onClick={() => onSave(false)}
        className={PRIMARY}
      >
        Update
      </button>
    );
  }
  return (
    <>
      <button
        type="button"
        disabled={isSaving}
        onClick={() => onSave(true)}
        className={SECONDARY}
      >
        Save draft
      </button>
      <button
        type="button"
        disabled={isSaving}
        onClick={() => onSave(false)}
        className={PRIMARY}
      >
        Publish
      </button>
    </>
  );
}

function StatusAndActions(props: ActionsProps) {
  const { mode, onModeChange, isPublished, isError } = props;
  let { status } = props;
  if (!status && isPublished) status = "Published";
  if (!status) status = "Draft";

  let statusColor = "text-stone-600 dark:text-stone-300";
  if (isError) statusColor = "text-red-700 dark:text-red-400";

  let otherMode: EditorMode = "mdx";
  let otherLabel = "MDX";
  if (mode === "mdx") {
    otherMode = "rich";
    otherLabel = "Rich text";
  }

  return (
    <>
      <span
        role="status"
        title={status}
        className={`order-last h-4 min-w-0 basis-full truncate text-xs sm:order-none sm:flex-1 sm:basis-0 ${statusColor}`}
      >
        {status}
      </span>
      <button
        type="button"
        onClick={() => onModeChange(otherMode)}
        className={`ml-auto ${SECONDARY}`}
      >
        {otherLabel}
      </button>
      <SaveButtons {...props} />
    </>
  );
}

function ToolButton({
  label,
  isOn,
  isDisabled,
  className = "flex",
  onClick,
  children,
}: {
  label: string;
  className?: string;
  isOn?: boolean;
  isDisabled?: boolean;
  onClick: (element: HTMLElement) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={isOn}
      disabled={isDisabled}
      // Keeps the cursor, and the keyboard of a phone, where they are.
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => onClick(e.currentTarget)}
      className={`${className} h-9 w-9 shrink-0 items-center justify-center rounded text-stone-700 hover:bg-stone-200 disabled:opacity-40 aria-pressed:bg-stone-300 dark:text-stone-200 dark:hover:bg-stone-700 dark:aria-pressed:bg-stone-600 sm:h-8 sm:w-8`}
    >
      {children}
    </button>
  );
}

function Icon({ path }: { path: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5 fill-none stroke-current stroke-2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

const ICONS = {
  undo: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  redo: "m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13",
  bold: "M7 12h7a4 4 0 0 1 0 8H7V4h6a4 4 0 0 1 0 8",
  italic: "M19 4h-9M14 20H5M15 4 9 20",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19",
  bullet: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01",
  number:
    "M10 6h11M10 12h11M10 18h11M4 4h1v5M4 9h2M6 19H4c0-1 2-2 2-3s-1-1.5-2-1",
};

const KINDS: Record<ProseKind, string> = {
  paragraph: "Paragraph",
  h2: "Heading 2",
  h3: "Heading 3",
  h4: "Heading 4",
  quote: "Quote",
  bullet: "Bullets",
  number: "Numbers",
};

function InsertMenu({
  store,
  openPopover,
}: {
  store: EditorStore;
  openPopover: (request: PopoverRequest) => void;
}) {
  function insert(code: string, cursor: number) {
    store.apply(insertBlock(store.getState(), store.getBlock(), code, cursor));
  }
  function insertBanner(name: string) {
    store.apply(insertComponent(store.getState(), store.getBlock(), name, {}));
  }

  const actions: Record<string, (anchor: Element) => void> = {
    Tooltip: (anchor) => openPopover(requestTooltip(store, anchor)),
    Footnote: () => {
      const { doc, from, to } = getTarget(store);
      store.apply(insertFootnote(doc, { from, to }));
    },
    Image: (anchor) => openPopover(requestImage(store, anchor)),
    YouTube: (anchor) => openPopover(requestVideo(store, anchor)),
    "Code block": () => insert("```\n\n```", 4),
    Table: () => insert(makeTable(2, 2), 2),
    Divider: () => insert("---", 0),
    "Nerd alert": () => insertBanner("NerdAlert"),
    "Spoiler alert": () => insertBanner("SpoilerAlert"),
  };

  return (
    <select
      aria-label="Insert"
      className={`${SELECT} ml-auto w-[5.5rem] shrink-0 sm:ml-0`}
      value=""
      onChange={(e) => {
        actions[e.target.value]?.(e.currentTarget);
      }}
    >
      <option value="" disabled>
        Insert
      </option>
      {Object.keys(actions).map((name) => (
        <option key={name}>{name}</option>
      ))}
    </select>
  );
}

export function RichEditorBar({
  store,
  openPopover,
  ...actions
}: ActionsProps & {
  store: EditorStore;
  openPopover: (request: PopoverRequest) => void;
}) {
  const { selection, range, canUndo, canRedo } = useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState,
  );
  let block = store.getBlock();
  // These only work on one text at a time.
  if (range) block = undefined;

  let kind: ProseKind | "" = "";
  let canFormat = false;
  let canChange = false;
  let isBold = false;
  let isItalic = false;
  if (block && selection) {
    if (isProse(block)) kind = getProseKind(block);
    canFormat = isProse(block) || block.kind === "cell";
    canChange = canChangeKind(block);
    const from = Math.min(selection.anchor, selection.head);
    const to = Math.max(selection.anchor, selection.head);
    isBold = hasMark(block, from, to, "strong");
    isItalic = hasMark(block, from, to, "emphasis");
  }

  function apply(edit: Edit | null) {
    if (edit) store.apply(edit);
    // Choosing from a menu takes the cursor out of the text.
    else if (selection) store.requestCursor(selection);
  }

  function changeKind(next: ProseKind) {
    if (!block || !selection) return;
    apply(setProseKind(store.getState(), block, selection.head, next));
  }

  function toggleKind(next: ProseKind) {
    if (kind === next) changeKind("paragraph");
    else changeKind(next);
  }

  function mark(name: "strong" | "emphasis") {
    if (!block || !selection) return;
    apply(toggleMark(store.getState(), block, selection, name));
  }

  return (
    <div ref={pinToScreen} role="toolbar" aria-label="Editor" className={BAR}>
      <div className={ROW}>
        <div className="flex">
          <ToolButton label="Undo" isDisabled={!canUndo} onClick={store.undo}>
            <Icon path={ICONS.undo} />
          </ToolButton>
          <ToolButton label="Redo" isDisabled={!canRedo} onClick={store.redo}>
            <Icon path={ICONS.redo} />
          </ToolButton>
        </div>
        <StatusAndActions {...actions} />
      </div>
      <div className="flex items-center sm:gap-1">
        <select
          aria-label="Block type"
          className={`${SELECT} mr-1 w-[7.5rem] sm:w-32`}
          disabled={!canChange}
          value={kind}
          onChange={(e) => changeKind(e.target.value as ProseKind)}
        >
          <option value="" disabled>
            Block type
          </option>
          {Object.entries(KINDS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <ToolButton
          label="Bold"
          isOn={isBold}
          isDisabled={!canFormat}
          onClick={() => mark("strong")}
        >
          <Icon path={ICONS.bold} />
        </ToolButton>
        <ToolButton
          label="Italic"
          isOn={isItalic}
          isDisabled={!canFormat}
          onClick={() => mark("emphasis")}
        >
          <Icon path={ICONS.italic} />
        </ToolButton>
        <ToolButton
          label="Link"
          isOn={canFormat && findLink(store) !== null}
          isDisabled={!canFormat}
          onClick={(element) => openPopover(requestLink(store, element))}
        >
          <Icon path={ICONS.link} />
        </ToolButton>
        <ToolButton
          label="Bullets"
          className={WIDE_ONLY}
          isOn={kind === "bullet"}
          isDisabled={!canChange}
          onClick={() => toggleKind("bullet")}
        >
          <Icon path={ICONS.bullet} />
        </ToolButton>
        <ToolButton
          label="Numbers"
          className={WIDE_ONLY}
          isOn={kind === "number"}
          isDisabled={!canChange}
          onClick={() => toggleKind("number")}
        >
          <Icon path={ICONS.number} />
        </ToolButton>
        <InsertMenu store={store} openPopover={openPopover} />
      </div>
    </div>
  );
}

export function MdxEditorBar(props: ActionsProps) {
  return (
    <div ref={pinToScreen} className={BAR}>
      <div className={ROW}>
        <StatusAndActions {...props} />
      </div>
    </div>
  );
}
