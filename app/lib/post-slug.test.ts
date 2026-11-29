import { describe, expect, it } from "vitest";
import { slugFromBlogPath } from "./post-slug";

describe("slugFromBlogPath", () => {
  it("returns the slug for a plain post path", () => {
    expect(slugFromBlogPath("/blog/the-making-of")).toBe("the-making-of");
  });

  it("accepts one trailing slash", () => {
    expect(slugFromBlogPath("/blog/the-making-of/")).toBe("the-making-of");
  });

  it("decodes an encoded slug", () => {
    expect(slugFromBlogPath("/blog/the%2Dmaking%2Dof")).toBe("the-making-of");
  });

  it("keeps case so lookup stays exact", () => {
    expect(slugFromBlogPath("/blog/The-Making-Of")).toBe("The-Making-Of");
  });

  it("returns undefined for /blog and /blog/", () => {
    expect(slugFromBlogPath("/blog")).toBeUndefined();
    expect(slugFromBlogPath("/blog/")).toBeUndefined();
  });

  it("returns undefined for a double trailing slash or nested path", () => {
    expect(slugFromBlogPath("/blog/the-making-of//")).toBeUndefined();
    expect(slugFromBlogPath("/blog/a/b")).toBeUndefined();
  });

  it("returns undefined for a malformed percent-encoding", () => {
    expect(slugFromBlogPath("/blog/%E0%A4%A")).toBeUndefined();
  });
});
