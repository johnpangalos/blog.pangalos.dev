import { describe, expect, it } from "vitest";
import remarkValidateFrontmatter from "./remark-validate-frontmatter";

const file = {
  fail(reason: string): never {
    throw new Error(reason);
  },
};

function run(yamlValue?: string) {
  const children: { type: string; value: string }[] = [];
  if (yamlValue !== undefined)
    children.push({ type: "yaml", value: yamlValue });
  remarkValidateFrontmatter()({ children }, file);
}

const valid = [
  'author: "John Pangalos"',
  'title: "A post"',
  'date: "May 1, 2025"',
  'description: "d"',
  "tags: []",
  "categories: []",
].join("\n");

describe("remarkValidateFrontmatter", () => {
  it("accepts frontmatter that matches the schema", () => {
    expect(() => run(valid)).not.toThrow();
  });

  it("fails the build when the frontmatter block is missing", () => {
    expect(() => run()).toThrow("Missing frontmatter block");
  });

  it("fails the build when a required field is missing", () => {
    expect(() => run(valid.replace('title: "A post"\n', ""))).toThrow(
      /^Invalid frontmatter: .*title/s,
    );
  });

  it("fails the build when draft is not a boolean", () => {
    expect(() => run(`${valid}\ndraft: "true"`)).toThrow(
      /^Invalid frontmatter: /,
    );
  });

  it("fails the build on YAML that does not parse", () => {
    expect(() => run("title: [unclosed")).toThrow();
  });
});
