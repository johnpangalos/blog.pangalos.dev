import { createContext, useContext } from "react";
import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  CreateLink,
  ListsToggle,
  UndoRedo,
  insertCodeBlock$,
  insertJsx$,
  insertTable$,
  insertThematicBreak$,
  openNewImageDialog$,
  usePublisher,
} from "@mdxeditor/editor";
import { Button } from "react-aria-components";

export type EditorMode = "rich" | "mdx";

export interface EditorBarState {
  mode: EditorMode;
  onModeChange: (mode: EditorMode) => void;
  status: string;
  isError: boolean;
  isSaving: boolean;
  /** Published posts only get "Update"; drafts can be saved or published. */
  isPublished: boolean;
  onSave: (draft: boolean) => void;
}

/** MDXEditor renders the toolbar itself, so the state comes in by context. */
export const EditorBarContext = createContext<EditorBarState | null>(null);

function useEditorBar(): EditorBarState {
  const state = useContext(EditorBarContext);
  if (!state) throw new Error("EditorBar needs an EditorBarContext");
  return state;
}

function InsertMenu() {
  const insertJsx = usePublisher(insertJsx$);
  const insertTable = usePublisher(insertTable$);
  const insertThematicBreak = usePublisher(insertThematicBreak$);
  const insertCodeBlock = usePublisher(insertCodeBlock$);
  const openImageDialog = usePublisher(openNewImageDialog$);

  const footnoteProps = { number: { type: "expression" as const, value: "1" } };
  const actions: Record<string, () => void> = {
    Image: () => openImageDialog(),
    "Code block": () => insertCodeBlock({}),
    Table: () => insertTable({ rows: 3, columns: 3 }),
    Divider: () => insertThematicBreak(),
    Tooltip: () =>
      insertJsx({
        kind: "text",
        name: "Tooltip",
        props: { main: "text", hover: "tooltip" },
      }),
    YouTube: () =>
      insertJsx({ kind: "flow", name: "YouTube", props: { videoId: "" } }),
    "Nerd alert": () =>
      insertJsx({ kind: "flow", name: "NerdAlert", props: {} }),
    "Spoiler alert": () =>
      insertJsx({ kind: "flow", name: "SpoilerAlert", props: {} }),
    "Footnote link": () =>
      insertJsx({ kind: "text", name: "FootnoteLink", props: footnoteProps }),
    "Footnote anchor": () =>
      insertJsx({ kind: "text", name: "FootnoteAnchor", props: footnoteProps }),
  };

  return (
    <select
      aria-label="Insert"
      className="h-8 w-[4.5rem] rounded border border-stone-300 bg-white px-1 text-sm text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-white"
      value=""
      onChange={(e) => actions[e.target.value]?.()}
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

const PRIMARY =
  "rounded bg-fuchsia-700 px-3 py-1 text-sm font-bold text-white hover:bg-fuchsia-800 disabled:opacity-50 dark:bg-fuchsia-600 dark:hover:bg-fuchsia-700";
const SECONDARY =
  "whitespace-nowrap rounded border border-stone-300 bg-white px-3 py-1 text-sm font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-50 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700";

function SaveButtons() {
  const { isPublished, isSaving, onSave } = useEditorBar();
  if (isPublished) {
    return (
      <Button
        isDisabled={isSaving}
        onPress={() => onSave(false)}
        className={PRIMARY}
      >
        Update
      </Button>
    );
  }
  return (
    <>
      <Button
        isDisabled={isSaving}
        onPress={() => onSave(true)}
        className={SECONDARY}
      >
        Save draft
      </Button>
      <Button
        isDisabled={isSaving}
        onPress={() => onSave(false)}
        className={PRIMARY}
      >
        Publish
      </Button>
    </>
  );
}

function StatusAndActions() {
  const { mode, onModeChange, status, isError } = useEditorBar();

  let statusColor = "text-stone-500 dark:text-stone-400";
  if (isError) statusColor = "text-red-600 dark:text-red-400";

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
        className={`order-last h-4 min-w-0 basis-full truncate font-sans text-xs sm:order-none sm:flex-1 sm:basis-0 ${statusColor}`}
      >
        {status}
      </span>
      <Button
        onPress={() => onModeChange(otherMode)}
        className={`ml-auto ${SECONDARY}`}
      >
        {otherLabel}
      </Button>
      <SaveButtons />
    </>
  );
}

/** Rendered inside MDXEditor's own (sticky) toolbar. */
export function RichEditorBar() {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
        <UndoRedo />
        <StatusAndActions />
      </div>
      <div className="flex items-center sm:gap-1 max-sm:[&_[role=combobox]]:!mx-0 max-sm:[&_[role=combobox]]:!w-[5.5rem]">
        <BlockTypeSelect />
        <BoldItalicUnderlineToggles options={["Bold", "Italic"]} />
        <CreateLink />
        <ListsToggle options={["bullet", "number"]} />
        <InsertMenu />
      </div>
    </div>
  );
}

export function MdxEditorBar() {
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 rounded-t bg-stone-100 p-1.5 dark:bg-stone-800 sm:flex-nowrap">
      <StatusAndActions />
    </div>
  );
}
