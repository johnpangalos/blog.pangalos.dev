// Runs the form with the real MDXEditor, which PostForm.test.tsx replaces.
import { describe, it, expect, vi, afterEach, beforeAll } from "vitest";
import {
  act,
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { actions } from "astro:actions";
import PostForm from "./PostForm";
import { splitDocument } from "../../../../lib/mdxDocument";

interface LexicalEditor {
  getEditorState(): object;
  parseEditorState(json: string): object;
  setEditorState(state: object): void;
}

vi.mock("astro:actions", () => ({
  actions: {
    blog: {
      create: vi.fn(),
      update: vi.fn(async () => ({ data: { slug: "a-post", sha: "2" } })),
    },
  },
}));

beforeAll(() => {
  // jsdom has no layout, which CodeMirror asks about.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.mocked(actions.blog.update).mockClear();
});

/** Insert a spoiler alert with the toolbar, save, and return what was sent. */
async function editAndSave(content: string): Promise<string> {
  render(<PostForm initialData={{ slug: "a-post", sha: "1", content }} />);
  fireEvent.change(await screen.findByLabelText("Insert"), {
    target: { value: "Spoiler alert" },
  });
  await screen.findByText("Unsaved changes");
  fireEvent.click(screen.getByText(/^(Update|Save draft)$/));
  await waitFor(() => expect(actions.blog.update).toHaveBeenCalled());
  return vi.mocked(actions.blog.update).mock.calls[0][0].content;
}

/** Every word, attribute and component, ignoring Markdown and HTML syntax. */
function getSubstance(content: string): string[] {
  const { body } = splitDocument(content);
  const text = body
    .replace(/&[a-z]+;|&#x20;/g, " ")
    .replace(/<SpoilerAlert \/>/g, " ")
    // <iframe></iframe> is saved as <iframe />, which is the same thing.
    .replace(/<\/?[a-z]\w*/g, " ");
  return text.match(/[\p{L}\p{N}]+/gu)!.sort();
}

const posts = import.meta.glob<string>("../../../../content/blog/*.mdx", {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("PostForm with the real editor", () => {
  it.each(Object.entries(posts))(
    "edits %s without losing any of it",
    async (_, post) => {
      const sent = await editAndSave(post);
      expect(sent).toContain("<SpoilerAlert />");
      expect(getSubstance(sent)).toEqual(getSubstance(post));
      expect(splitDocument(sent).esm).toContain(splitDocument(post).esm);
    },
  );

  it("keeps components it has no editor for", async () => {
    const odd = `<Chart data={[1, 2]}>\n  Sales\n</Chart>`;
    const sent = await editAndSave(
      `---\ntitle: "x"\ndate: "July 8, 2022"\n---\n\n${odd}\n\nEnd\n`,
    );
    expect(sent).toMatch(/<Chart data=\{\[1, 2\]\}>\s*Sales\s*<\/Chart>/);
  });

  it.each(["Text[^1]\n\n[^1]: The note", "[a][b]\n\n[b]: https://x.com"])(
    "opens %j as MDX",
    async (body) => {
      const content = `---\ntitle: "x"\ndate: "July 8, 2022"\n---\n\n${body}\n`;
      render(<PostForm initialData={{ slug: "a-post", sha: "1", content }} />);
      expect(await screen.findByLabelText("Post MDX")).toHaveValue(content);
      expect(screen.getByRole("alert")).toHaveTextContent("Nothing is missing");
    },
  );

  describe("while typing in a nested editor", () => {
    const content = `---
title: "x"
date: "July 8, 2022"
draft: false
---

| head |
| ---- |
| cell |

<Link to="https://x.com">link</Link>
`;

    /** Type like a browser would: focus the editor, then change its text. */
    async function typeInto(text: string) {
      render(<PostForm initialData={{ slug: "a-post", sha: "1", content }} />);
      const node = await screen.findByText(text);
      const element = node.closest<HTMLElement>("[contenteditable=true]")!;
      const { __lexicalEditor: editor } = element as unknown as {
        __lexicalEditor: LexicalEditor;
      };
      await act(async () => {
        element.focus();
        getSelection()!.collapse(node.firstChild, 1);
        fireEvent(document, new Event("selectionchange"));
        const state = JSON.stringify(editor.getEditorState());
        editor.setEditorState(
          editor.parseEditorState(state.replace(`"${text}"`, '"TYPED"')),
        );
      });
    }

    it.each(["cell", "link"])("saves the %s with Cmd+S", async (text) => {
      await typeInto(text);
      await waitFor(() =>
        expect(screen.getByLabelText("Insert")).toBeDisabled(),
      );
      fireEvent.keyDown(window, { key: "s", metaKey: true });
      await waitFor(() => expect(actions.blog.update).toHaveBeenCalled());
      const sent = vi.mocked(actions.blog.update).mock.calls[0][0].content;
      expect(sent).toContain("TYPED");
    });

    it.each(["cell", "link"])(
      "keeps the %s when the page is closed",
      async (text) => {
        await typeInto(text);
        await waitFor(() =>
          expect(screen.getByLabelText("Insert")).toBeDisabled(),
        );
        fireEvent(window, new Event("pagehide"));
        expect(localStorage.getItem("admin-article-edit-a-post")).toContain(
          "TYPED",
        );
      },
    );
  });
});
