import {
  endOf,
  getTags,
  isJsx,
  parsePost,
  startOf,
  type JsxNode,
  type MdxNode,
} from "./mdx";
import { insertBlock, insertInline, replace } from "./commands";
import type { Doc, Edit, NeededImport } from "./commands";
import type { Block } from "./blocks";

export interface Field {
  name: string;
  label: string;
  placeholder?: string;
  isLong?: boolean;
  /** Written as `name={1}` rather than `name="1"`. */
  isNumber?: boolean;
  isOptional?: boolean;
  /** Tidy up what was typed. */
  clean?: (value: string) => string;
}

export interface BlogComponent {
  fields: Field[];
  path: string;
}

function getVideoId(value: string): string {
  const match =
    /(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([\w-]{11})/.exec(value);
  return match?.[1] ?? value.trim();
}

/** The blog's own components, and what can be set on them. */
export const COMPONENTS: Record<string, BlogComponent> = {
  Tooltip: {
    path: "../../components/Tooltip.astro",
    fields: [
      { name: "main", label: "Text" },
      { name: "hover", label: "Tooltip", isLong: true },
      { name: "to", label: "Link", placeholder: "optional", isOptional: true },
    ],
  },
  Link: {
    path: "../../components/Link.tsx",
    fields: [{ name: "to", label: "URL" }],
  },
  FootnoteLink: {
    path: "../../components/FootnoteLink.tsx",
    fields: [{ name: "number", label: "Number", isNumber: true }],
  },
  FootnoteAnchor: {
    path: "../../components/FootnoteAnchor.tsx",
    fields: [{ name: "number", label: "Number", isNumber: true }],
  },
  NerdAlert: { path: "../../components/NerdAlert.tsx", fields: [] },
  SpoilerAlert: { path: "../../components/SpoilerAlert.tsx", fields: [] },
  YouTube: {
    path: "../../components/YouTube.tsx",
    fields: [
      {
        name: "videoId",
        label: "Video",
        placeholder: "YouTube link or ID",
        clean: getVideoId,
      },
      {
        name: "title",
        label: "Title",
        placeholder: "optional",
        isOptional: true,
      },
    ],
  },
};

export function getImport(name: string): NeededImport {
  return { name, path: COMPONENTS[name].path };
}

/** An attribute's text, or its code when it is written as `{code}`. */
export function getAttribute(node: JsxNode, name: string): string {
  for (const attribute of node.attributes) {
    if (attribute.type !== "mdxJsxAttribute" || attribute.name !== name) {
      continue;
    }
    if (typeof attribute.value === "string") return attribute.value;
    return attribute.value?.value ?? "";
  }
  return "";
}

function writeAttribute(name: string, value: string, isCode: boolean): string {
  if (isCode) return `${name}={${value}}`;
  const text = value.replace(/&(?=#?\w+;)/g, "&amp;");
  if (text.includes('"') && !text.includes("'")) return `${name}='${text}'`;
  return `${name}="${text.replaceAll('"', "&quot;")}"`;
}

const SOURCE: Field = { name: "source", label: "MDX", isLong: true };
const URL_FIELD: Field = { name: "url", label: "URL", placeholder: "https://" };

/** What can be edited about something in the post. */
export function getFields(node: MdxNode): Field[] {
  if (isJsx(node) && COMPONENTS[node.name ?? ""]) {
    return COMPONENTS[node.name ?? ""].fields;
  }
  if (node.type === "link") return [URL_FIELD];
  if (node.type === "image") {
    return [
      URL_FIELD,
      { name: "alt", label: "Describes it", isOptional: true },
    ];
  }
  if (node.type === "thematicBreak") return [];
  return [SOURCE];
}

/** The part of the source that the fields are about. */
function getEditedRange(source: string, node: MdxNode): [number, number] {
  const from = startOf(node);
  if (isJsx(node)) {
    const tags = getTags(source, node);
    const isComponent = /^[A-Z]/.test(node.name ?? "");
    if (tags && isComponent) return [from, tags.openEnd];
  }
  return [from, endOf(node)];
}

export function getValues(
  source: string,
  node: MdxNode,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const { name } of getFields(node)) {
    if (name === "source") {
      values.source = source.slice(...getEditedRange(source, node));
    } else if (isJsx(node)) values[name] = getAttribute(node, name);
    else if (name === "url" && "url" in node) values.url = node.url;
    else if (name === "alt" && "alt" in node) values.alt = node.alt ?? "";
  }
  return values;
}

function writeUrl(url: string): string {
  const trimmed = url.trim();
  if (/[\s()<>]/.test(trimmed)) {
    return `<${trimmed.replace(/[<>]/g, encodeURIComponent)}>`;
  }
  return trimmed;
}

/** The source with new values for something in it. */
export function setValues(
  source: string,
  node: MdxNode,
  values: Record<string, string>,
): string {
  const [from, to] = getEditedRange(source, node);
  const old = getValues(source, node);
  if ("source" in old) return replace(source, from, to, values.source);

  if (node.type === "link" || node.type === "image") {
    let title = "";
    if (node.title) title = ` ${JSON.stringify(node.title)}`;
    const target = `](${writeUrl(values.url)}${title})`;
    if (node.type === "image") {
      const alt = values.alt.replace(/([[\]\\])/g, "\\$1");
      return replace(source, from, to, `![${alt}${target}`);
    }
    const textEnd = endOf(node.children.at(-1)!);
    return replace(source, textEnd, to, target);
  }
  if (!isJsx(node)) return source;

  let result = source;
  // Backwards, so that earlier positions stay right.
  const changes: { from: number; to: number; text: string }[] = [];
  let end = from + 1 + (node.name ?? "").length;
  const last = node.attributes.at(-1);
  if (last) end = endOf(last);
  for (const field of getFields(node)) {
    const value = values[field.name] ?? "";
    if (value === old[field.name]) continue;
    const attribute = node.attributes.find(
      (a) => a.type === "mdxJsxAttribute" && a.name === field.name,
    );
    const isCode =
      field.isNumber ||
      (attribute !== undefined &&
        attribute.value !== null &&
        typeof attribute.value === "object");
    let text = "";
    if (value !== "" || !field.isOptional) {
      text = writeAttribute(field.name, value, isCode);
    }
    if (!attribute) {
      changes.push({ from: end, to: end, text: ` ${text}` });
      continue;
    }
    let start = startOf(attribute);
    while (text === "" && /\s/.test(source[start - 1])) start -= 1;
    changes.push({ from: start, to: endOf(attribute), text });
  }
  changes.sort((a, b) => b.from - a.from);
  for (const change of changes) {
    result = replace(result, change.from, change.to, change.text);
  }
  return result;
}

export function writeComponent(
  name: string,
  values: Record<string, string>,
): string {
  const attributes = COMPONENTS[name].fields
    .filter((field) => values[field.name] || !field.isOptional)
    .map((field) => {
      const value = values[field.name] ?? "";
      return ` ${writeAttribute(field.name, value, field.isNumber ?? false)}`;
    });
  return `<${name}${attributes.join("")} />`;
}

export function writeLink(text: string, url: string): string {
  return `[${text}](${writeUrl(url)})`;
}

export function writeImage(alt: string, url: string): string {
  return `![${alt.replace(/([[\]\\])/g, "\\$1")}](${writeUrl(url)})`;
}

/** All footnotes in the post, in order. */
function findComponents(source: string, name: string): JsxNode[] {
  const found: JsxNode[] = [];
  function visit(node: MdxNode) {
    if (isJsx(node) && node.name === name) found.push(node);
    if ("children" in node) (node.children as MdxNode[]).forEach(visit);
  }
  parsePost(source).children.forEach(visit);
  return found;
}

/** Add a footnote: its number at the cursor, and its text at the end. */
export function insertFootnote(
  doc: Doc,
  range: { from: number; to: number },
): Edit {
  const numbers = ["FootnoteLink", "FootnoteAnchor"]
    .flatMap((name) => findComponents(doc.source, name))
    .map((node) => Number(getAttribute(node, "number")) || 0);
  const number = String(Math.max(0, ...numbers) + 1);

  const link = writeComponent("FootnoteLink", { number });
  let source = insertInline(
    doc,
    { from: range.to, to: range.to },
    link,
    getImport("FootnoteLink"),
  ).source;

  const start = `<div>\n${writeComponent("FootnoteAnchor", { number })} `;
  const lastNote = findComponents(source, "FootnoteAnchor").at(-1);
  let at = source.trimEnd().length;
  for (const node of parsePost(source).children) {
    if (!lastNote) break;
    if (startOf(node) <= startOf(lastNote) && endOf(node) >= endOf(lastNote)) {
      at = endOf(node);
    }
  }
  const before = "\n\n";
  source = replace(source, at, at, `${before}${start}\n</div>`);
  const cursor = at + before.length + start.length;
  // Adds nothing but the import, which moves the cursor along.
  return insertInline(
    { source, blocks: [] },
    { from: cursor, to: cursor },
    "",
    getImport("FootnoteAnchor"),
  );
}

export function insertComponent(
  doc: Doc,
  block: Block | undefined,
  name: string,
  values: Record<string, string>,
): Edit {
  const code = writeComponent(name, values);
  return insertBlock(doc, block, code, 0, getImport(name));
}
