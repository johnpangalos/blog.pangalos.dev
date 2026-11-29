import { describe, expect, it } from "vitest";
import { loader, meta } from "./root";

function metaFor(error?: unknown) {
  return meta({ error } as unknown as Parameters<typeof meta>[0]);
}

// Shaped like the route error React Router passes to ErrorBoundary.
function routeError(status: number) {
  return { status, statusText: "", internal: true, data: null };
}

describe("root meta", () => {
  it("titles an unknown URL or post as not found", () => {
    expect(metaFor(routeError(404))).toEqual([
      { title: "Page not found - some.blog.or.whatever" },
    ]);
  });

  it("titles any other error as an error", () => {
    expect(metaFor(routeError(500))).toEqual([
      { title: "Error - some.blog.or.whatever" },
    ]);
    expect(metaFor(new Error("boom"))).toEqual([
      { title: "Error - some.blog.or.whatever" },
    ]);
  });

  it("keeps the site title when nothing failed", () => {
    expect(metaFor()).toEqual([{ title: "some.blog.or.whatever" }]);
  });
});

function themeFor(cookie?: string) {
  const headers = new Headers();
  if (cookie) headers.set("Cookie", cookie);
  const args = { request: new Request("http://localhost/", { headers }) };
  return loader(args as unknown as Parameters<typeof loader>[0]);
}

describe("root theme cookie", () => {
  it("reads dark from the theme cookie", () => {
    expect(themeFor("theme=dark")).toEqual({ theme: "dark" });
    expect(themeFor("a=1; theme=dark; b=2")).toEqual({ theme: "dark" });
  });

  it("falls back to light for missing or unknown values", () => {
    expect(themeFor()).toEqual({ theme: "light" });
    expect(themeFor("theme=light")).toEqual({ theme: "light" });
    expect(themeFor("theme=purple")).toEqual({ theme: "light" });
    expect(themeFor("theme=dark-ish")).toEqual({ theme: "light" });
    expect(themeFor("xtheme=dark")).toEqual({ theme: "light" });
  });
});
