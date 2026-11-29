import { lazy } from "react";
import { data, Link, redirect } from "react-router";
import { z } from "zod";
import ClientOnly from "../../components/ClientOnly";
import { getPost, updatePost } from "../../lib/blog.server";
import type { Route } from "./+types/edit";

const PostForm = lazy(() => import("../../components/admin/PostForm"));

export function meta() {
  return [{ title: "Edit Post" }];
}

export async function loader({ params }: Route.LoaderArgs) {
  const post = await getPost(params.slug);
  if (!post) {
    throw redirect("/admin");
  }
  return { post };
}

const inputSchema = z.object({
  sha: z.string().min(1),
  content: z.string().min(1),
  draft: z.enum(["true", "false"]).transform((v) => v === "true"),
});

export async function action({ request, params }: Route.ActionArgs) {
  const parsed = inputSchema.safeParse(
    Object.fromEntries(await request.formData()),
  );
  if (!parsed.success) {
    return data({ ok: false, error: "Content is required" }, { status: 400 });
  }
  const { sha, content, draft } = parsed.data;

  try {
    await updatePost(params.slug, content, draft, sha);
  } catch (e) {
    let error = "Failed to update post";
    if (e instanceof Error) error = e.message;
    return data({ ok: false, error }, { status: 500 });
  }

  return { ok: true, error: null };
}

export default function EditPost({ loaderData }: Route.ComponentProps) {
  const { post } = loaderData;

  return (
    <div className="mt-16 pb-20">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-3xl font-bold">Edit Post</h1>
        <Link
          to="/admin"
          className="rounded bg-stone-200 px-3 py-1 text-sm hover:bg-stone-300 dark:bg-stone-700 dark:hover:bg-stone-600"
        >
          Back
        </Link>
      </div>

      <ClientOnly>
        <PostForm
          initialData={{
            slug: post.slug,
            sha: post.sha,
            content: post.content,
          }}
        />
      </ClientOnly>
    </div>
  );
}
