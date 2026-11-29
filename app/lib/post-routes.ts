import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { frontmatterSchema } from "./post-frontmatter";

// Runs at route-config time. A post is published exactly when the runtime
// would list it: its frontmatter parses as YAML and passes the same schema
// posts.server.ts uses, with draft false (or missing). Anything else, including
// frontmatter that does not parse, gets no route module, so its body never
// ships to the client.
export function isPublishedSource(source: string): boolean {
  const frontmatter = source.match(
    /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?=\r?\n|$)/,
  );
  if (!frontmatter) return false;
  let data: unknown;
  try {
    data = parse(frontmatter[1]);
  } catch {
    return false;
  }
  const result = frontmatterSchema.safeParse(data);
  return result.success && !result.data.draft;
}

interface PostFile {
  slug: string;
  published: boolean;
}

export function listPostFiles(dir: string): PostFile[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".mdx"))
    .sort()
    .map((file) => ({
      slug: file.replace(/\.mdx$/, ""),
      published: isPublishedSource(readFileSync(join(dir, file), "utf8")),
    }));
}
