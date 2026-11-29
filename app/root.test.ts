import { describe, expect, it } from "vitest";
import { loader } from "./root";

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
