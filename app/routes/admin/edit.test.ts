import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPost, updatePost } from "../../lib/blog.server";
import { action, loader } from "./edit";

vi.mock("../../lib/blog.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/blog.server")>()),
  getPost: vi.fn(),
  updatePost: vi.fn(),
}));

function submit(fields: Record<string, string>) {
  const request = new Request("http://localhost/admin/edit/my-post", {
    method: "POST",
    body: new URLSearchParams(fields),
  });
  return action({
    request,
    params: { slug: "my-post" },
  } as unknown as Parameters<typeof action>[0]);
}

beforeEach(() => {
  vi.mocked(getPost).mockReset();
  vi.mocked(updatePost).mockReset().mockResolvedValue(undefined);
});

describe("edit post loader", () => {
  it("redirects to /admin when the post does not exist", async () => {
    vi.mocked(getPost).mockResolvedValue(null);
    const thrown = await loader({
      params: { slug: "missing" },
    } as unknown as Parameters<typeof loader>[0]).catch(
      (error: unknown) => error,
    );
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(302);
    expect((thrown as Response).headers.get("Location")).toBe("/admin");
  });

  it("returns the post when it exists", async () => {
    const post = { slug: "my-post", sha: "abc", content: "body" };
    vi.mocked(getPost).mockResolvedValue(post);
    await expect(
      loader({ params: { slug: "my-post" } } as unknown as Parameters<
        typeof loader
      >[0]),
    ).resolves.toEqual({ post });
  });
});

describe("edit post action", () => {
  it("passes slug, content, draft, and sha to updatePost", async () => {
    await expect(
      submit({ sha: "abc", content: "body", draft: "true" }),
    ).resolves.toEqual({ ok: true, error: null });
    expect(updatePost).toHaveBeenCalledWith("my-post", "body", true, "abc");
  });

  it("rejects a missing sha with 400 and does not update", async () => {
    const response = (await submit({
      sha: "",
      content: "body",
      draft: "false",
    })) as unknown as {
      data: unknown;
      init: { status: number };
    };
    expect(response.init.status).toBe(400);
    expect(response.data).toEqual({ ok: false, error: "Content is required" });
    expect(updatePost).not.toHaveBeenCalled();
  });

  it("returns 500 with the GitHub error message", async () => {
    vi.mocked(updatePost).mockRejectedValue(new Error("sha mismatch"));
    const response = (await submit({
      sha: "abc",
      content: "body",
      draft: "false",
    })) as unknown as {
      data: unknown;
      init: { status: number };
    };
    expect(response.init.status).toBe(500);
    expect(response.data).toEqual({ ok: false, error: "sha mismatch" });
  });
});
