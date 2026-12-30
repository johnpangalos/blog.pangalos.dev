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

const LEADING_IMPORT =
  /^import\s+(.+?)\s+from\s+["'][^"']+["'];?[ \t]*(?:\n|$)/;

/**
 * Split a post so that the rich text editor only sees prose and components.
 * MDXEditor drops `export` statements and rewrites imports, so we keep both
 * ourselves. Throws when the MDX is invalid.
 */
export function splitDocument(content: string): MdxDocument {
  const { yaml, rest } = splitFrontmatter(content);
  const tree = fromMarkdown(rest, {
    extensions: [mdxjs()],
    mdastExtensions: [mdxFromMarkdown()],
  });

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
  while (match) {
    const name = match[1];
    const known = new RegExp(`^import\\s[^\\n]*\\b${name}\\b`, "m");
    if (!known.test(esm)) added.push(match[0].trim());
    body = body.slice(match[0].length).trimStart();
    match = body.match(LEADING_IMPORT);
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
