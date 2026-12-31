import { describe, it, expect } from "vitest";
import { decodeBase64, encodeBase64 } from "./base64";

describe("base64", () => {
  it("keeps non-ASCII text intact", () => {
    const text = "I’d say “Liar bot” – AI 🤖";
    expect(decodeBase64(encodeBase64(text))).toBe(text);
  });

  it("ignores the line breaks GitHub puts in its responses", () => {
    expect(decodeBase64("4oCcaGnigJ\n0=\n")).toBe("“hi”");
  });
});
