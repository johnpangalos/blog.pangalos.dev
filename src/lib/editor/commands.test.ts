import { describe, expect, it } from "vitest";
import { getBlocks, holds, type Block } from "./blocks";
import {
  addTableColumn,
  addTableRow,
  breakLine,
  deleteBackward,
  deleteForward,
  deleteRange,
  diffText,
  escapeSource,
  getBlocksSource,
  insertBlock,
  insertInline,
  makeTable,
  pasteText,
  removeBlock,
  replaceBlocks,
  setProseKind,
  splitBlock,
  toggleMark,
  typeText,
  type Doc,
  type Edit,
  type ProseKind,
} from "./commands";

/** `¦` marks the cursor; two of them mark a selection. */
function run(
  text: string,
  command: (doc: Doc, block: Block, from: number, to: number) => Edit | null,
): string | null {
  const from = text.indexOf("¦");
  const to = Math.max(from, text.lastIndexOf("¦") - 1);
  const source = text.replaceAll("¦", "");
  const blocks = getBlocks(source, from);
  const block = blocks.find((b) => holds(b, from))!;
  const edit = command({ source, blocks }, block, from, to);
  if (!edit) return null;
  const { anchor, head } = edit.selection;
  let result = `${edit.source.slice(0, head)}¦${edit.source.slice(head)}`;
  if (anchor !== head) {
    result = `${result.slice(0, anchor)}¦${result.slice(anchor)}`;
  }
  return result;
}

describe("splitBlock (Enter)", () => {
  it.each([
    ["one¦ two", "one\n\n¦two"],
    ["one¦", "one\n\n¦"],
    ["o¦ne t¦wo", "o\n\n¦wo"],
    ["a\nb¦c", "a\nb\n\n¦c"],
    ["a **b¦c** d", "a **b**\n\n**¦c** d"],
    ["a **bc¦** d", "a **bc**\n\n¦d"],
    ["<p>one¦two</p>", "<p>one</p>\n\n<p>¦two</p>"],
    ["<p>\none¦two\n</p>", "<p>\none\n</p>\n\n<p>\n¦two\n</p>"],
    ["## Hi¦", "## Hi\n\n¦"],
    ["## ¦Hi", "\n\n## ¦Hi"],
    ["- a¦\n- b", "- a\n- ¦\n- b"],
    ["2. a¦b", "2. a\n3. ¦b"],
    ["- [x] a¦", "- [x] a\n- [ ] ¦"],
    ["- a\n  - b¦", "- a\n  - b\n  - ¦"],
    ["- a\n- ¦", "- a\n\n¦"],
    ["- a\n- ¦\n- b", "- a\n\n¦\n\n- b"],
    ["> a¦b", "> a\n>\n> ¦b"],
    ["> a\n>\n> ¦", "> a\n\n¦"],
    ["```\n  a¦\n```", "```\n  a\n  ¦\n```"],
    ["<ol>\n  <li>a¦b</li>\n</ol>", "<ol>\n  <li>a</li>\n  <li>¦b</li>\n</ol>"],
    [
      "<ol>\n  <li>a</li>\n  <li>¦</li>\n</ol>\n\nend",
      "<ol>\n  <li>a</li>\n</ol>\n\n¦\n\nend",
    ],
  ])("turns %j into %j", (before, after) => {
    expect(run(before, splitBlock)).toBe(after);
  });
});

describe("breakLine (Shift+Enter)", () => {
  it.each([
    ["a ¦b", "a\\\n¦b"],
    ["- a¦\n- b", "- a<br />¦\n- b"],
    ["> a¦b", "> a\\\n> ¦b"],
    ["- a¦b", "- a\\\n  ¦b"],
    ["| a¦ |\n| - |", "| a<br />¦ |\n| - |"],
    ["## a¦b", null],
  ])("turns %j into %j", (before, after) => {
    expect(run(before, breakLine)).toBe(after);
  });
});

