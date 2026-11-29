import { cloudflare } from "@cloudflare/vite-plugin";
import mdx from "@mdx-js/rollup";
import { reactRouter } from "@react-router/dev/vite";
import rehypeShiki from "@shikijs/rehype";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeExternalLinks from "rehype-external-links";
import rehypeSlug from "rehype-slug";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";
import remarkSmartypants from "remark-smartypants";
import { defineConfig } from "vite";
import remarkMergeBlockquotes from "./plugins/remark-merge-blockquotes.js";
import remarkUnwrapNestedParagraphs from "./plugins/remark-unwrap-nested-paragraphs";
import remarkValidateFrontmatter from "./plugins/remark-validate-frontmatter";

export default defineConfig({
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    {
      enforce: "pre",
      ...mdx({
        remarkPlugins: [
          remarkFrontmatter,
          remarkValidateFrontmatter,
          remarkMdxFrontmatter,
          remarkGfm,
          remarkSmartypants,
          remarkMergeBlockquotes,
          remarkUnwrapNestedParagraphs,
        ],
        rehypePlugins: [
          [rehypeShiki, { theme: "github-dark" }],
          rehypeExternalLinks,
          rehypeSlug,
          [
            rehypeAutolinkHeadings,
            {
              behavior: "wrap",
              content: {
                type: "element",
                tagName: "span",
                properties: { className: ["heading-link"] },
                children: [{ type: "text", value: "#" }],
              },
            },
          ],
        ],
      }),
    },
    reactRouter(),
  ],
});
