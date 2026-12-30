import { fromMarkdown } from "mdast-util-from-markdown";
import { mdxFromMarkdown } from "mdast-util-mdx";
import { mdxjs } from "micromark-extension-mdxjs";
import { splitFrontmatter } from "./frontmatter";

export interface MdxDocument {
  yaml: string | null;
  /** Top-level import/export statements, exactly as written. */
  esm: string;
  /** Everything the rich text editor is allowed to touch. */
  body: string;
}

const LEADING_IMPORT = /^import\s+.+?\s+from\s+["'][^"']+["'];?[ \t]*(?:\n|$)/;

function parseMdx(source: string) {
  return fromMarkdown(source, {
    extensions: [mdxjs()],
    mdastExtensions: [mdxFromMarkdown()],
  });
}

type Root = ReturnType<typeof parseMdx>;
type MdxNode = Root | Root["children"][number];

/** Names bound by the import statements in this ESM source. */
function getImportedNames(esm: string): Set<string> {
  const names = new Set<string>();
  for (const node of parseMdx(esm).children) {
    if (node.type !== "mdxjsEsm") continue;
    for (const statement of node.data?.estree?.body ?? []) {
      if (statement.type !== "ImportDeclaration") continue;
      for (const { local } of statement.specifiers) names.add(local.name);
    }
  }
  return names;
}

/**
 * MDXEditor accepts some Markdown but changes its meaning when saving. Returns
 * what this body has of that, or null when it is safe to edit as rich text.
 */
export function findLossyMarkdown(body: string): string | null {
  function visit(node: MdxNode, inFormatting: boolean): string | null {
    if (node.type === "break") return "hard line breaks";
    if (node.type === "text" && /\[\^[^\]]+\]/.test(node.value)) {
      return "[^1] footnotes";
    }
    if (node.type === "list" && node.ordered && node.start !== 1) {
      return "numbered lists that don't start at 1";
    }
    if (node.type === "listItem") {
      const paragraphs = node.children.filter((c) => c.type === "paragraph");
      if (paragraphs.length > 1) return "list items with several paragraphs";
    }
    if (node.type === "link" && inFormatting) return "bold or italic links";

    if (!("children" in node)) return null;
    const formats =
      inFormatting || node.type === "strong" || node.type === "emphasis";
    for (const child of node.children) {
      const found = visit(child, formats);
      if (found) return found;
    }
    return null;
  }
  return visit(parseMdx(body), false);
}

/**
 * Split a post so that the rich text editor only sees prose and components.
 * MDXEditor drops `export` statements and rewrites imports, so we keep both
 * ourselves. Throws when the MDX is invalid.
 */
export function splitDocument(content: string): MdxDocument {
  const { yaml, rest } = splitFrontmatter(content);
  const tree = parseMdx(rest);

  const statements: string[] = [];
  let body = "";
  let position = 0;
  for (const node of tree.children) {
    if (node.type !== "mdxjsEsm") continue;
    const start = node.position?.start.offset ?? 0;
    const end = node.position?.end.offset ?? 0;
    body += rest.slice(position, start);
    statements.push(rest.slice(start, end));
    position = end;
  }
  body += rest.slice(position);

  return { yaml, esm: statements.join("\n\n"), body: body.trim() };
}

/**
 * Fold the imports MDXEditor puts at the top of its output into our own list.
 * Statements we already have win; only newly used components are added.
 */
export function mergeEditorOutput(
  esm: string,
  output: string,
): { esm: string; body: string } {
  let body = output.trimStart();
  const added: string[] = [];

  let match = body.match(LEADING_IMPORT);
  if (match) {
    const known = getImportedNames(esm);
    while (match) {
      const statement = match[0].trim();
      let names: Set<string>;
      try {
        names = getImportedNames(statement);
      } catch {
        // Prose that starts like an import. Saving reports it as invalid.
        break;
      }
      if ([...names].some((name) => !known.has(name))) added.push(statement);
      body = body.slice(match[0].length).trimStart();
      match = body.match(LEADING_IMPORT);
    }
  }

  // Imports go first: the existing block may start with a multi-line export.
  const merged = [added.join("\n"), esm].filter(Boolean).join("\n");
  return { esm: merged, body };
}

export function joinDocument({ yaml, esm, body }: MdxDocument): string {
  const parts: string[] = [];
  if (yaml !== null) parts.push(`---\n${yaml}\n---`);
  if (esm) parts.push(esm);
  if (body) parts.push(body.trim());
  return `${parts.join("\n\n")}\n`;
}
