import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import PostForm, { type PostFormData } from "./PostForm";

// Mock MDXEditor since it requires browser APIs not available in jsdom
vi.mock("./MdxEditorField", () => ({
  default: ({
    name,
    defaultValue,
  }: {
    name: string;
    defaultValue?: string;
  }) => (
    <textarea
      data-testid="mdx-editor"
      name={name}
      defaultValue={defaultValue}
    />
  ),
}));

afterEach(cleanup);

function renderForm(initialData?: PostFormData) {
  const Stub = createRoutesStub([
    { path: "/", Component: () => <PostForm initialData={initialData} /> },
  ]);
  return render(<Stub />);
}

const sampleData: PostFormData = {
  slug: "test-post",
  sha: "abc123",
  content:
    '---\nauthor: "John Pangalos"\ntitle: "Test Post Title"\n---\n\n## Hello\n\nSome content here.',
};

describe("PostForm", () => {
  describe("edit mode (with initialData)", () => {
    it("passes full content to MDX editor", async () => {
      renderForm(sampleData);

      const editor = await screen.findByTestId("mdx-editor");
      expect(editor).toHaveValue(sampleData.content);
    });

    it("shows Update button instead of Publish", async () => {
      renderForm(sampleData);

      const buttons = await screen.findAllByRole("button");
      const buttonTexts = buttons.map((b) => b.textContent);
      expect(buttonTexts).toContain("Update");
      expect(buttonTexts).not.toContain("Publish");
    });

    it("does not show Save as Draft button", async () => {
      renderForm(sampleData);

      const buttons = await screen.findAllByRole("button");
      const buttonTexts = buttons.map((b) => b.textContent);
      expect(buttonTexts).not.toContain("Save as Draft");
    });
  });

  describe("create mode (no initialData)", () => {
    it("renders editor with default frontmatter template", async () => {
      renderForm();

      const editor = (await screen.findByTestId(
        "mdx-editor",
      )) as HTMLTextAreaElement;
      expect(editor.value).toContain("---");
      expect(editor.value).toContain('author: "John Pangalos"');
    });

    it("shows Publish button", async () => {
      renderForm();

      const buttons = await screen.findAllByRole("button");
      const buttonTexts = buttons.map((b) => b.textContent);
      expect(buttonTexts).toContain("Publish");
      expect(buttonTexts).not.toContain("Update");
    });

    it("shows Save as Draft button", async () => {
      renderForm();

      const buttons = await screen.findAllByRole("button");
      const buttonTexts = buttons.map((b) => b.textContent);
      expect(buttonTexts).toContain("Save as Draft");
    });
  });
});
