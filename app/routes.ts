import { fileURLToPath } from "node:url";
import {
  type RouteConfig,
  index,
  layout,
  prefix,
  route,
} from "@react-router/dev/routes";
import { listPostFiles } from "./lib/post-routes";

const posts = listPostFiles(
  fileURLToPath(new URL("./content/blog", import.meta.url)),
);

export default [
  index("routes/home.tsx"),
  route("blog", "routes/blog-layout.tsx", [
    // Each published post is its own route module, so its body is its own
    // client chunk. Drafts get no route here; the catch-all renders them on
    // the server only.
    ...posts
      .filter((post) => post.published)
      .map((post) =>
        route(post.slug, `content/blog/${post.slug}.mdx`, {
          caseSensitive: true,
        }),
      ),
    route(":slug", "routes/blog-draft.tsx"),
  ]),
  ...prefix("admin", [
    route("login", "routes/admin/login.tsx"),
    route("logout", "routes/admin/logout.ts"),
    route("passkey", "routes/admin/passkey.ts"),
    layout("routes/admin/layout.tsx", [
      index("routes/admin/index.tsx"),
      route("new", "routes/admin/new.tsx"),
      route("edit/:slug", "routes/admin/edit.tsx"),
    ]),
  ]),
] satisfies RouteConfig;
