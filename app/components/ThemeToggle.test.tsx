import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import ThemeToggle from "./ThemeToggle";

afterEach(() => {
  cleanup();
  document.documentElement.className = "";
});

describe("ThemeToggle", () => {
  it("switches between light and dark on each click", () => {
    render(<ThemeToggle initialTheme="light" />);
    const button = screen.getByRole("button");
    expect(button.textContent).toBe("light");

    fireEvent.click(button);
    expect(button.textContent).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.cookie).toContain("theme=dark");

    fireEvent.click(button);
    expect(button.textContent).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.cookie).toContain("theme=light");
  });
});
