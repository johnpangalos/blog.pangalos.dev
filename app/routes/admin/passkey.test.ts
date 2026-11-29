import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createKVFake, installSessionKV } from "../../test/fixtures";
import { action, loader } from "./passkey";

const sessionKV = installSessionKV();
const authKV = createKVFake();

beforeAll(() => {
  Object.assign(env, { BLOG_PANGALOS_AUTH_KV: authKV });
});

beforeEach(() => {
  sessionKV.store.clear();
  authKV.store.clear();
});

async function post(body: string) {
  const request = new Request("http://localhost/admin/passkey", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  const response = await action({
    request,
  } as unknown as Parameters<typeof action>[0]);
  return { status: response.status, json: await response.json() };
}

describe("passkey endpoint error paths", () => {
  it("returns 400 JSON for a malformed body", async () => {
    await expect(post("{not json")).resolves.toEqual({
      status: 400,
      json: { error: { code: "BAD_REQUEST", message: "Invalid request" } },
    });
  });

  it("returns 403 for a disallowed email", async () => {
    const body = JSON.stringify({
      intent: "loginOptions",
      email: "eve@example.com",
    });
    await expect(post(body)).resolves.toEqual({
      status: 403,
      json: { error: { code: "FORBIDDEN", message: "Unauthorized email" } },
    });
  });

  it("matches the allowed email regardless of case", async () => {
    const body = JSON.stringify({
      intent: "loginOptions",
      email: "John@Pangalos.DEV",
    });
    await expect(post(body)).resolves.toEqual({
      status: 404,
      json: { error: { code: "NOT_FOUND", message: "No passkey registered" } },
    });
  });

  it("returns 405 with Allow: POST for a GET", async () => {
    const thrown = await loader().catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(Response);
    const response = thrown as Response;
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  });

  it("returns 422 when verify runs without a prior challenge", async () => {
    const body = JSON.stringify({ intent: "loginVerify", credential: {} });
    await expect(post(body)).resolves.toEqual({
      status: 422,
      json: {
        error: {
          code: "UNPROCESSABLE_CONTENT",
          message: "Challenge expired or invalid",
        },
      },
    });
  });
});
