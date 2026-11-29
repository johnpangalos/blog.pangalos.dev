import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { data } from "react-router";
import { isAuthenticated } from "../lib/auth.server";
import { getPostComponent, getPostMeta } from "../lib/posts.server";
import type { Route } from "./+types/blog-draft";

// Drafts are never route modules, so their MDX never reaches the client. The
// body is rendered to HTML here and only sent to an authenticated admin.
export async function loader({ request, params }: Route.LoaderArgs) {
  const post = getPostMeta(params.slug);
  const Content = getPostComponent(params.slug);
  if (!post || !post.draft || !Content) {
    throw data(null, { status: 404 });
  }
  if (!(await isAuthenticated(request))) {
    throw data(null, { status: 404 });
  }
  return { html: renderToString(createElement(Content)) };
}

export default function BlogDraft({ loaderData }: Route.ComponentProps) {
  return <div dangerouslySetInnerHTML={{ __html: loaderData.html }} />;
}
