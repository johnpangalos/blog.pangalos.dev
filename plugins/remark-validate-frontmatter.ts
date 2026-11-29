import { parse } from "yaml";
import { frontmatterSchema } from "../app/lib/post-frontmatter";

type Node = { type: string; value?: string };
type VFileLike = { fail(reason: string): never };

// Fails the build when a post's frontmatter does not match the schema, so a bad
// post breaks `pnpm build` and `pnpm dev` instead of every page at request time.
export default function remarkValidateFrontmatter() {
  return (tree: { children?: Node[] }, file: VFileLike) => {
    const yaml = tree.children?.find((node) => node.type === "yaml");
    if (!yaml) return file.fail("Missing frontmatter block");
    const result = frontmatterSchema.safeParse(parse(yaml.value ?? ""));
    if (!result.success) {
      return file.fail(`Invalid frontmatter: ${result.error.message}`);
    }
  };
}
