import type { ComponentType } from "react";
import { frontmatterSchema, type PostFrontmatter } from "./post-frontmatter";

export type PostMeta = PostFrontmatter & { slug: string };

// Server-only: drafts are rendered from these components and never reach the
// client. Published posts are also route modules, so their bodies ship in
// their own chunk; this glob is only read from loaders.
const modules = import.meta.glob<{
  default: ComponentType;
  frontmatter: unknown;
}>("../content/blog/*.mdx", { eager: true });

function slugFromPath(path: string): string {
  return path.replace(/^.*\//, "").replace(/\.mdx$/, "");
}

const posts: PostMeta[] = Object.entries(modules).map(([path, mod]) => {
  const slug = slugFromPath(path);
  const parsed = frontmatterSchema.safeParse(mod.frontmatter);
  if (!parsed.success) {
    throw new Error(`Invalid frontmatter in ${slug}.mdx: ${parsed.error}`);
  }
  return { ...parsed.data, slug };
});

const components = new Map<string, ComponentType>();
for (const [path, mod] of Object.entries(modules)) {
  components.set(slugFromPath(path), mod.default);
}

export function getPostMeta(slug: string): PostMeta | undefined {
  return posts.find((p) => p.slug === slug);
}

export function getPostComponent(slug: string): ComponentType | undefined {
  return components.get(slug);
}

export function getPublishedPosts(): PostMeta[] {
  return posts
    .filter((p) => !p.draft)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}
