type Node = { type: string; name?: string | null; children?: Node[] };

// In MDX, `<p>\ntext\n</p>` parses as a JSX <p> wrapping a markdown paragraph,
// which renders as <p><p>text</p></p>. Replace each such paragraph with its
// children so the JSX <p> holds the text directly.
function unwrapParagraph(node: Node): Node[] {
  if (node.type === "paragraph") return node.children ?? [];
  return [node];
}

function unwrapNestedParagraphs(node: Node): void {
  if (!node.children) return;
  if (node.type === "mdxJsxFlowElement" && node.name === "p") {
    node.children = node.children.flatMap(unwrapParagraph);
  }
  node.children.forEach(unwrapNestedParagraphs);
}

export default function remarkUnwrapNestedParagraphs() {
  return (tree: Node) => unwrapNestedParagraphs(tree);
}
