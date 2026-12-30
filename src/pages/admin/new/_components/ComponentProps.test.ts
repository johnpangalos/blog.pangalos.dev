import { describe, it, expect } from "vitest";
import { updateAttributes, type PropField } from "./ComponentProps";

const NUMBER: PropField[] = [{ name: "number", label: "No.", numeric: true }];
const one = {
  type: "mdxJsxAttribute" as const,
  name: "number",
  value: { type: "mdxJsxAttributeValueExpression" as const, value: "1" },
};
const other = {
  type: "mdxJsxAttribute" as const,
  name: "id",
  value: "keep",
};

describe("updateAttributes", () => {
  it("writes numbers as expressions and keeps other attributes", () => {
    const next = updateAttributes([one, other], NUMBER, { number: "2" });
    expect(next).toEqual([
      { ...one, value: { ...one.value, value: "2" } },
      other,
    ]);
  });

  it("keeps the old number when the field is emptied", () => {
    expect(updateAttributes([one], NUMBER, { number: "" })).toEqual([one]);
  });

  it("removes optional attributes that are emptied", () => {
    const fields: PropField[] = [{ name: "id", label: "ID", optional: true }];
    expect(updateAttributes([one, other], fields, { id: "" })).toEqual([one]);
  });
});
