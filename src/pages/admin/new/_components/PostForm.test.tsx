import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { actions } from "astro:actions";
import PostForm, { type PostFormData } from "./PostForm";

// Mock astro:actions
vi.mock("astro:actions", () => ({
  actions: {
    blog: {
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

/** Change text the way a browser does: in the page first, then the event. */
function type(block: HTMLElement, before: string, after: string) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.data.includes(before)) continue;
    node.data = node.data.replace(before, after);
    fireEvent.input(block);
    return;
  }
  throw new Error(`No "${before}" in "${block.textContent}"`);
}

function getParagraph(): HTMLElement {
  return document.querySelector<HTMLElement>(".mdx-text[data-kind=paragraph]")!;
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal("confirm", () => true);
  // Nothing has a place on the page in jsdom.
  vi.stubGlobal("scrollBy", vi.fn());
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});
afterEach(cleanup);

const sampleData: PostFormData = {
  slug: "test-post",
  sha: "abc123",
  content:
    '---\nauthor: "John Pangalos"\ntitle: "Test Post Title"\ndate: "July 8, 2022"\n---\n\n## Hello\n\nSome content here.',
};

const KEY = "admin-article-edit-test-post";

function storeDraft(baseSha?: string) {
  localStorage.setItem(
    KEY,
    JSON.stringify({
      content: sampleData.content.replace("Some content", "Local content"),
      savedAt: "2026-12-01T10:00:00Z",
      baseSha,
    }),
  );
}

describe("PostForm", () => {
  it("shows the post without its frontmatter", () => {
    render(<PostForm initialData={sampleData} />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Hello",
    );
    expect(getParagraph()).toHaveTextContent("Some content here.");
    expect(screen.getByLabelText("Title")).toHaveValue("Test Post Title");
  });

  it("offers what fits the state of the post", () => {
    render(<PostForm initialData={sampleData} />);
    expect(screen.getByText("Update")).toBeVisible();
    expect(screen.queryByText("Publish")).toBeNull();
    cleanup();
    render(<PostForm />);
    expect(screen.getByText("Save draft")).toBeVisible();
    expect(screen.getByText("Publish")).toBeVisible();
  });

  it("changes only what was edited, and sends the new SHA next time", async () => {
    vi.mocked(actions.blog.update).mockResolvedValue({
      data: { slug: "test-post", sha: "def456" },
      error: undefined,
    });
    render(<PostForm initialData={sampleData} />);

    type(getParagraph(), "Some", "Some more");
    fireEvent.click(screen.getByText("Update"));
    await screen.findByText("Saved. Live after the rebuild");
    fireEvent.click(screen.getByText("Update"));
    await waitFor(() => expect(actions.blog.update).toHaveBeenCalledTimes(2));

    const [first, second] = vi.mocked(actions.blog.update).mock.calls;
    expect(first[0]).toMatchObject({ slug: "test-post", sha: "abc123" });
    expect(first[0].content).toBe(
      sampleData.content
        .replace("Some", "Some more")
        .replace('2022"\n---', '2022"\ndraft: false\n---'),
    );
    expect(second[0]).toMatchObject({ sha: "def456" });
  });

  it("keeps what was typed while a save was running", async () => {
    let finish = () => {};
    vi.mocked(actions.blog.update).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              data: { slug: "test-post", sha: "def456" },
              error: undefined,
            });
        }) as never,
    );
    render(<PostForm initialData={sampleData} />);

    type(getParagraph(), "Some", "First");
    fireEvent.click(screen.getByText("Update"));
    fireEvent.click(screen.getByText("Update"));
    type(getParagraph(), "First", "Second");
    finish();

    await screen.findByText("Unsaved (kept in this browser)");
    expect(actions.blog.update).toHaveBeenCalledTimes(1);
    expect(getParagraph()).toHaveTextContent("Second content here.");
    const stored = JSON.parse(localStorage.getItem(KEY)!);
    expect(stored.content).toContain("Second");
    expect(stored.baseSha).toBe("def456");
  });

  it("keeps the changes when saving fails", async () => {
    vi.mocked(actions.blog.update).mockRejectedValue(new Error("offline"));
    render(<PostForm initialData={sampleData} />);
    type(getParagraph(), "Some", "Edited");
    fireEvent.click(screen.getByText("Update"));

    await screen.findByText("Not saved: offline");
    fireEvent(window, new Event("pagehide"));
    expect(localStorage.getItem(KEY)).toContain("Edited");
    expect(screen.getByRole("status")).toHaveTextContent("Not saved: offline");
  });

  it("does not publish a post without a valid date", () => {
    const content = `---\ntitle: "New"\ndate: ""\ndraft: true\n---\n\nHi\n`;
    render(<PostForm initialData={{ ...sampleData, content }} />);
    fireEvent.click(screen.getByText("Publish"));
    expect(screen.getByRole("status")).toHaveTextContent("Add a valid date");
    expect(actions.blog.update).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Save draft"));
    expect(actions.blog.update).toHaveBeenCalledTimes(1);
  });

  it("does not create a post without a title", () => {
    render(<PostForm />);
    fireEvent.click(screen.getByText("Save draft"));
    expect(screen.getByRole("status")).toHaveTextContent("Add a title first");
    expect(actions.blog.create).not.toHaveBeenCalled();
  });

  it("does not save invalid MDX, but can turn it into text", () => {
    render(<PostForm initialData={sampleData} />);
    type(getParagraph(), "Some", "a {b");
    const raw = screen.getByRole("group", { name: "MDX source" });
    expect(raw).toHaveTextContent("a {b content here.");
    fireEvent.click(screen.getByText("Update"));
    expect(screen.getByRole("status")).toHaveTextContent("MDX is invalid");
    expect(actions.blog.update).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Use as plain text"));
    // CSS hides the backslash until the cursor is there.
    expect(getParagraph()).toHaveTextContent("a \\{b content here.");
    fireEvent.click(screen.getByText("Update"));
    expect(actions.blog.update).toHaveBeenCalledTimes(1);
  });

  it("opens a post with invalid MDX as text, and rich once fixed", () => {
    const content = sampleData.content.replace("Some", "<b>Some");
    render(<PostForm initialData={{ ...sampleData, content }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("closing tag");
    const textarea = screen.getByLabelText("Post MDX");
    expect(textarea).toHaveValue(content);

    fireEvent.click(screen.getByText("Rich text"));
    expect(screen.getByLabelText("Post MDX")).toBe(textarea);

    fireEvent.change(textarea, { target: { value: sampleData.content } });
    fireEvent.click(screen.getByText("Rich text"));
    expect(getParagraph()).toHaveTextContent("Some content here.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("falls back to MDX with every change when the editor crashes", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<PostForm initialData={sampleData} />);
    type(getParagraph(), "Some", "Edited");
    Range.prototype.getBoundingClientRect = () => {
      throw new Error("boom");
    };
    type(getParagraph(), "Edited", "Edited twice");
    expect(screen.getByRole("alert")).toHaveTextContent("boom");
    expect(screen.getByLabelText("Post MDX")).toHaveValue(
      sampleData.content.replace("Some", "Edited twice"),
    );
  });

  it("can undo what was changed as MDX", () => {
    render(<PostForm initialData={sampleData} />);
    fireEvent.click(screen.getByText("MDX"));
    const textarea = screen.getByLabelText("Post MDX");
    expect(textarea).toHaveValue(sampleData.content);
    const value = sampleData.content.replace("Some", "Other");
    fireEvent.change(textarea, { target: { value } });
    fireEvent.click(screen.getByText("Rich text"));
    expect(getParagraph()).toHaveTextContent("Other content here.");
    fireEvent.click(screen.getByLabelText("Undo"));
    expect(getParagraph()).toHaveTextContent("Some content here.");
  });

  it("keeps changed details when undoing text", () => {
    render(<PostForm initialData={sampleData} />);
    type(getParagraph(), "Some", "Other");
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "New title" },
    });
    fireEvent.click(screen.getByLabelText("Undo"));
    expect(getParagraph()).toHaveTextContent("Some content here.");
    expect(screen.getByLabelText("Title")).toHaveValue("New title");
  });

  it("edits a component in a popover", () => {
    const content = sampleData.content.replace(
      "Some",
      '<Tooltip main="Tip" hover={rant} />',
    );
    render(<PostForm initialData={{ ...sampleData, content }} />);
    fireEvent.click(screen.getByText("Tip"));
    const text = screen.getByLabelText("Text");
    fireEvent.change(text, { target: { value: "" } });
    fireEvent.click(screen.getByText("Save"));
    expect(screen.getByRole("alert")).toHaveTextContent("can't be empty");

    fireEvent.change(text, { target: { value: "New tip" } });
    fireEvent.click(screen.getByText("Save"));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByText("Update"));
    expect(vi.mocked(actions.blog.update).mock.calls[0][0].content).toContain(
      '<Tooltip main="New tip" hover={rant} /> content here.',
    );
  });

  it("restores a local draft of the current version", () => {
    storeDraft("abc123");
    render(<PostForm initialData={sampleData} />);
    expect(getParagraph()).toHaveTextContent("Local content here.");
    fireEvent.click(screen.getByText("Discard"));
    expect(getParagraph()).toHaveTextContent("Some content here.");
  });

  it.each(["older", undefined])(
    "asks before using a local draft based on version %s",
    (baseSha) => {
      storeDraft(baseSha);
      render(<PostForm initialData={sampleData} />);
      expect(screen.queryByRole("toolbar")).toBeNull();

      fireEvent.click(screen.getByText("Discard them, open current version"));
      expect(getParagraph()).toHaveTextContent("Some content here.");
      expect(localStorage.getItem(KEY)).toBeNull();
    },
  );
});
