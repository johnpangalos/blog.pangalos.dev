import Button from "../components/Button";
import { getPublishedPosts } from "../lib/posts.server";
import { SITE_TITLE } from "../lib/site";
import type { Route } from "./+types/home";

export function meta() {
  return [{ title: SITE_TITLE }];
}

export function loader() {
  const posts = getPublishedPosts().map((p) => ({
    slug: p.slug,
    title: p.title,
    date: p.date,
    description: p.description,
  }));
  return { posts };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <h2 className="pb-4 pt-6 font-display text-4xl font-bold text-amber-600 dark:text-amber-500">
        Articles
      </h2>
      <ul className="space-y-1 pb-8">
        {loaderData.posts.map((post) => (
          <li key={post.slug}>
            <h3 className="pb-2 font-display text-2xl font-bold text-amber-600 dark:text-amber-500">
              {post.title}
            </h3>
            <p className="pb-1 font-bold">{post.date}</p>
            <p className="pb-2">{post.description}</p>
            <div className="flex justify-end">
              <Button to={`/blog/${post.slug}`}>Go to article</Button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
