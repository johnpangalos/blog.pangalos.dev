import { getAttribute } from "../../../../lib/editor/components";
import { isJsx } from "../../../../lib/editor/mdx";
import type { Token } from "../../../../lib/editor/tokens";

function getLook(token: Token): { className: string; label: string } {
  const { node, label, side } = token;
  if (label !== undefined) return { className: "mdx-entity", label };
  if (!node) return { className: "mdx-chip", label: "?" };

  if (node.type === "link" || (isJsx(node) && node.name === "Link")) {
    if (side === "open") return { className: "mdx-link-start", label: "" };
    return { className: "mdx-link-end", label: "↗" };
  }
  if (isJsx(node)) {
    const name = node.name ?? "";
    if (name === "Tooltip") {
      const main = getAttribute(node, "main");
      return { className: "mdx-tooltip", label: main || "empty tooltip" };
    }
    if (name === "FootnoteLink" || name === "FootnoteAnchor") {
      const number = getAttribute(node, "number");
      return { className: "mdx-footnote", label: number || "?" };
    }
    if (side === "close") return { className: "mdx-tag", label: `/${name}` };
    if (side === "open" || name === "wbr") {
      return { className: "mdx-tag", label: name };
    }
    return { className: "mdx-chip", label: `<${name}>` };
  }
  if (node.type === "mdxTextExpression") {
    return { className: "mdx-chip", label: `{${node.value}}` };
  }
  if (node.type === "footnoteReference") {
    return { className: "mdx-footnote", label: node.identifier };
  }
  return { className: "mdx-chip", label: node.type };
}

/** Draws something in the text that is edited as a whole. */
export function renderAtom(token: Token): HTMLElement {
  const element = document.createElement("span");
  if (token.node?.type === "image") {
    const image = document.createElement("img");
    image.src = token.node.url;
    image.alt = token.node.alt || "Image without description";
    element.className = "mdx-image";
    element.append(image);
    return element;
  }
  const { className, label } = getLook(token);
  const marks = token.marks.map((mark) => `mdx-${mark}`);
  element.className = [...marks, className].join(" ");
  element.textContent = label;
  return element;
}
