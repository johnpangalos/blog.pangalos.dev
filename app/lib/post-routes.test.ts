import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isPublishedSource, listPostFiles } from "./post-routes";

const requiredFields = [
  'author: "John Pangalos"',
  'title: "Post"',
  'date: "May 1, 2025"',
  'description: "d"',
  "tags: []",
  "categories: []",
].join("\n");

function post(draftLine: string): string {
  return `---\n${requiredFields}\n${draftLine}---\n\nBody\n`;
}

describe("isPublishedSource", () => {
  it("publishes a post without a draft key", () => {
    expect(isPublishedSource(post(""))).toBe(true);
  });

  it("publishes a post with draft: false", () => {
    expect(isPublishedSource(post("draft: false\n"))).toBe(true);
  });

  it("publishes a post with draft: false and a trailing comment", () => {
    expect(isPublishedSource(post("draft: false # ready\n"))).toBe(true);
  });

  it("publishes a CRLF post with draft: false", () => {
    const crlf = post("draft: false\n").replace(/\n/g, "\r\n");
    expect(isPublishedSource(crlf)).toBe(true);
  });

  it("keeps draft: true unpublished", () => {
    expect(isPublishedSource(post("draft: true\n"))).toBe(false);
  });

  it("keeps a CRLF draft: true unpublished", () => {
    const crlf = post("draft: true\n").replace(/\n/g, "\r\n");
    expect(isPublishedSource(crlf)).toBe(false);
  });

  it("keeps a quoted-key draft: true unpublished", () => {
    expect(isPublishedSource(post('"draft": true\n'))).toBe(false);
  });

  it("keeps draft written with spaces before the colon unpublished", () => {
    expect(isPublishedSource(post("draft : true\n"))).toBe(false);
  });

  it("keeps draft: true with a trailing comment unpublished", () => {
    expect(isPublishedSource(post("draft: true # comment\n"))).toBe(false);
  });

  it("publishes draft: False, which YAML 1.2 reads as a boolean", () => {
    expect(isPublishedSource(post("draft: False\n"))).toBe(true);
  });

  it("keeps a draft value that is not a boolean unpublished", () => {
    expect(isPublishedSource(post('draft: "false"\n'))).toBe(false);
    expect(isPublishedSource(post("draft:\n"))).toBe(false);
  });

  it("keeps frontmatter that does not parse unpublished", () => {
    const broken = `---\n${requiredFields}\ntitle: [unclosed\n---\n\nBody\n`;
    expect(isPublishedSource(broken)).toBe(false);
  });

  it("keeps frontmatter missing a required field unpublished", () => {
    const missingTitle = `---\n${requiredFields.replace('title: "Post"\n', "")}\n---\n\nBody\n`;
    expect(isPublishedSource(missingTitle)).toBe(false);
  });

  it("fails closed on a file without frontmatter", () => {
    expect(isPublishedSource("# Just a heading\n")).toBe(false);
  });
});

describe("listPostFiles", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "post-routes-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("lists only .mdx files, sorted, with their publish state", () => {
    writeFileSync(join(dir, "b-draft.mdx"), post("draft: true\n"));
    writeFileSync(join(dir, "a-live.mdx"), post("draft: false\n"));
    writeFileSync(join(dir, "c-bare.mdx"), post(""));
    writeFileSync(join(dir, "d-quoted.mdx"), post('"draft": true\n'));
    writeFileSync(join(dir, "notes.txt"), "draft: true");

    expect(listPostFiles(dir)).toEqual([
      { slug: "a-live", published: true },
      { slug: "b-draft", published: false },
      { slug: "c-bare", published: true },
      { slug: "d-quoted", published: false },
    ]);
  });

  it("throws when the content directory is missing", () => {
    expect(() => listPostFiles(join(dir, "missing"))).toThrow(/ENOENT/);
  });
});
