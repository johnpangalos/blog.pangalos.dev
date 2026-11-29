import { z } from "zod";

// Shared by the build-time frontmatter check and the runtime post lookup.
export const frontmatterSchema = z.object({
  author: z.string(),
  title: z.string(),
  date: z.string(),
  description: z.string(),
  tags: z.array(z.string()),
  categories: z.array(z.string()),
  draft: z.boolean().optional().default(false),
});

export type PostFrontmatter = z.infer<typeof frontmatterSchema>;
