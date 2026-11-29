import { beforeEach, describe, expect, it } from "vitest";
import { installSessionKV, signedInCookie } from "../../test/fixtures";
import { action, loader } from "./logout";

const sessionKV = installSessionKV();

beforeEach(() => {
  sessionKV.store.clear();
});

describe("logout action", () => {
  it("destroys the session and redirects to /admin/login", async () => {
    const cookie = await signedInCookie();
    const request = new Request("http://localhost/admin/logout", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    const thrown = await action({
      request,
    } as unknown as Parameters<typeof action>[0]).catch(
      (error: unknown) => error,
    );

    expect(thrown).toBeInstanceOf(Response);
    const response = thrown as Response;
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/admin/login");
    expect(response.headers.get("Set-Cookie")).toContain("__session=;");
    expect(response.headers.get("Set-Cookie")).toContain(
      "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    );
    expect(sessionKV.store.size).toBe(0);
  });
});

describe("logout loader", () => {
  it("returns 405 with Allow: POST and never reads the session", async () => {
    const thrown = await loader().catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(Response);
    const response = thrown as Response;
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  });

  it("leaves a signed-in session in place", async () => {
    await signedInCookie();
    await loader().catch(() => undefined);

    expect(sessionKV.store.size).toBe(1);
  });
});
