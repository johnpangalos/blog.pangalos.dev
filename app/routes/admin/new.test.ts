import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPost, postExists } from "../../lib/blog.server";
import { action } from "./new";

vi.mock("../../lib/blog.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/blog.server")>()),
  createPost: vi.fn(),
  postExists: vi.fn(),
}));

const titled = '---\ntitle: "My Post"\n---\n\nBody\n';

function submit(fields: Record<string, string>) {
  const request = new Request("http://localhost/admin/new", {
    method: "POST",
    body: new URLSearchParams(fields),
  });
  return action({ request } as unknown as Parameters<typeof action>[0]);
}

async function errorOf(promise: ReturnType<typeof submit>) {
  const response = (await promise) as unknown as {
    data: unknown;
    init: { status: number };
  };
  return { status: response.init.status, data: response.data };
}

beforeEach(() => {
  vi.mocked(createPost).mockReset().mockResolvedValue(undefined);
  vi.mocked(postExists).mockReset().mockResolvedValue(false);
});

describe("new post action", () => {
  it("rejects missing content with 400", async () => {
    await expect(
      errorOf(submit({ content: "", draft: "false" })),
    ).resolves.toEqual({
      status: 400,
      data: { ok: false, error: "Content is required" },
    });
    expect(createPost).not.toHaveBeenCalled();
  });

  it("rejects a draft flag other than true or false with 400", async () => {
    await expect(
      errorOf(submit({ content: titled, draft: "yes" })),
    ).resolves.toEqual({
      status: 400,
      data: { ok: false, error: "Content is required" },
    });
    expect(createPost).not.toHaveBeenCalled();
  });

  it("rejects content without a frontmatter title with 400", async () => {
    await expect(
      errorOf(submit({ content: "Just a body", draft: "false" })),
    ).resolves.toEqual({
      status: 400,
      data: { ok: false, error: "Content must include a title in frontmatter" },
    });
  });

  it("rejects an existing slug with 409", async () => {
    vi.mocked(postExists).mockResolvedValue(true);
    await expect(
      errorOf(submit({ content: titled, draft: "false" })),
    ).resolves.toEqual({
      status: 409,
      data: { ok: false, error: "A post with this slug already exists" },
    });
    expect(createPost).not.toHaveBeenCalled();
  });

  it("creates a published post from draft=false", async () => {
    await expect(submit({ content: titled, draft: "false" })).resolves.toEqual({
      ok: true,
      error: null,
    });
    expect(postExists).toHaveBeenCalledWith("my-post");
    expect(createPost).toHaveBeenCalledWith("my-post", titled, false);
  });

  it("creates a draft from draft=true", async () => {
    await submit({ content: titled, draft: "true" });
    expect(createPost).toHaveBeenCalledWith("my-post", titled, true);
  });

  it("returns 500 with the GitHub error message", async () => {
    vi.mocked(createPost).mockRejectedValue(new Error("GitHub is down"));
    await expect(
      errorOf(submit({ content: titled, draft: "false" })),
    ).resolves.toEqual({
      status: 500,
      data: { ok: false, error: "GitHub is down" },
    });
  });
});
