import { describe, expect, it } from "vitest";
import { getBlocks } from "./blocks";
import {
  getValues,
  insertFootnote,
  setValues,
  writeComponent,
} from "./components";
import { parsePost, type MdxNode } from "./mdx";

function findNode(source: string, type: string): MdxNode {
  const queue = [...parsePost(source).children];
  for (const node of queue) {
    if (node.type.startsWith(type)) return node;
    if ("children" in node) queue.push(...(node.children as MdxNode[]));
  }
  throw new Error(`No ${type}`);
}

function change(
  source: string,
  type: string,
  values: Record<string, string>,
): string {
  const node = findNode(source, type);
  return setValues(source, node, { ...getValues(source, node), ...values });
}

describe("setValues", () => {
  it.each([
    [
      `<Tooltip  main="a" id='1' hover={rant} />`,
      { main: "b" },
      `<Tooltip  main="b" id='1' hover={rant} />`,
    ],
    [
      `<Tooltip main="a" hover={rant} />`,
      { hover: "other" },
      `<Tooltip main="a" hover={other} />`,
    ],
    [
      `<Tooltip main="a" hover="b" />`,
      { to: "x", hover: `say "hi"` },
      `<Tooltip main="a" hover='say "hi"' to="x" />`,
    ],
    [
      `<Tooltip main="a" to="x" hover="b" />`,
      { to: "" },
      `<Tooltip main="a" hover="b" />`,
    ],
    [`<Link to="x">a *b*</Link>`, { to: "y" }, `<Link to="y">a *b*</Link>`],
    [
      `<FootnoteLink number={1}/>`,
      { number: "2" },
      `<FootnoteLink number={2}/>`,
    ],
  ])("changes only what is new in %s", (before, values, after) => {
    expect(change(`x ${before} y`, "mdxJsx", values)).toBe(`x ${after} y`);
  });

  it("round-trips quotes and entities", () => {
    const hover = `"a" & 'b' &amp; <c> {d}`;
    const source = change('x <Tooltip main="" hover="" />', "mdxJsx", {
      hover,
    });
    expect(getValues(source, findNode(source, "mdxJsx")).hover).toBe(hover);
  });

  it("changes links and images", () => {
    expect(change('[a *b*](x "t")', "link", { url: "y z" })).toBe(
      '[a *b*](<y z> "t")',
    );
    expect(change("![a](x)", "image", { alt: "b]" })).toBe("![b\\]](x)");
  });

  it("lets anything else be edited as source", () => {
    expect(change("a {/* b */} c", "mdxText", { source: "{1}" })).toBe(
      "a {1} c",
    );
  });
});

describe("writeComponent", () => {
  it("leaves out optional fields that are empty", () => {
    expect(writeComponent("YouTube", { videoId: "x", title: "" })).toBe(
      '<YouTube videoId="x" />',
    );
  });
});

describe("insertFootnote", () => {
  it("numbers it, and adds its text after the last one", () => {
    const source = `import FootnoteLink from "a";
import FootnoteAnchor from "b";

One <FootnoteLink number={1} /> two

<div>
<FootnoteAnchor number={1} /> First
</div>

End
`;
    const at = source.indexOf(" two") + 4;
    const edit = insertFootnote(
      { source, blocks: getBlocks(source) },
      { from: at, to: at },
    );
    expect(edit.source).toBe(
      source
        .replace(" two", " two<FootnoteLink number={2} />")
        .replace(
          "First\n</div>",
          "First\n</div>\n\n<div>\n<FootnoteAnchor number={2} /> \n</div>",
        ),
    );
    const { head } = edit.selection;
    expect(edit.source.slice(0, head)).toMatch(/number=\{2\} \/> $/);
    const block = getBlocks(edit.source, head).find((b) => b.textTo === head);
    expect(block?.wrapper).toBe("div");
  });

  it("works in a post without footnotes", () => {
    const edit = insertFootnote(
      { source: "a\n", blocks: getBlocks("a\n") },
      { from: 1, to: 1 },
    );
    expect(edit.source).toContain("a<FootnoteLink number={1} />\n\n<div>");
    expect(edit.source.match(/^import /gm)).toHaveLength(2);
    expect(edit.source.slice(0, edit.selection.head)).toMatch(/\{1\} \/> $/);
  });
});
