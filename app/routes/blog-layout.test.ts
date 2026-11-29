import { beforeEach, describe, expect, it, vi } from "vitest";
import { installSessionKV, signedInCookie } from "../test/fixtures";
import { loader } from "./blog-layout";

const { posts } = vi.hoisted(() => ({
  posts: new Map([
    [
      "the-making-of",
      {
        slug: "the-making-of",
        title: "the.making.of",
        date: "May 1, 2025",
        draft: false,
      },
    ],
    [
      "obligatory-ai-post",
      {
        slug: "obligatory-ai-post",
        title: "obligatory.ai.post",
        date: "April 2, 2026",
        draft: true,
      },
    ],
  ]),
}));

vi.mock("../lib/posts.server", () => ({
  getPostMeta: (slug: string) => posts.get(slug),
}));

const sessionKV = installSessionKV();

async function load(path: string, cookie?: string) {
  const url = new URL(`http://localhost${path}`);
  const headers = new Headers();
  if (cookie) headers.set("Cookie", cookie);
  const args = { request: new Request(url, { headers }), url };
  return loader(args as unknown as Parameters<typeof loader>[0]);
}

describe("blog layout loader", () => {
  beforeEach(() => {
    sessionKV.store.clear();
  });

  it("returns a published post by exact slug", async () => {
    await expect(load("/blog/the-making-of")).resolves.toEqual({
      slug: "the-making-of",
      title: "the.making.of",
      date: "May 1, 2025",
      draft: false,
    });
  });

  it("accepts one trailing slash and a percent-encoded slug", async () => {
    await expect(load("/blog/the-making-of/")).resolves.toMatchObject({
      slug: "the-making-of",
    });
    await expect(load("/blog/the%2Dmaking%2Dof")).resolves.toMatchObject({
      slug: "the-making-of",
    });
  });

  it.each([
    "/blog",
    "/blog/",
    "/blog/nope",
    "/blog/The-Making-Of",
    "/blog/constructor",
    "/blog/..%2Fadmin",
    "/blog/%E0%A4%A",
  ])("returns 404 for %s", async (path) => {
    await expect(load(path)).rejects.toMatchObject({ init: { status: 404 } });
  });

  it("returns 404 for a draft while logged out", async () => {
    await expect(load("/blog/obligatory-ai-post")).rejects.toMatchObject({
      init: { status: 404 },
    });
  });

  it("returns a draft to a logged-in admin, with a trailing slash", async () => {
    const cookie = await signedInCookie();
    await expect(
      load("/blog/obligatory-ai-post/", cookie),
    ).resolves.toMatchObject({ slug: "obligatory-ai-post", draft: true });
  });
});
