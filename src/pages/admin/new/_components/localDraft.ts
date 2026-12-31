export interface LocalDraft {
  content: string;
  savedAt: string;
  /** SHA of the version being edited; missing for new posts. */
  baseSha?: string;
}

function getStorageKey(slug?: string): string {
  if (slug) return `admin-article-edit-${slug}`;
  return "admin-article-new";
}

export function readLocalDraft(slug?: string): LocalDraft | null {
  try {
    const stored = localStorage.getItem(getStorageKey(slug));
    if (!stored) return null;
    const draft = JSON.parse(stored) as LocalDraft;
    if (typeof draft.content !== "string") return null;
    return draft;
  } catch {
    return null;
  }
}

/** Returns false when the browser refused to store the draft. */
export function writeLocalDraft(
  slug: string | undefined,
  draft: LocalDraft,
): boolean {
  try {
    localStorage.setItem(getStorageKey(slug), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalDraft(slug?: string): void {
  try {
    localStorage.removeItem(getStorageKey(slug));
  } catch {
    // Storage is unavailable, so there is nothing to clear.
  }
}
