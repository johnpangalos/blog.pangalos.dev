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
    '---\nauthor: "John Pangalos"\ntitle: "Test Post Title"\n---\n\n## Hello\n\nSome content here.',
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
