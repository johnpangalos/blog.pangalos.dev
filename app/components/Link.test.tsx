import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import Link from "./Link";

afterEach(cleanup);

const BASE_CLASS =
  "-mx-0.5 p-0.5 text-orange-600 transition-all duration-200 hover:bg-orange-600 hover:text-white dark:text-orange-400 dark:hover:bg-orange-400 dark:hover:text-slate-700";

describe("Link", () => {
  it("renders only the base classes, with no trailing space, when className is absent", () => {
    render(<Link to="https://example.com">site</Link>);
    expect(screen.getByRole("link").getAttribute("class")).toBe(BASE_CLASS);
  });

  it("appends className after the base classes", () => {
    render(
      <Link to="https://example.com" className="font-bold">
        site
      </Link>,
    );
    expect(screen.getByRole("link").getAttribute("class")).toBe(
      `${BASE_CLASS} font-bold`,
    );
  });
});
