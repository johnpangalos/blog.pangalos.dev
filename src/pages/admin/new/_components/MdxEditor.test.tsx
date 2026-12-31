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

/** The element of the block with the cursor. */
function getActive(): HTMLElement {
  return document.querySelector<HTMLElement>("[data-active]")!;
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

  it("keeps the focus in one element, or iOS drops what is typed next", () => {
    open("ab¦");
    const host = getFocused();
    const handleFocusOut = vi.fn();
    host.addEventListener("focusout", handleFocusOut);
    sendEnter();
    press("Backspace");
    expect(getResult()).toBe("ab¦");
    expect(getFocused()).toBe(host);
    expect(handleFocusOut).not.toHaveBeenCalled();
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
    const element = getActive();
    (element.firstChild as Text).data = "ab\n";
    document.getSelection()!.collapse(element.firstChild, 3);
    fireEvent.input(element);
    expect(store.getState().source).toBe("ab\n\n");
    expect(element.textContent).toBe("ab");
    expect(document.querySelectorAll(".mdx-text")).toHaveLength(2);
    expect(getActive()).not.toBe(element);
  });

  it("follows a word that is being composed without redrawing it", () => {
    open("a ¦");
    const element = getActive();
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

  it("takes whole blocks when the browser selects from one to another", () => {
    open("one¦\n\ntwo\n\nthree");
    const [one, two] = document.querySelectorAll(".mdx-text");
    act(() => {
      document
        .getSelection()!
        .setBaseAndExtent(one.firstChild!, 1, two.firstChild!, 2);
      document.dispatchEvent(new Event("selectionchange"));
    });
    expect(document.querySelectorAll("[data-selected]")).toHaveLength(2);
    // A phone only says it like this.
    const event = createEvent("beforeinput", getFocused(), {
      bubbles: true,
      cancelable: true,
    });
    Object.assign(event, { inputType: "deleteContentBackward" });
    fireEvent(getFocused(), event);
    expect(store.getState().source.trim()).toBe("three");
  });

  it("shows whole blocks as selected once a finger rests", () => {
    vi.useFakeTimers();
    open("one¦\n\ntwo");
    const [one, two] = document.querySelectorAll(".mdx-text");
    const selection = document.getSelection()!;
    function drag(pointerType: string) {
      const down = new Event("pointerdown", { bubbles: true });
      Object.assign(down, { pointerType });
      one.dispatchEvent(down);
      act(() => {
        selection.setBaseAndExtent(one.firstChild!, 1, two.firstChild!, 2);
        document.dispatchEvent(new Event("selectionchange"));
        vi.advanceTimersByTime(1000);
      });
    }
    drag("mouse");
    expect(selection.toString()).toBe("netw");
    drag("touch");
    expect(selection.toString()).toBe("onetwo");
    vi.useRealTimers();
  });

  it("makes room for a word that is composed over several blocks", () => {
    open("one¦\n\ntwo\n\nthree");
    const [one, two] = document.querySelectorAll(".mdx-text");
    act(() => {
      document
        .getSelection()!
        .setBaseAndExtent(one.firstChild!, 1, two.firstChild!, 2);
      document.dispatchEvent(new Event("selectionchange"));
    });
    fireEvent.compositionStart(getFocused());
    expect(getResult().trim()).toBe("¦\n\nthree");
    getActive().textContent = "new";
    document.getSelection()!.collapse(getActive().firstChild, 3);
    fireEvent.input(getFocused());
    expect(getResult().trim()).toBe("new¦\n\nthree");
  });

  it("does not open a card when a drag from the text ends on it", () => {
    store = new EditorStore("one\n\n<NerdAlert />");
    const openPopover = vi.fn();
    render(<MdxEditor store={store} openPopover={openPopover} />);
    const root = screen.getByRole("textbox", { name: "Post" });
    const [text, card] = document.querySelectorAll("[data-block]");
    act(() => {
      root.focus();
      document.getSelection()!.setBaseAndExtent(text, 0, card, 0);
      document.dispatchEvent(new Event("selectionchange"));
    });
    // Browsers report it on what holds both ends.
    fireEvent.click(root);
    expect(openPopover).not.toHaveBeenCalled();
    fireEvent.click(card.firstElementChild!);
    expect(openPopover).toHaveBeenCalledOnce();
  });

  it("draws everything anew when a block is taken off the page", () => {
    open("one\n\ntwo¦");
    document.querySelector(".mdx-text")!.remove();
    fireEvent.input(getActive());
    expect(document.querySelectorAll(".mdx-text")).toHaveLength(2);
    expect(store.getState().source).toBe("one\n\ntwo");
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
