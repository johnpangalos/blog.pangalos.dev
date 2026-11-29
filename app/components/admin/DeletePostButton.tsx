import { Button } from "react-aria-components";
import { useFetcher } from "react-router";

interface Props {
  slug: string;
}

export default function DeletePostButton({ slug }: Props) {
  const fetcher = useFetcher<{ error: string | null }>();

  return (
    <fetcher.Form
      method="post"
      action="/admin?index"
      onSubmit={(e) => {
        if (
          !confirm(`Delete "${slug}"? This will commit a deletion to the repo.`)
        ) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="slug" value={slug} />
      <Button
        type="submit"
        name="intent"
        value="delete"
        isDisabled={fetcher.state !== "idle"}
        className="rounded bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
      >
        Delete
      </Button>
      {fetcher.data?.error && (
        <p className="mt-1 text-sm text-red-600 dark:text-red-400">
          Error: {fetcher.data.error}
        </p>
      )}
    </fetcher.Form>
  );
}
