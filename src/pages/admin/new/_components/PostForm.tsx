import { useCallback, useEffect, useRef, useState } from "react";
import { actions } from "astro:actions";
import { Button } from "react-aria-components";
import {
  getFrontmatterError,
  isDraftContent,
  readDetails,
  replaceYaml,
  setDraftFlag,
  splitFrontmatter,
} from "../../../../lib/frontmatter";
import { parsePost } from "../../../../lib/editor/mdx";
import { EditorStore } from "../../../../lib/editor/store";
import { MdxEditorBar, type EditorMode } from "./EditorBar";
import {
  clearLocalDraft,
  readLocalDraft,
  writeLocalDraft,
  type LocalDraft,
} from "./localDraft";
import PostDetailsForm from "./PostDetailsForm";
import RichEditor, { CrashGuard } from "./RichEditor";

export interface PostFormData {
  slug: string;
  sha: string;
  content: string;
}

const DEFAULT_CONTENT = `---
author: "John Pangalos"
title: ""
date: ""
description: ""
tags: []
categories: []
draft: true
---

`;

const AUTOSAVE_DELAY = 1000;

interface Status {
  message: string;
  isError?: boolean;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Why this content can't be saved, or null when it can. */
function getContentProblem(content: string, draft: boolean): string | null {
  const { yaml } = splitFrontmatter(content);
  if (yaml === null) return "The post needs frontmatter with a title";
  const yamlError = getFrontmatterError(yaml);
  if (yamlError) return `Frontmatter is invalid: ${yamlError}`;
  const { title, date } = readDetails(yaml);
  if (!title.trim()) return "Add a title first";
  // The home page sorts by date.
  if (!draft && Number.isNaN(new Date(date).getTime())) {
    return "Add a valid date first";
  }
  try {
    parsePost(content);
  } catch (error) {
    return `MDX is invalid: ${errorText(error)}`;
  }
  return null;
}

/** Stay at about the same place in the post while the view is swapped. */
function keepScrollProportion() {
  const page = document.documentElement;
  const proportion = window.scrollY / page.scrollHeight;
  requestAnimationFrame(() => {
    window.scrollTo(0, proportion * page.scrollHeight);
  });
}

function getSavedMessage(draft: boolean): string {
  if (draft) return "Draft saved";
  return "Saved. Live after the rebuild";
}

export default function PostForm({
  initialData,
}: {
  initialData?: PostFormData;
}) {
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState<LocalDraft | null>(null);
  const [conflict, setConflict] = useState<LocalDraft | null>(null);

  // localStorage can only be read in the browser, so decide after mounting.
  useEffect(() => {
    const draft = readLocalDraft(initialData?.slug);
    if (draft && draft.content.trim() !== initialData?.content.trim()) {
      if (draft.baseSha === initialData?.sha) setRestored(draft);
      else setConflict(draft);
    }
    setReady(true);
  }, [initialData]);

  if (!ready) return null;

  if (conflict) {
    return (
      <DraftConflict
        draft={conflict}
        onUseDraft={() => {
          setRestored(conflict);
          setConflict(null);
        }}
        onDiscard={() => {
          clearLocalDraft(initialData?.slug);
          setConflict(null);
        }}
      />
    );
  }

  return (
    <PostEditor
      // Discarding a restored draft starts over from the saved version.
      key={restored?.savedAt ?? "saved"}
      initialData={initialData}
      restored={restored}
      onDiscard={() => {
        clearLocalDraft(initialData?.slug);
        setRestored(null);
      }}
    />
  );
}

function DraftConflict({
  draft,
  onUseDraft,
  onDiscard,
}: {
  draft: LocalDraft;
  onUseDraft: () => void;
  onDiscard: () => void;
}) {
  return (
    <div
      role="alert"
      className="mt-8 space-y-3 rounded border border-amber-300 bg-amber-50 p-4 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
    >
      <p>
        This browser has unsaved changes from{" "}
        {new Date(draft.savedAt).toLocaleString()}, but they may be based on an
        older version of the post. Saving them would replace the current
        version.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button
          onPress={onDiscard}
          className="rounded bg-fuchsia-700 px-3 py-1 font-bold text-white"
        >
          Discard them, open current version
        </Button>
        <Button onPress={onUseDraft} className="underline">
          Open unsaved changes
        </Button>
      </div>
    </div>
  );
}

/** Why this content can't be shown as rich text, or null when it can. */
function getRichProblem(content: string): string | null {
  const { yaml } = splitFrontmatter(content);
  let problem = yaml && getFrontmatterError(yaml);
  if (!problem) {
    try {
      parsePost(content);
      return null;
    } catch (error) {
      problem = errorText(error);
    }
  }
  return `This can only be shown as rich text once this is fixed: ${problem}`;
}

function PostEditor({
  initialData,
  restored,
  onDiscard,
}: {
  initialData?: PostFormData;
  restored: LocalDraft | null;
  onDiscard: () => void;
}) {
  const [content, setContent] = useState(
    restored?.content ?? initialData?.content ?? DEFAULT_CONTENT,
  );
  /** Why the post isn't shown as rich text. */
  const [notice, setNotice] = useState(() => getRichProblem(content));
  // Null while the post is edited as MDX.
  const [store, setStore] = useState(() => {
    if (notice) return null;
    return new EditorStore(content);
  });
  const [saved, setSaved] = useState(initialData);
  const [status, setStatus] = useState<Status>({ message: "" });
  const [isSaving, setIsSaving] = useState(false);
  const [showRestored, setShowRestored] = useState(restored !== null);

  // Always current, for callbacks that outlive the render they came from.
  const contentRef = useRef(content);
  const savedRef = useRef(saved);
  // Kept while editing MDX, for its undo history.
  const storeRef = useRef(store);
  const savingRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushLocalDraft = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    const stored = writeLocalDraft(savedRef.current?.slug, {
      content: contentRef.current,
      savedAt: new Date().toISOString(),
      baseSha: savedRef.current?.sha,
    });
    if (savingRef.current) return;
    let message = "Unsaved changes";
    if (stored) message = "Unsaved (kept in this browser)";
    setStatus((prev) => {
      if (prev.isError) return prev;
      return { message };
    });
  }, []);

  useEffect(() => {
    // Phones often kill background tabs, so don't wait for the timer.
    window.addEventListener("pagehide", flushLocalDraft);
    document.addEventListener("visibilitychange", flushLocalDraft);
    return () => {
      window.removeEventListener("pagehide", flushLocalDraft);
      document.removeEventListener("visibilitychange", flushLocalDraft);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [flushLocalDraft]);

  const handleEdit = useCallback(
    (next: string) => {
      if (next === contentRef.current) return;
      contentRef.current = next;
      setContent(next);
      if (!savingRef.current) setStatus({ message: "Unsaved changes" });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flushLocalDraft, AUTOSAVE_DELAY);
    },
    [flushLocalDraft],
  );

  useEffect(
    () => store?.subscribe(() => handleEdit(store.getState().source)),
    [store, handleEdit],
  );

  function changeMode(mode: EditorMode) {
    keepScrollProportion();
    if (mode === "mdx") {
      setNotice(null);
      setStore(null);
      return;
    }
    const problem = getRichProblem(contentRef.current);
    setNotice(problem);
    if (problem) return;
    if (storeRef.current) storeRef.current.replaceAll(contentRef.current);
    else storeRef.current = new EditorStore(contentRef.current);
    setStore(storeRef.current);
  }

  function handleCrash(error: unknown) {
    storeRef.current = null;
    setStore(null);
    setNotice(
      `The rich text editor stopped working, so here is the post as MDX. Nothing is lost. (${errorText(error)})`,
    );
  }

  const isPublished = saved !== undefined && !isDraftContent(saved.content);

  async function save(draft: boolean) {
    if (savingRef.current) return;

    const problem = getContentProblem(contentRef.current, draft);
    if (problem) {
      setStatus({ message: problem, isError: true });
      return;
    }
    if (!draft && !isPublished) {
      if (!confirm("Publish this post? It goes live after the site rebuilds."))
        return;
    }

    savingRef.current = true;
    setIsSaving(true);
    setStatus({ message: "Saving…" });

    const previousSlug = savedRef.current?.slug;
    const sent = contentRef.current;
    const toSave = setDraftFlag(sent, draft);
    let error: string | null = null;
    try {
      let result;
      if (savedRef.current) {
        const { slug, sha } = savedRef.current;
        result = await actions.blog.update({
          slug,
          sha,
          content: toSave,
          draft,
        });
      } else {
        result = await actions.blog.create({ content: toSave, draft });
      }
      if (result.error) error = result.error.message;
      if (result.data) {
        savedRef.current = { ...result.data, content: toSave };
        setSaved(savedRef.current);
      }
    } catch (e) {
      error = errorText(e);
    }
    savingRef.current = false;
    setIsSaving(false);

    if (error) {
      setStatus({ message: `Not saved: ${error}`, isError: true });
      return;
    }

    if (!previousSlug && savedRef.current) {
      history.replaceState(null, "", `/admin/edit/${savedRef.current.slug}`);
    }
    clearLocalDraft(previousSlug);
    setShowRestored(false);

    const editedMeanwhile = contentRef.current !== sent;
    const current = setDraftFlag(contentRef.current, draft);
    // It has other text while MDX is being edited, and catches up afterwards.
    const isInSync = storeRef.current?.getState().source === contentRef.current;
    contentRef.current = current;
    setContent(current);
    if (isInSync) storeRef.current?.replaceFrontmatter(current);

    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (editedMeanwhile) {
      timer.current = setTimeout(flushLocalDraft, 0);
      return;
    }
    setStatus({ message: getSavedMessage(draft) });
  }

  // Keep one listener that always sees the latest save().
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== "s" || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      const current = savedRef.current;
      saveRef.current(!current || isDraftContent(current.content));
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const { yaml } = splitFrontmatter(content);
  const bar = {
    onModeChange: changeMode,
    status: status.message,
    isError: status.isError ?? false,
    isSaving,
    isPublished,
    onSave: save,
  };

  return (
    <div className="mt-8 space-y-4 dark:[color-scheme:dark]">
      {restored && showRestored && (
        <div className="flex items-center gap-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
          <span>
            Restored unsaved changes from{" "}
            {new Date(restored.savedAt).toLocaleString()}
          </span>
          <Button onPress={onDiscard} className="underline">
            Discard
          </Button>
        </div>
      )}

      {notice && (
        <p
          role="alert"
          className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
        >
          {notice}
        </p>
      )}

      {store && yaml !== null && (
        <PostDetailsForm
          yaml={yaml}
          defaultOpen={!initialData}
          onChange={(next) =>
            store.replaceFrontmatter(replaceYaml(contentRef.current, next))
          }
        />
      )}

      {/* No overflow here: it would stop the toolbar from sticking. */}
      <div className="rounded border border-stone-300 dark:border-stone-600">
        {store && (
          <CrashGuard onCrash={handleCrash}>
            <RichEditor store={store} mode="rich" {...bar} />
          </CrashGuard>
        )}
        {!store && (
          <>
            <MdxEditorBar mode="mdx" {...bar} />
            <textarea
              aria-label="Post MDX"
              value={content}
              onChange={(e) => handleEdit(e.target.value)}
              spellCheck={false}
              className="block min-h-[70vh] w-full resize-y rounded-b bg-transparent p-4 font-mono text-base outline-none [field-sizing:content] sm:text-sm"
            />
          </>
        )}
      </div>
    </div>
  );
}
