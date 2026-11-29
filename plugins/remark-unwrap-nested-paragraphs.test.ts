import { describe, expect, it } from "vitest";
import remarkUnwrapNestedParagraphs from "./remark-unwrap-nested-paragraphs";

type Node = { type: string; name?: string; value?: string; children?: Node[] };

function run(tree: Node): Node {
  remarkUnwrapNestedParagraphs()(tree);
  return tree;
}

describe("remarkUnwrapNestedParagraphs", () => {
  it("replaces a paragraph inside a JSX <p> with its children", () => {
    const text = { type: "text", value: "hello" };
    const tree = run({
      type: "root",
      children: [
        {
          type: "mdxJsxFlowElement",
          name: "p",
          children: [{ type: "paragraph", children: [text] }],
        },
      ],
    });
    expect(tree.children?.[0].children).toEqual([text]);
  });

  it("leaves paragraphs outside a JSX <p> alone", () => {
    const tree = run({
      type: "root",
      children: [
        { type: "paragraph", children: [{ type: "text", value: "x" }] },
      ],
    });
    expect(tree.children?.[0].type).toBe("paragraph");
  });

  it("leaves other JSX elements' paragraphs alone", () => {
    const tree = run({
      type: "root",
      children: [
        {
          type: "mdxJsxFlowElement",
          name: "div",
          children: [{ type: "paragraph", children: [] }],
        },
      ],
    });
    expect(tree.children?.[0].children?.[0].type).toBe("paragraph");
  });
});
