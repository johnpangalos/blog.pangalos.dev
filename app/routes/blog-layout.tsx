import { data, Outlet } from "react-router";
import { isAuthenticated } from "../lib/auth.server";
import { getPostMeta } from "../lib/posts.server";
import { slugFromBlogPath } from "../lib/post-slug";
import { SITE_TITLE } from "../lib/site";
import type { Route } from "./+types/blog-layout";

export async function loader({ request, url }: Route.LoaderArgs) {
  const post = getPostMeta(slugFromBlogPath(url.pathname) ?? "");
  if (!post) {
    throw data(null, { status: 404 });
  }
  if (post.draft && !(await isAuthenticated(request))) {
    throw data(null, { status: 404 });
  }
  return {
    slug: post.slug,
    title: post.title,
    description: post.description,
    date: post.date,
    draft: post.draft,
  };
}

// On a 404 there is no loaderData, so this returns nothing and the root meta
// supplies the error title.
export function meta({ loaderData }: Route.MetaArgs): Route.MetaDescriptors {
  if (!loaderData) return [];
  const tags: Route.MetaDescriptors = [
    { title: `${loaderData.title} - ${SITE_TITLE}` },
  ];
  if (loaderData.description) {
    tags.push({ name: "description", content: loaderData.description });
  }
  return tags;
}

export default function BlogLayout({ loaderData }: Route.ComponentProps) {
  const { title, date, draft } = loaderData;

  return (
    <div className="prose prose-slate pb-20 pt-10 dark:prose-invert lg:prose-lg prose-headings:font-display prose-headings:font-bold">
      <article>
        {draft && (
          <div className="mb-4 rounded-md border border-amber-400 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900 dark:border-amber-600 dark:bg-amber-950 dark:text-amber-200">
            Draft &mdash; this post is not published
          </div>
        )}
        <h1 className="!mb-0 pb-2">{title}</h1>
        <p className="!m-0 pb-1 font-bold">{date}</p>
        <Outlet />
      </article>
    </div>
  );
}
