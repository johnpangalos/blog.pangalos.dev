import { describe, it, expect } from "vitest";
import {
  getFrontmatterError,
  isDraftContent,
  readDetails,
  setDetail,
  setDraftFlag,
} from "./frontmatter";

const YAML = `author: "John Pangalos"
title: "a.post"
date: "May 2, 2021"
description: 'It''s fine'
tags: ["web-dev", "svelte"]
categories: []`;

describe("details", () => {
  it("reads every field", () => {
    expect(readDetails(YAML)).toEqual({
      title: "a.post",
      date: "May 2, 2021",
      description: "It's fine",
      tags: ["web-dev", "svelte"],
      categories: [],
    });
  });

  it("changes one field and leaves the others as written", () => {
    expect(setDetail(YAML, "title", 'say "hi"')).toBe(
      YAML.replace('"a.post"', '"say \\"hi\\""'),
    );
    expect(setDetail(YAML, "categories", ["web", "ai"])).toBe(
      YAML.replace("categories: []", 'categories: ["web", "ai"]'),
    );
  });

  it("quotes values that Astro would otherwise read as dates", () => {
    expect(setDetail("date: May 2", "date", "2026-01-01")).toBe(
      'date: "2026-01-01"',
    );
  });

  it("reports invalid YAML", () => {
    expect(getFrontmatterError(YAML)).toBeNull();
    expect(getFrontmatterError('title: "oops')).not.toBeNull();
  });
});

describe("draft flag", () => {
  it.each([
    ["draft: true # not yet", true],
    ["draft: True", true],
    ["draft: false", false],
    ["seo:\n  draft: true", false],
    ['draft: true\ntitle: "broken', false],
  ])("reads %j as %s", (yaml, expected) => {
    expect(isDraftContent(`---\n${yaml}\n---\n`)).toBe(expected);
  });

  it("only looks at the frontmatter", () => {
    const content = `---\ntitle: "x"\n---\n\ndraft: true\n`;
    expect(isDraftContent(content)).toBe(false);
    expect(setDraftFlag(content, false)).toBe(
      `---\ntitle: "x"\ndraft: false\n---\n\ndraft: true\n`,
    );
  });
});
