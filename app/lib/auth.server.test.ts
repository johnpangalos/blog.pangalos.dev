import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  commitSession,
  destroySession,
  getSession,
  isAuthenticated,
} from "./auth.server";
import { installSessionKV, signedInCookie } from "../test/fixtures";

const sessionKV = installSessionKV();

function requestWithCookie(cookie: string): Request {
  return new Request("http://localhost/", { headers: { Cookie: cookie } });
}

describe("KV session storage", () => {
  beforeEach(() => {
    sessionKV.store.clear();
  });

  it("round trips a logged-in session through KV", async () => {
    const cookie = await signedInCookie();
    expect(sessionKV.store.size).toBe(1);
    expect(await isAuthenticated(requestWithCookie(cookie))).toBe(true);
  });

  it("treats a forged oversized session id as no session", async () => {
    const forged = `__session=${"a".repeat(600)}`;
    expect(await isAuthenticated(requestWithCookie(forged))).toBe(false);
    expect(sessionKV.store.size).toBe(0);
  });

  it("issues 32 lowercase hex character session ids", async () => {
    await signedInCookie();
    const ids = [...sessionKV.store.keys()];
    expect(ids).toHaveLength(1);
    expect(ids[0]).toMatch(/^[0-9a-f]{32}$/);
  });

  it.each([
    ["an old 16 hex id", "0123456789abcdef"],
    ["a 31 hex id", "0123456789abcdef0123456789abcde"],
    ["a 33 hex id", "0123456789abcdef0123456789abcdef0"],
    ["a 32 uppercase hex id", "0123456789ABCDEF0123456789ABCDEF"],
    ["a 600 character id", "a".repeat(600)],
    ["an id with a slash and dot dot", "0123456789abcdef0123456789abcdef/.."],
  ])("treats %s as no session without a KV read", async (_, id) => {
    const getSpy = vi.spyOn(sessionKV, "get");
    expect(await isAuthenticated(requestWithCookie(`__session=${id}`))).toBe(
      false,
    );
    expect(getSpy).not.toHaveBeenCalled();
    getSpy.mockRestore();
  });

  it("treats an expired KV session as signed out", async () => {
    const cookie = await signedInCookie();
    sessionKV.store.clear();
    expect(await isAuthenticated(requestWithCookie(cookie))).toBe(false);
  });

  it("issues a new 32 hex id when the cookie holds an old 16 hex id", async () => {
    const oldCookie = `__session=${encodeURIComponent(btoa('"0123456789abcdef"'))}`;
    const session = await getSession(requestWithCookie(oldCookie));
    session.set("email", "john@pangalos.dev");
    const setCookie = await commitSession(session);

    const ids = [...sessionKV.store.keys()];
    expect(ids).toHaveLength(1);
    expect(ids[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(setCookie).toContain(
      encodeURIComponent(btoa(JSON.stringify(ids[0]))),
    );
    expect(
      await isAuthenticated(requestWithCookie(setCookie.split(";")[0])),
    ).toBe(true);
  });

  it("destroys a session read from an old id without throwing", async () => {
    const oldCookie = `__session=${encodeURIComponent(btoa('"0123456789abcdef"'))}`;
    const session = await getSession(requestWithCookie(oldCookie));
    const setCookie = await destroySession(session);
    expect(setCookie).toContain("__session=;");
    expect(sessionKV.store.size).toBe(0);
  });

  it("removes the KV entry when the session is destroyed", async () => {
    const cookie = await signedInCookie();
    const session = await getSession(requestWithCookie(cookie));
    await destroySession(session);
    expect(sessionKV.store.size).toBe(0);
  });
});
