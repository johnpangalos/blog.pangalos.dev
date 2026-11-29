import { beforeEach, describe, expect, it } from "vitest";
import { destroySession, getSession, isAuthenticated } from "./auth.server";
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

  it("treats a session id that is not 16 hex characters as no session", async () => {
    const garbled = "__session=not-a-session-id";
    expect(await isAuthenticated(requestWithCookie(garbled))).toBe(false);
  });

  it("treats an expired KV session as signed out", async () => {
    const cookie = await signedInCookie();
    sessionKV.store.clear();
    expect(await isAuthenticated(requestWithCookie(cookie))).toBe(false);
  });

  it("removes the KV entry when the session is destroyed", async () => {
    const cookie = await signedInCookie();
    const session = await getSession(requestWithCookie(cookie));
    await destroySession(session);
    expect(sessionKV.store.size).toBe(0);
  });
});
