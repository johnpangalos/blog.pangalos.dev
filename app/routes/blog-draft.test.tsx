import { beforeEach, describe, expect, it, vi } from "vitest";
import { installSessionKV, signedInCookie } from "../test/fixtures";
import { loader } from "./blog-draft";

const { posts } = vi.hoisted(() => ({
  posts: new Map([
    [
      "obligatory-ai-post",
      { slug: "obligatory-ai-post", title: "t", date: "d", draft: true },
    ],
    [
      "the-making-of",
      { slug: "the-making-of", title: "t", date: "d", draft: false },
    ],
  ]),
}));

vi.mock("../lib/posts.server", async () => {
  const { createElement: create } = await import("react");
  return {
    getPostMeta: (slug: string) => posts.get(slug),
    getPostComponent: (slug: string) => {
      if (slug !== "obligatory-ai-post") return undefined;
      return () => create("p", null, "Hello my name is John");
    },
  };
});

const sessionKV = installSessionKV();

async function load(path: string, cookie?: string) {
  const url = new URL(`http://localhost${path}`);
  const headers = new Headers();
  if (cookie) headers.set("Cookie", cookie);
  const args = {
    request: new Request(url, { headers }),
    params: { slug: decodeURIComponent(url.pathname.split("/")[2] ?? "") },
  };
  return loader(args as unknown as Parameters<typeof loader>[0]);
}

describe("blog draft loader", () => {
  beforeEach(() => {
    sessionKV.store.clear();
  });

  it("returns 404 for a draft while logged out", async () => {
    await expect(load("/blog/obligatory-ai-post")).rejects.toMatchObject({
      init: { status: 404 },
    });
  });

  it("renders the draft on the server for a logged-in admin", async () => {
    const cookie = await signedInCookie();
    await expect(load("/blog/obligatory-ai-post", cookie)).resolves.toEqual({
      html: "<p>Hello my name is John</p>",
    });
  });

  it("returns 404 for a published post or an unknown slug", async () => {
    const cookie = await signedInCookie();
    await expect(load("/blog/the-making-of", cookie)).rejects.toMatchObject({
      init: { status: 404 },
    });
    await expect(load("/blog/nope", cookie)).rejects.toMatchObject({
      init: { status: 404 },
    });
  });
});
