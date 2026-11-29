import { beforeEach, describe, expect, it, vi } from "vitest";
import { installSessionKV, signedInCookie } from "../test/fixtures";
import { loader, meta } from "./blog-layout";

const { posts } = vi.hoisted(() => ({
  posts: new Map([
    [
      "the-making-of",
      {
        slug: "the-making-of",
        title: "the.making.of",
        description: "A look at the making of the blog.",
        date: "May 1, 2025",
        draft: false,
      },
    ],
    [
      "obligatory-ai-post",
      {
        slug: "obligatory-ai-post",
        title: "obligatory.ai.post",
        description: "Draft description.",
        date: "April 2, 2026",
        draft: true,
      },
    ],
    [
      "quoted-post",
      {
        slug: "quoted-post",
        title: "quoted.post",
        description: 'Say "hi" <b>&amp;</b>',
        date: "June 3, 2025",
        draft: false,
      },
    ],
    [
      "blank-description",
      {
        slug: "blank-description",
        title: "blank.description",
        description: "",
        date: "June 4, 2025",
        draft: false,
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
      description: "A look at the making of the blog.",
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

function metaFor(loaderData: unknown) {
  return meta({ loaderData } as unknown as Parameters<typeof meta>[0]);
}

describe("blog layout meta", () => {
  it("sets the post title and its description", async () => {
    const loaderData = await load("/blog/the-making-of");
    expect(metaFor(loaderData)).toEqual([
      { title: "the.making.of - some.blog.or.whatever" },
      { name: "description", content: "A look at the making of the blog." },
    ]);
  });

  it("passes a description with quotes, tags and ampersands through as-is", async () => {
    const loaderData = await load("/blog/quoted-post");
    expect(metaFor(loaderData)).toContainEqual({
      name: "description",
      content: 'Say "hi" <b>&amp;</b>',
    });
  });

  it("omits the description tag when the description is empty", async () => {
    const loaderData = await load("/blog/blank-description");
    expect(metaFor(loaderData)).toEqual([
      { title: "blank.description - some.blog.or.whatever" },
    ]);
  });

  it("sets a description for a draft the admin is viewing", async () => {
    const cookie = await signedInCookie();
    const loaderData = await load("/blog/obligatory-ai-post", cookie);
    expect(metaFor(loaderData)).toContainEqual({
      name: "description",
      content: "Draft description.",
    });
  });

  it("emits no tags when there is no post, so the root error title shows", () => {
    expect(metaFor(undefined)).toEqual([]);
  });
});
