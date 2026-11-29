import { lazy } from "react";
import { data, Link } from "react-router";
import { z } from "zod";
import ClientOnly from "../../components/ClientOnly";
import {
  createPost,
  extractTitle,
  postExists,
  slugify,
} from "../../lib/blog.server";
import type { Route } from "./+types/new";

const PostForm = lazy(() => import("../../components/admin/PostForm"));

export function meta() {
  return [{ title: "New Post" }];
}

const inputSchema = z.object({
  content: z.string().min(1),
  draft: z.enum(["true", "false"]).transform((v) => v === "true"),
});

export async function action({ request }: Route.ActionArgs) {
  const parsed = inputSchema.safeParse(
    Object.fromEntries(await request.formData()),
  );
  if (!parsed.success) {
    return data({ ok: false, error: "Content is required" }, { status: 400 });
  }
  const { content, draft } = parsed.data;

  const title = extractTitle(content);
  if (!title) {
    return data(
      { ok: false, error: "Content must include a title in frontmatter" },
      { status: 400 },
    );
  }

  const slug = slugify(title);
  try {
    if (await postExists(slug)) {
      return data(
        { ok: false, error: "A post with this slug already exists" },
        { status: 409 },
      );
    }
    await createPost(slug, content, draft);
  } catch (e) {
    let error = "Failed to create post";
    if (e instanceof Error) error = e.message;
    return data({ ok: false, error }, { status: 500 });
  }

  return { ok: true, error: null };
}

export default function NewPost() {
  return (
    <div className="mt-16 pb-20">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-3xl font-bold">New Post</h1>
        <Link
          to="/admin"
          className="rounded bg-stone-200 px-3 py-1 text-sm hover:bg-stone-300 dark:bg-stone-700 dark:hover:bg-stone-600"
        >
          Back
        </Link>
      </div>

      <ClientOnly>
        <PostForm />
      </ClientOnly>
    </div>
  );
}
