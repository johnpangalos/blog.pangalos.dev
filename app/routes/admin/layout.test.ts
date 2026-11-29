import { beforeEach, describe, expect, it } from "vitest";
import { installSessionKV } from "../../test/fixtures";
import { loader, middleware } from "./layout";

const sessionKV = installSessionKV();

beforeEach(() => {
  sessionKV.store.clear();
});

describe("admin layout middleware", () => {
  it("redirects an unauthenticated request to /admin/login", async () => {
    const runMiddleware = middleware[0] as unknown as (
      args: { request: Request },
      next: () => Promise<Response>,
    ) => Promise<void | Response>;
    const request = new Request("http://localhost/admin/new");
    const thrown = await runMiddleware({ request }, () =>
      Promise.resolve(new Response()),
    ).catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(302);
    expect((thrown as Response).headers.get("Location")).toBe("/admin/login");
  });

  it("has a loader so client navigations reach the middleware", () => {
    expect(loader()).toBeNull();
  });
});
