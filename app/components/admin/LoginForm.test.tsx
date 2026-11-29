import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import LoginForm from "./LoginForm";

const { loginOptions } = vi.hoisted(() => ({ loginOptions: vi.fn() }));

vi.mock("../../lib/passkey", () => ({ passkey: { loginOptions } }));

afterEach(cleanup);

function renderForm() {
  render(
    <MemoryRouter>
      <LoginForm />
    </MemoryRouter>,
  );
}

describe("LoginForm submit button", () => {
  it("is labelled Continue with Passkey while idle", () => {
    renderForm();
    expect(
      screen.getByRole("button", { name: "Continue with Passkey" }),
    ).toBeTruthy();
  });

  it("is labelled Working... while the sign-in is pending", async () => {
    loginOptions.mockReturnValue(new Promise(() => {}));
    renderForm();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "john@pangalos.dev" },
    });
    const form = screen
      .getByRole("button", { name: "Continue with Passkey" })
      .closest("form");
    fireEvent.submit(form!);

    expect(
      await screen.findByRole("button", { name: "Working..." }),
    ).toBeTruthy();
  });
});
