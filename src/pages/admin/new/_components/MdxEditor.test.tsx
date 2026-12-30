import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorStore } from "../../../../lib/editor/store";
import MdxEditor from "./MdxEditor";

let store: EditorStore;

beforeEach(() => {
  // Nothing has a place on the page in jsdom.
  vi.stubGlobal("scrollBy", vi.fn());
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});
afterEach(cleanup);

/** Renders the source, with the cursor at the `¦`. */
function open(text: string) {
  const position = text.indexOf("¦");
  store = new EditorStore(text.replace("¦", ""));
  render(<MdxEditor store={store} openPopover={() => {}} />);
  act(() => store.requestCursor({ anchor: position, head: position }));
  // jsdom only reports this by itself for form fields.
  act(() => {
    document.dispatchEvent(new Event("selectionchange"));
  });
}

function getFocused(): Element {
  return document.activeElement!;
}

function press(key: string, options = {}) {
  fireEvent.keyDown(getFocused(), { key, ...options });
}

/** What browsers send for Enter in a plain text element. */
function sendEnter() {
  const event = createEvent("beforeinput", getFocused(), {
    bubbles: true,
    cancelable: true,
  });
  Object.assign(event, { inputType: "insertLineBreak" });
  fireEvent(getFocused(), event);
  expect(event.defaultPrevented).toBe(true);
}

function getResult(): string {
  const { source, selection } = store.getState();
  const head = selection!.head;
  return `${source.slice(0, head)}¦${source.slice(head)}`;
}

describe("MdxEditor", () => {
  it("starts a new block on Enter, though browsers call it a line break", () => {
    open("ab¦cd");
    sendEnter();
    expect(getResult()).toBe("ab\n\n¦cd");
  });

  it("only breaks the line with a real Shift key", () => {
    open("ab¦cd");
    // Phones do this when the next letter will be a capital.
    press("Enter", { shiftKey: true });
    sendEnter();
    expect(getResult()).toBe("ab\n\n¦cd");

    fireEvent.keyDown(document, { key: "Shift", shiftKey: true });
    press("Enter", { shiftKey: true });
    sendEnter();
    expect(getResult()).toBe("ab\n\n\\\n¦cd");
  });

  it("joins blocks at their edges, where Safari has no input event", () => {
    open("a\n\n¦b\n\nc");
    press("Backspace");
    expect(getResult()).toBe("a¦b\n\nc");
    open("a¦\n\nb");
    press("Delete");
    expect(getResult()).toBe("a¦b");
  });

  it("redraws a block when a phone types Enter as text", () => {
    open("ab¦");
    const element = getFocused() as HTMLElement;
    (element.firstChild as Text).data = "ab\n";
    document.getSelection()!.collapse(element.firstChild, 3);
    fireEvent.input(element);
    expect(store.getState().source).toBe("ab\n\n");
    expect(element.textContent).toBe("ab");
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
  });

  it("follows a word that is being composed without redrawing it", () => {
    open("a ¦");
    const element = getFocused() as HTMLElement;
    const text = element.firstChild as Text;
    fireEvent.compositionStart(element);
    for (const word of ["h", "he", "hey"]) {
      text.data = `a ${word}`;
      document.getSelection()!.collapse(text, text.length);
      fireEvent.input(element);
      expect(store.getState().source).toBe(`a ${word}`);
      expect(element.firstChild).toBe(text);
    }
  });

  it("selects all blocks but the imports, and undoes deleting them", () => {
    const source = 'import A from "a";\n\none\n\n<A />\n\ntwo';
    open(source.replace("one", "¦one"));
    press("a", { ctrlKey: true, metaKey: true });
    press("a", { ctrlKey: true, metaKey: true });
    expect(document.querySelectorAll("[data-selected]")).toHaveLength(3);
    press("Backspace");
    expect(store.getState().source.trim()).toBe('import A from "a";');
    act(() => store.undo());
    expect(store.getState().source).toBe(source);
  });

  it("extends a selection to the next blocks, and types over them", () => {
    open("a¦\n\nb\n\nc\n\nd");
    press("ArrowDown", { shiftKey: true });
    press("ArrowDown", { shiftKey: true });
    press("ArrowUp", { shiftKey: true });
    expect(document.querySelectorAll("[data-selected]")).toHaveLength(2);
    press("x");
    expect(getResult()).toBe("x¦\n\nc\n\nd");
  });
});
