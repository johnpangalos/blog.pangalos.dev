import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { mdxFromMarkdown } from "mdast-util-mdx";
import { gfm } from "micromark-extension-gfm";
import { mdxjs } from "micromark-extension-mdxjs";
import { splitFrontmatter } from "../frontmatter";

/** Parses like the site does. Throws when the MDX is invalid. */
function parse(source: string) {
  return fromMarkdown(source, {
    extensions: [mdxjs(), gfm()],
    mdastExtensions: [mdxFromMarkdown(), gfmFromMarkdown()],
  });
}

export type Root = ReturnType<typeof parse>;
type AnyNode = Root["children"][number];
export type NodeOf<T extends AnyNode["type"]> = Extract<AnyNode, { type: T }>;
export type MdxNode = AnyNode;
export type JsxNode = NodeOf<"mdxJsxFlowElement" | "mdxJsxTextElement">;

export function isJsx(node: MdxNode): node is JsxNode {
  return node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement";
}

/** Where the text after the frontmatter starts. */
export function getBodyStart(source: string): number {
  return source.length - splitFrontmatter(source).rest.length;
}

/** Parse a whole post. Positions count from the start of the file. */
export function parsePost(source: string): Root {
  const start = getBodyStart(source);
  // Blank out the frontmatter instead of cutting it, to keep the positions.
  const blank = source.slice(0, start).replace(/[^\n]/g, " ");
  return parse(blank + source.slice(start));
}

export function startOf(node: { position?: Root["position"] }): number {
  return node.position?.start.offset ?? 0;
}

export function endOf(node: { position?: Root["position"] }): number {
  return node.position?.end.offset ?? 0;
}

export function getChildren(node: MdxNode): MdxNode[] {
  if ("children" in node) return node.children as MdxNode[];
  return [];
}

export interface Tags {
  /** End of `<p class="x">`. */
  openEnd: number;
  /** Start of `</p>`. */
  closeStart: number;
}

/** Where an element's tags are, or null when it closes itself. */
export function getTags(source: string, node: JsxNode): Tags | null {
  const start = startOf(node);
  const end = endOf(node);
  if (source.slice(start, end).endsWith("/>")) return null;
  const lastAttribute = node.attributes.at(-1);
  let position = start + 1 + (node.name ?? "").length;
  if (lastAttribute) position = endOf(lastAttribute);
  const openEnd = source.indexOf(">", position) + 1;
  // A closing tag can't contain attributes, so this finds this element's own.
  const closeStart = source.lastIndexOf("</", end - 1);
  if (openEnd >= end || closeStart < openEnd) return null;
  return { openEnd, closeStart };
}

const decoded = new Map<string, string>();

/** The character that `&darr;` stands for, or the same text when unknown. */
export function decodeEntity(entity: string): string {
  const known = decoded.get(entity);
  if (known !== undefined) return known;
  let value = entity;
  const paragraph = fromMarkdown(entity).children[0];
  if (paragraph?.type === "paragraph") {
    const text = paragraph.children[0];
    if (text?.type === "text") value = text.value;
  }
  decoded.set(entity, value);
  return value;
}

/** Add `import name from "path"`, unless the post already has that name. */
export function addImport(source: string, name: string, path: string): string {
  let at = getBodyStart(source);
  let before = "\n";
  let hasImports = false;
  for (const node of parsePost(source).children) {
    if (node.type !== "mdxjsEsm") continue;
    for (const statement of node.data?.estree?.body ?? []) {
      if (statement.type !== "ImportDeclaration") continue;
      const names = statement.specifiers.map(({ local }) => local.name);
      if (names.includes(name)) return source;
    }
    // New imports go on top: the block may end with a multi-line export.
    if (!hasImports) {
      at = startOf(node);
      before = "";
    }
    hasImports = true;
  }
  const statement = `import ${name} from "${path}";\n`;
  let after = "";
  if (!hasImports && !source.slice(at).startsWith("\n")) after = "\n";
  return source.slice(0, at) + before + statement + after + source.slice(at);
}
