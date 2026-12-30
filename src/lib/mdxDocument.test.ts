import { describe, it, expect } from "vitest";
import { joinDocument, mergeEditorOutput, splitDocument } from "./mdxDocument";

const POST = `---
title: "x"
---

import Tooltip from "../../components/Tooltip.astro";

export const rant = \`
First line.

import nothing from "here"\`;

Hello <Tooltip main="you" hover={rant} />
`;

describe("splitDocument", () => {
  it("keeps imports and exports out of the body", () => {
    const { yaml, esm, body } = splitDocument(POST);
    expect(yaml).toBe('title: "x"');
    expect(esm).toContain("export const rant");
    expect(body).toBe('Hello <Tooltip main="you" hover={rant} />');
  });

  it("puts the document back together", () => {
    expect(joinDocument(splitDocument(POST))).toBe(POST);
  });

  it("throws on invalid MDX", () => {
    expect(() => splitDocument("Hello {oops")).toThrow();
  });

  const posts = import.meta.glob<string>("../content/blog/*.mdx", {
    query: "?raw",
    import: "default",
    eager: true,
  });
  it.each(Object.entries(posts))("splits %s without losing text", (_, post) => {
    const squash = (text: string) => text.replace(/\s+/g, "");
    expect(squash(joinDocument(splitDocument(post)))).toBe(squash(post));
  });
});

describe("mergeEditorOutput", () => {
  it("keeps our statements and adds only new imports", () => {
    const { esm } = splitDocument(POST);
    const output = `import Tooltip from '../../components/Tooltip.astro'

import Link from '../../components/Link.tsx'

Hello`;
    expect(mergeEditorOutput(esm, output)).toEqual({
      esm: `import Link from '../../components/Link.tsx'\n${esm}`,
      body: "Hello",
    });
  });
});