describe("a break", () => {
  it.each([
    ["a<br />¦b", "a¦b"],
    ["a<br />\n¦b", "a¦b"],
    ["a\\\n¦b", "a¦b"],
  ])("goes in one Backspace: %j", (before, after) => {
    expect(run(before, deleteBackward)).toBe(after);
  });
});

describe("deleteBackward (Backspace)", () => {
  it.each([
    ["one\n\n¦two", "one¦two"],
    ["one\n\n¦\n\ntwo", "one¦\n\ntwo"],
    ["one\n\n¦## two", "one¦two"],
    ["## ¦two", "¦two"],
    ["<p>one</p>\n\n<p>¦two</p>", "<p>one¦two</p>"],
    ["<p>one</p>\n\n<p>¦</p>", "<p>one¦</p>"],
    ["- a\n- ¦b", "- a\n\n¦b"],
    ["> ¦a", "¦a"],
    ["> a\n>\n> ¦b", "> a¦b"],
    ["<NerdAlert />\n\n¦two", "¦<NerdAlert />\n\ntwo"],
    ["a <Tooltip main='b' />¦ c", "a ¦ c"],
    ['a <Link to="x">b</Link>¦ c', "a b¦ c"],
    ['a <Link to="x">¦b</Link> c', "a ¦b c"],
    ["a [b](x)¦ c", "a b¦ c"],
    ["---\ntitle: x\n---\n\n¦one", null],
    ["import A from 'a'\n\n¦one", null],
    ["ab¦c", null],
  ])("turns %j into %j", (before, after) => {
    expect(run(before, deleteBackward)).toBe(after);
  });

  it("does not pull text out of another element", () => {
    const text = "<div>\na\n\nb\n</div>\n\n¦c";
    expect(run(text, deleteBackward)).toBeNull();
  });
});

describe("deleteForward (Delete)", () => {
  it.each([
    ["one¦\n\ntwo", "one¦two"],
    ["- a¦\n- b", "- a¦b"],
    ["a¦<wbr /> b", "a¦ b"],
    ["a¦b", null],
  ])("turns %j into %j", (before, after) => {
    expect(run(before, deleteForward)).toBe(after);
  });
});

describe("deleteRange", () => {
  it("keeps the text of a link whose end is deleted", () => {
    const text = 'a <Link to="x">bcd</Link>';
    const cut = text.replace("cd</Link>", "¦cd</Link>¦");
    expect(run(cut, deleteRange)).toBe("a b¦");
  });

  it.each([
    ["a **¦b¦** c", "a ¦ c"],
    ["**¦b¦**", "¦"],
    ["***¦b¦***", "¦"],
    ['a <Link to="x">¦b¦</Link> c', "a ¦ c"],
    ["<A /> <i>¦b¦\nc</i>", "<A /> <i>¦ c</i>"],
  ])("cleans up what it emptied: %j", (before, after) => {
    expect(run(before, deleteRange)).toBe(after);
  });
});

describe("typeText", () => {
  const type = (text: string, typed: string) =>
    run(text, (doc, block, from, to) => typeText(doc, block, from, to, typed));

  it("starts a code block with ```", () => {
    expect(type("a\n\n``¦\n\nb", "`")).toBe("a\n\n```\n¦\n```\n\nb");
  });
  it("replaces a selection that covers half a link", () => {
    expect(type('a <Link to="x">b¦c</Link> d¦', "z")).toBe("a bz¦");
  });
  it("escapes the | that would end a cell", () => {
    expect(type("| a¦ |\n| - |", "|")).toBe("| a\\|¦ |\n| - |");
  });
});

describe("removeBlock", () => {
  it.each([
    ["a\n\n¦b\n\nc", "a¦\n\nc"],
    ["---\nt: x\n---\n\n¦a\n\nb", "---\nt: x\n---\n\n¦b"],
    ["a\n\n¦<div>\n<iframe />\n</div>\n\nb", "a¦\n\nb"],
    ["- a\n- ¦b\n- c", "- a¦\n- c"],
    ["a\n\n| ¦x |\n| - |\n\nb", "a¦\n\nb"],
  ])("turns %j into %j", (before, after) => {
    expect(run(before, removeBlock)).toBe(after);
  });
});

