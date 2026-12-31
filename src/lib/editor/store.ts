import { getBlocks, getCommonEnds, holds, type Block } from "./blocks";
import {
  caretAt,
  findText,
  type Doc,
  type Edit,
  type Selection,
} from "./commands";
import { getBodyStart } from "./mdx";

interface Version {
  source: string;
  selection: Selection | null;
}

export interface EditorState extends Doc {
  /** Where the cursor is or was last, in positions of the source. */
  selection: Selection | null;
  /** The first and last of the blocks that are selected as a whole, by id. */
  range: { anchor: number; head: number } | null;
  /** Goes up when the cursor on screen has to move to the selection. */
  cursorRequest: number;
  canUndo: boolean;
  canRedo: boolean;
}

const MAX_HISTORY = 300;
/** Typing without a pause this long is undone in one go. */
const TYPING_PAUSE = 700;

/** Holds the post and its history. The source is the only truth. */
export class EditorStore {
  private state: EditorState;
  private listeners = new Set<() => void>();
  private past: Version[] = [];
  private future: Version[] = [];
  private lastTyped = { at: 0, block: 0 };

  constructor(source: string) {
    this.state = {
      source,
      blocks: getBlocks(source),
      selection: null,
      range: null,
      cursorRequest: 0,
      canUndo: false,
      canRedo: false,
    };
  }

  getState = (): EditorState => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The block with the cursor. */
  getBlock(): Block | undefined {
    const { selection, blocks } = this.state;
    if (!selection) return undefined;
    return blocks.find((block) => holds(block, selection.head));
  }

  apply(edit: Edit, { isTyping = false } = {}) {
    const { source, selection } = this.state;
    if (edit.source !== source) {
      const block = this.getBlock()?.id ?? 0;
      const continues =
        isTyping &&
        this.lastTyped.block === block &&
        Date.now() - this.lastTyped.at < TYPING_PAUSE;
      if (!continues) this.past.push({ source, selection });
      if (this.past.length > MAX_HISTORY) this.past.shift();
      this.future = [];
      this.lastTyped = { at: 0, block };
      if (isTyping) this.lastTyped.at = Date.now();
    }
    this.show(edit.source, edit.selection);
  }

  /** Change the frontmatter. Leaves the cursor alone, and isn't undone. */
  replaceFrontmatter(source: string) {
    const { selection } = this.state;
    const by = getBodyStart(source) - getBodyStart(this.state.source);
    const replaceIn = (version: Version): Version => {
      const start = getBodyStart(version.source);
      const next = source.slice(0, getBodyStart(source));
      let moved = version.selection;
      if (moved) {
        moved = {
          anchor: moved.anchor + next.length - start,
          head: moved.head + next.length - start,
        };
      }
      return { source: next + version.source.slice(start), selection: moved };
    };
    this.past = this.past.map(replaceIn);
    this.future = this.future.map(replaceIn);
    let moved = selection;
    if (moved) moved = { anchor: moved.anchor + by, head: moved.head + by };
    this.show(source, moved, false);
  }

  /** Take over the whole post, as edited somewhere else. */
  replaceAll(source: string) {
    if (source === this.state.source) return;
    const { source: old, selection } = this.state;
    this.past.push({ source: old, selection });
    this.future = [];
    this.show(source, null, false);
  }

  undo = () => this.travel(this.past, this.future);
  redo = () => this.travel(this.future, this.past);

  private travel(from: Version[], to: Version[]) {
    const version = from.pop();
    if (!version) return;
    const { source, selection } = this.state;
    to.push({ source, selection });
    this.lastTyped.at = 0;
    let next = version.selection;
    if (!next) {
      const [start] = getCommonEnds(source, version.source);
      next = caretAt(findText(version.source, start));
    }
    this.show(version.source, next);
  }

  /** Follow the cursor as the user moves it. */
  select(selection: Selection) {
    const { selection: old, source, blocks } = this.state;
    const isSame =
      old?.anchor === selection.anchor && old.head === selection.head;
    if (isSame && !this.state.range) return;
    let next = blocks;
    const isLeaving = blocks.some(
      (block) => block.isNew && !holds(block, selection.head),
    );
    if (isLeaving) {
      next = getBlocks(source, selection.head, { source, blocks });
    }
    this.update({ selection, blocks: next, range: null });
  }

  selectBlocks(anchor: number, head: number) {
    const { range } = this.state;
    if (range?.anchor === anchor && range.head === head) return;
    this.update({ range: { anchor, head } });
  }

  /** Blocks that are selected as a whole. Tables only go in one piece. */
  getSelectedBlocks(): Block[] {
    const { range, blocks } = this.state;
    if (!range) return [];
    const ends = [range.anchor, range.head].map((id) =>
      blocks.findIndex((block) => block.id === id),
    );
    if (ends.includes(-1)) return [];
    const inRange = blocks.slice(Math.min(...ends), Math.max(...ends) + 1);
    const tables = new Set(inRange.map((block) => block.table?.start));
    return blocks.filter((block) => {
      if (block.kind === "setup") return false;
      if (block.table) return tables.has(block.table.start);
      return inRange.includes(block);
    });
  }

  requestCursor(selection: Selection) {
    this.show(this.state.source, selection);
  }

  private show(source: string, selection: Selection | null, moves = true) {
    const { blocks, cursorRequest } = this.state;
    const previous = { source: this.state.source, blocks };
    let request = cursorRequest;
    if (moves) request += 1;
    this.update({
      source,
      selection,
      range: null,
      blocks: getBlocks(source, selection?.head, previous),
      cursorRequest: request,
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
    });
  }

  private update(change: Partial<EditorState>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}
