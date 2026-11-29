import { beforeEach, describe, expect, it, vi } from "vitest";
import { deletePost, publishPost } from "../../lib/blog.server";
import { action } from "./index";

vi.mock("../../lib/blog.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/blog.server")>()),
  deletePost: vi.fn(),
  publishPost: vi.fn(),
  listPosts: vi.fn(),
}));

function submit(fields: Record<string, string>) {
  const request = new Request("http://localhost/admin", {
    method: "POST",
    body: new URLSearchParams(fields),
  });
  return action({ request } as unknown as Parameters<typeof action>[0]);
}

async function resultOf(promise: ReturnType<typeof submit>) {
  const response = (await promise) as unknown as {
    data: unknown;
    init?: { status: number };
  };
  return { status: response.init?.status ?? 200, data: response.data };
}

beforeEach(() => {
  vi.mocked(deletePost).mockReset().mockResolvedValue(undefined);
  vi.mocked(publishPost).mockReset().mockResolvedValue(undefined);
});

describe("admin index action", () => {
  const invalid: Record<string, string>[] = [
    { intent: "nuke", slug: "my-post" },
    { intent: "delete", slug: "" },
    { slug: "my-post" },
  ];
  it.each(invalid)("rejects %o with 400 Invalid request", async (fields) => {
    await expect(resultOf(submit(fields))).resolves.toEqual({
      status: 400,
      data: { error: "Invalid request" },
    });
    expect(deletePost).not.toHaveBeenCalled();
    expect(publishPost).not.toHaveBeenCalled();
  });

  it("deletes the post for intent=delete", async () => {
    await expect(
      submit({ intent: "delete", slug: "my-post" }),
    ).resolves.toEqual({ error: null });
    expect(deletePost).toHaveBeenCalledWith("my-post");
    expect(publishPost).not.toHaveBeenCalled();
  });

  it("publishes the post for intent=publish", async () => {
    await resultOf(submit({ intent: "publish", slug: "my-post" }));
    expect(publishPost).toHaveBeenCalledWith("my-post");
    expect(deletePost).not.toHaveBeenCalled();
  });

  it("returns 500 with the GitHub error message on delete", async () => {
    vi.mocked(deletePost).mockRejectedValue(
      new Error("Post not found: my-post"),
    );
    await expect(
      resultOf(submit({ intent: "delete", slug: "my-post" })),
    ).resolves.toEqual({
      status: 500,
      data: { error: "Post not found: my-post" },
    });
  });

  it("returns 500 with a fallback message for a non-Error publish failure", async () => {
    vi.mocked(publishPost).mockRejectedValue("network");
    await expect(
      resultOf(submit({ intent: "publish", slug: "my-post" })),
    ).resolves.toEqual({
      status: 500,
      data: { error: "Failed to publish post" },
    });
  });
});