describe("replaceBlocks", () => {
  // Takes the blocks from the first ¦ to the second.
  const replaceIn = (text: string, typed = "") => {
    const [before, middle, after] = text.split("¦");
    const source = before + middle + after;
    const blocks = getBlocks(source);
    const end = before.length + middle.length;
    const selected = blocks.filter(
      (b) => b.to >= before.length && b.from <= end,
    );
    const { source: next, selection } = replaceBlocks(
      { source, blocks },
      selected,
      typed,
    );
    return `${next.slice(0, selection.head)}¦${next.slice(selection.head)}`;
  };

  it.each([
    ["a\n\nb¦\n\nc¦\n\nd", "", "a¦\n\nd"],
    ["---\n---\n\n¦a\n\nb¦\n\nc", "", "---\n---\n\n¦c"],
    ["¦a\n\nb¦", "", "¦"],
    ["a\n\nb¦\n\n<A />\n\n- c¦\n- d", "", "a¦\n\n- d"],
    ["a\n\nb¦\n\nc¦\n\nd", "x", "a\n\nx¦\n\nd"],
    ["- a\n- b¦\n- c¦\n- d", "x", "- a\n\nx¦\n\n- d"],
    [
      "<ul>\n<li>a</li>\n<li>b¦</li>\n</ul>\n\nc¦\n\nd",
      "",
      "<ul>\n<li>a¦</li>\n</ul>\n\nd",
    ],
  ])("%j with %j becomes %j", (before, typed, after) => {
    expect(replaceIn(before, typed)).toBe(after);
  });

  it("copies valid MDX from half a list", () => {
    const source = "<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n\nc";
    const blocks = getBlocks(source);
    expect(getBlocksSource({ source, blocks }, blocks.slice(1))).toBe(
      "<li>b</li>\n\nc",
    );
    expect(getBlocksSource({ source, blocks }, blocks.slice(0, 2))).toBe(
      "<li>a</li>\n<li>b</li>",
    );
  });
});

describe("setProseKind", () => {
  it.each<[string, ProseKind, string | null]>([
    ["a¦b", "h2", "## a¦b"],
    ["## a¦b", "h3", "### a¦b"],
    ["## a¦b", "paragraph", "a¦b"],
    ["<p>a¦b</p>", "h2", "## a¦b"],
    ["a\nb¦", "h2", "## a b¦"],
    ["a\nb¦", "quote", "> a\n> b¦"],
    ["> a\n> b¦", "paragraph", "a\nb¦"],
    ["x\n\na¦", "bullet", "x\n\n- a¦"],
    ["- x\n\na¦", "bullet", "- x\n- a¦"],
    ["1. x\n\na¦\n\nb", "number", "1. x\n2. a¦\n\nb"],
    ["- a\n- b¦\n- c", "paragraph", "- a\n\nb¦\n\n- c"],
    ["<li>a¦</li>", "h2", null],
    ["```\na¦\n```", "h2", null],
  ])("turns %j into %s: %j", (before, kind, after) => {
    const result = run(before, (doc, block, cursor) =>
      setProseKind(doc, block, cursor, kind),
    );
    expect(result).toBe(after);
  });
});

describe("toggleMark", () => {
  const bold = (text: string) =>
    run(text, (doc, block, anchor, head) =>
      toggleMark(doc, block, { anchor, head }, "strong"),
    );

  it.each([
    ["a ¦bc¦ d", "a **¦bc¦** d"],
    ["a b¦c d", "a **¦bc¦** d"],
    ["a **¦bc¦** d", "a ¦bc¦ d"],
    ["a <b>b¦c</b> d", "a ¦bc¦ d"],
    ["¦a **b** c¦", "**¦a b c¦**"],
    ["a¦ b ¦c", "a **¦b¦** c"],
    ["a¦(b)¦c", "a<b>¦(b)¦</b>c"],
    ["a ¦ b", null],
  ])("turns %j into %j", (before, after) => {
    expect(bold(before)).toBe(after);
  });

  it("does not cut a link in two", () => {
    expect(bold("¦a [b¦c](x) d")).toBe("**¦a [bc](x)¦** d");
  });
});

