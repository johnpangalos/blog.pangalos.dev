import { describe, it, expect } from "vitest";
import {
  findLossyMarkdown,
  joinDocument,
  mergeEditorOutput,
  splitDocument,
} from "./mdxDocument";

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

describe("mergeEditorOutput with similar imports", () => {
  const output = "import Link from './Link.tsx'\n\nHello";

  it("adds an import whose name only appears in another path", () => {
    const { esm } = mergeEditorOutput('import A from "./Link.tsx";', output);
    expect(esm).toContain("import Link from");
  });

  it("leaves prose that starts like an import alone", () => {
    const prose = 'import goods and tea from "China"';
    expect(mergeEditorOutput("", prose)).toEqual({ esm: "", body: prose });
  });

  it("does not repeat a name from a multi-line import", () => {
    const existing = 'import {\n  Link\n} from "./x";';
    expect(mergeEditorOutput(existing, output).esm).toBe(existing);
  });
});

describe("findLossyMarkdown", () => {
  it.each([
    "Text[^1]\n\n[^1]: The note",
    "one\\\ntwo",
    "one  \ntwo",
    "3. three\n4. four",
    "- a\n\n  b",
    "**[a](https://x.com)**",
    "<div>\n  3. three\n</div>",
  ])("flags %j", (body) => {
    expect(findLossyMarkdown(body)).not.toBeNull();
  });

  it.each([
    "1. one\n2. two",
    "- a\n  - b",
    "**b** [a](https://x.com)",
    "`[^1]` and one\ntwo",
    "",
  ])("accepts %j", (body) => {
    expect(findLossyMarkdown(body)).toBeNull();
  });
});
