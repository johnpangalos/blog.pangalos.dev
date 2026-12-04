import { data, Link } from "react-router";
import { z } from "zod";
import AddPasskeyButton from "../../components/admin/AddPasskeyButton";
import DeletePostButton from "../../components/admin/DeletePostButton";
import LogoutButton from "../../components/admin/LogoutButton";
import PublishPostButton from "../../components/admin/PublishPostButton";
import { deletePost, listPosts, publishPost } from "../../lib/blog.server";
import type { Route } from "./+types/index";

export function meta() {
  return [{ title: "Admin" }];
}

export async function loader() {
  try {
    return { posts: await listPosts(), listError: null };
  } catch (e) {
    let listError = "Failed to list posts";
    if (e instanceof Error) listError = e.message;
    return { posts: [], listError };
  }
}

const actionSchema = z.object({
  intent: z.enum(["delete", "publish"]),
  slug: z.string().min(1),
});

export async function action({ request }: Route.ActionArgs) {
  const parsed = actionSchema.safeParse(
    Object.fromEntries(await request.formData()),
  );
  if (!parsed.success) {
    return data({ error: "Invalid request" }, { status: 400 });
  }

  const { intent, slug } = parsed.data;
  try {
    if (intent === "delete") {
      await deletePost(slug);
    } else {
      await publishPost(slug);
    }
  } catch (e) {
    let error = `Failed to ${intent} post`;
    if (e instanceof Error) error = e.message;
    return data({ error }, { status: 500 });
  }
  return { error: null };
}

export default function AdminIndex({ loaderData }: Route.ComponentProps) {
  const { posts, listError } = loaderData;

  return (
    <div className="mt-16">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-3xl font-bold">Admin</h1>
        <div className="flex gap-2">
          <Link
            to="/admin/new"
            className="rounded bg-fuchsia-700 px-3 py-1 text-sm font-bold text-white hover:bg-fuchsia-800 dark:bg-fuchsia-600 dark:hover:bg-fuchsia-700"
          >
            New Post
          </Link>
          <AddPasskeyButton />
          <LogoutButton />
        </div>
      </div>

      {listError && (
        <p className="mt-4 text-sm text-red-600 dark:text-red-400">
          {listError}
        </p>
      )}

      {posts.length > 0 && (
        <div className="mt-8">
          <h2 className="font-display text-xl font-bold">Blog Posts</h2>
          <ul className="mt-4 space-y-3">
            {posts.map((post) => (
              <li
                key={post.slug}
                className="flex flex-col gap-3 rounded border border-stone-200 p-4 dark:border-stone-700 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-2">
                  <Link
                    to={`/blog/${post.slug}`}
                    className="font-bold text-fuchsia-700 hover:underline dark:text-fuchsia-400"
                  >
                    {post.name}
                  </Link>
                  {post.draft && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                      Draft
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <Link
                    to={`/admin/edit/${post.slug}`}
                    className="rounded bg-fuchsia-700 px-4 py-2 text-sm font-bold text-white hover:bg-fuchsia-800 dark:bg-fuchsia-600 dark:hover:bg-fuchsia-700"
                  >
                    Edit
                  </Link>
                  {post.draft && <PublishPostButton slug={post.slug} />}
                  <DeletePostButton slug={post.slug} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
