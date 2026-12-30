import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { actions } from "astro:actions";
import type { EditorBarState } from "./EditorBar";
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

// Mock MDXEditor since it requires browser APIs not available in jsdom
vi.mock("./EditorBar", async () => {
  const { createContext, useContext } = await import("react");
  const EditorBarContext = createContext<EditorBarState | null>(null);
  function Bar() {
    const bar = useContext(EditorBarContext)!;
    return (
      <>
        <span role="status">{bar.status}</span>
        <span data-testid="published">{String(bar.isPublished)}</span>
        <button onClick={() => bar.onSave(true)}>Save draft</button>
        <button onClick={() => bar.onSave(false)}>Publish</button>
      </>
    );
  }
  return { EditorBarContext, MdxEditorBar: Bar, RichEditorBar: Bar };
});

vi.mock("./MdxEditorField", async () => {
  const { RichEditorBar } = await import("./EditorBar");
  return {
    default: ({
      defaultValue,
      onChange,
      onError,
    }: {
      defaultValue: string;
      onChange: (value: string) => void;
      onError: (message: string) => void;
    }) => (
      <>
        <RichEditorBar />
        <textarea
          data-testid="mdx-editor"
          defaultValue={defaultValue}
          onChange={(e) => onChange(e.target.value)}
        />
        <button onClick={() => onError("unsupported")}>Break</button>
      </>
    ),
  };
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubGlobal("confirm", () => true);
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
  it("gives the rich editor the body without frontmatter", () => {
    render(<PostForm initialData={sampleData} />);
    expect(screen.getByTestId("mdx-editor")).toHaveValue(
      "## Hello\n\nSome content here.",
    );
    expect(screen.getByLabelText("Title")).toHaveValue("Test Post Title");
  });

  it("knows whether the post is published", () => {
    render(<PostForm initialData={sampleData} />);
    expect(screen.getByTestId("published")).toHaveTextContent("true");
    cleanup();
    render(<PostForm />);
    expect(screen.getByTestId("published")).toHaveTextContent("false");
  });

  it("saves edits and sends the new SHA with the next save", async () => {
    vi.mocked(actions.blog.update).mockResolvedValue({
      data: { slug: "test-post", sha: "def456" },
      error: undefined,
    });
    render(<PostForm initialData={sampleData} />);

    fireEvent.change(screen.getByTestId("mdx-editor"), {
      target: { value: "Edited" },
    });
    fireEvent.click(screen.getByText("Publish"));
    await screen.findByText("Saved. Live after the rebuild");
    fireEvent.click(screen.getByText("Publish"));
    await waitFor(() => expect(actions.blog.update).toHaveBeenCalledTimes(2));

    const [first, second] = vi.mocked(actions.blog.update).mock.calls;
    expect(first[0]).toMatchObject({ slug: "test-post", sha: "abc123" });
    expect(first[0].content).toContain('title: "Test Post Title"');
    expect(first[0].content).toContain("Edited");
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
    const editor = screen.getByTestId("mdx-editor");

    fireEvent.change(editor, { target: { value: "First" } });
    fireEvent.click(screen.getByText("Publish"));
    fireEvent.click(screen.getByText("Publish"));
    fireEvent.change(editor, { target: { value: "Second" } });
    finish();

    await screen.findByText("Unsaved (kept in this browser)");
    expect(actions.blog.update).toHaveBeenCalledTimes(1);
    const stored = JSON.parse(localStorage.getItem(KEY)!);
    expect(stored.content).toContain("Second");
    expect(stored.baseSha).toBe("def456");
  });

  it("keeps the changes when saving fails", async () => {
    vi.mocked(actions.blog.update).mockRejectedValue(new Error("offline"));
    render(<PostForm initialData={sampleData} />);
    fireEvent.change(screen.getByTestId("mdx-editor"), {
      target: { value: "Edited" },
    });
    fireEvent.click(screen.getByText("Publish"));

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

  it("shows the full MDX when the rich editor fails", () => {
    render(<PostForm initialData={sampleData} />);
    fireEvent.click(screen.getByText("Break"));
    expect(screen.getByLabelText("Post MDX")).toHaveValue(sampleData.content);
  });

  it("restores a local draft of the current version", () => {
    storeDraft("abc123");
    render(<PostForm initialData={sampleData} />);
    expect(screen.getByTestId("mdx-editor")).toHaveValue(
      "## Hello\n\nLocal content here.",
    );
  });

  it.each(["older", undefined])(
    "asks before using a local draft based on version %s",
    (baseSha) => {
      storeDraft(baseSha);
      render(<PostForm initialData={sampleData} />);
      expect(screen.queryByTestId("mdx-editor")).toBeNull();

      fireEvent.click(screen.getByText("Discard them, open current version"));
      expect(screen.getByTestId("mdx-editor")).toHaveValue(
        "## Hello\n\nSome content here.",
      );
      expect(localStorage.getItem(KEY)).toBeNull();
    },
  );
});