describe("inserting", () => {
  const card = { name: "NerdAlert", path: "../../components/NerdAlert.tsx" };
  const insert = (text: string) =>
    run(text, (doc, block) =>
      insertBlock(doc, block, "<NerdAlert />", 0, card),
    );

  it("adds the component and its import", () => {
    expect(insert("---\ntitle: x\n---\n\na¦\n\nb\n")).toBe(
      '---\ntitle: x\n---\n\nimport NerdAlert from "../../components/NerdAlert.tsx";\n\na\n\n¦<NerdAlert />\n\nb\n',
    );
  });

  it("uses an empty block, and an import that is there", () => {
    const start = 'import NerdAlert from "x";\n\n';
    expect(insert(`${start}a\n\n¦\n`)).toBe(`${start}a\n\n¦<NerdAlert />\n`);
  });

  it("goes after the whole list, not into it", () => {
    const start = 'import NerdAlert from "x";\n\n';
    expect(insert(`${start}- a¦\n- b`)).toBe(
      `${start}- a\n- b\n\n¦<NerdAlert />`,
    );
  });

  it("replaces the selection when it goes in the text", () => {
    const result = run("a ¦b¦ c", (doc, _, from, to) =>
      insertInline(doc, { from, to }, "[b](x)"),
    );
    expect(result).toBe("a [b](x)¦ c");
  });
});

describe("pasteText", () => {
  const paste = (text: string, pasted: string) =>
    run(text, (doc, block, from, to) =>
      pasteText(doc, block, from, to, pasted),
    );

  it("links the selection when pasting a URL", () => {
    expect(paste("a ¦b¦ c", "https://x.com")).toBe("a [b](https://x.com)¦ c");
  });
  it("keeps paragraphs apart", () => {
    expect(paste("a¦", "b\r\n\r\nc")).toBe("ab\n\nc¦");
  });
  it("keeps list items and cells in one piece", () => {
    expect(paste("- a¦", "b\n\nc")).toBe("- ab c¦");
    expect(paste("| ¦ |\n| - |", "b|c")).toBe("| b\\|c¦ |\n| - |");
  });
});

describe("tables", () => {
  const table = makeTable(2, 2);
  it("grows by rows and columns", () => {
    const start = `¦${table}`.replace("¦|  ", "| ¦ ");
    expect(run(start, addTableRow)).toBe(`${table}\n| ¦ |  |`);
    expect(run(start, addTableColumn)).toBe(
      "|  |  | ¦ |\n| - | - | - |\n|  |  |  |",
    );
  });
});

describe("invalid MDX", () => {
  it("keeps the blocks around it", () => {
    const source = "a\n\nI b\n\nc";
    const blocks = getBlocks(source);
    const next = getBlocks("a\n\nI <3 b\n\nc", 6, { source, blocks });
    expect(next.map((b) => b.kind)).toEqual(["paragraph", "raw", "paragraph"]);
    expect(next.map((b) => b.id)).toEqual(blocks.map((b) => b.id));
    expect(next[1].error).toMatch(/Unexpected character/);
    expect(
      escapeSource({ source: "a\n\nI <3 b\n\nc", blocks: next }, next[1])
        .source,
    ).toBe("a\n\nI \\<3 b\n\nc");
  });
});

describe("diffText", () => {
  it("uses the cursor to tell equal letters apart", () => {
    expect(diffText("aa", "aaa", 1)).toEqual({ from: 0, to: 0, text: "a" });
    expect(diffText("aaa", "aa", 1)).toEqual({ from: 1, to: 2, text: "" });
    expect(diffText("teh x", "the x", 3)).toMatchObject({ to: 3 });
  });
});
