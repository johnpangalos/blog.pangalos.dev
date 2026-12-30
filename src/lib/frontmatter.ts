import { parseDocument, isMap, isScalar, Scalar } from "yaml";

export interface PostDetails {
  title: string;
  date: string;
  description: string;
  tags: string[];
  categories: string[];
}

const FRONTMATTER = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;

/** Split a post into its raw YAML (null when there is none) and the rest. */
export function splitFrontmatter(content: string): {
  yaml: string | null;
  rest: string;
} {
  const match = content.match(FRONTMATTER);
  if (!match) return { yaml: null, rest: content };
  return { yaml: match[1] ?? "", rest: content.slice(match[0].length) };
}

export function replaceYaml(content: string, yaml: string): string {
  return `---\n${yaml}\n---\n${splitFrontmatter(content).rest}`;
}

/** Returns a message describing why the YAML is invalid, or null when valid. */
export function getFrontmatterError(yaml: string): string | null {
  const doc = parseDocument(yaml);
  if (doc.errors.length > 0) return doc.errors[0].message;
  if (doc.contents !== null && !isMap(doc.contents)) {
    return "Frontmatter must be a list of fields";
  }
  return null;
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function toList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(toText);
}

export function readDetails(yaml: string): PostDetails {
  const data = (parseDocument(yaml).toJS() ?? {}) as Record<string, unknown>;
  return {
    title: toText(data.title),
    date: toText(data.date),
    description: toText(data.description),
    tags: toList(data.tags),
    categories: toList(data.categories),
  };
}

/** Change one field, leaving every other field as it was written. */
export function setDetail<K extends keyof PostDetails>(
  yaml: string,
  key: K,
  value: PostDetails[K],
): string {
  const doc = parseDocument(yaml);
  if (Array.isArray(value)) {
    doc.set(key, doc.createNode(value, { flow: true }));
  } else {
    doc.set(key, value);
    // Astro reads an unquoted 2026-01-01 as a date and rejects the post.
    const node = doc.get(key, true);
    if (isScalar(node) && node.type === Scalar.PLAIN) {
      node.type = Scalar.QUOTE_DOUBLE;
    }
  }
  return doc
    .toString({
      lineWidth: 0,
      defaultStringType: "QUOTE_DOUBLE",
      defaultKeyType: "PLAIN",
      flowCollectionPadding: false,
    })
    .trimEnd();
}

export function isDraftContent(content: string): boolean {
  const { yaml } = splitFrontmatter(content);
  if (yaml === null || getFrontmatterError(yaml)) return false;
  return parseDocument(yaml).get("draft") === true;
}

export function setDraftFlag(content: string, draft: boolean): string {
  const { yaml } = splitFrontmatter(content);
  if (yaml === null) return content;

  const line = /^draft:.*$/m;
  if (line.test(yaml)) {
    return replaceYaml(content, yaml.replace(line, `draft: ${draft}`));
  }
  return replaceYaml(content, `${yaml}\ndraft: ${draft}`);
}
