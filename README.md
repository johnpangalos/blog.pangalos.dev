# blog.pangalos.dev

Personal blog built with React Router 8 (framework mode) and deployed to Cloudflare Workers.

Posts are MDX files in `app/content/blog`. A file is published unless its frontmatter has `draft: true`. Published posts become route modules at build time, and drafts are rendered on the server for the admin only. Routes are discovered from that folder in `app/routes.ts`, so restart `pnpm dev` after adding, renaming, or changing a post's `draft:` flag. A post with invalid frontmatter fails `pnpm build` and `pnpm dev`.

## Develop

```bash
pnpm install
pnpm dev        # http://localhost:5173
```

## Build

```bash
pnpm build                          # production build (top-level wrangler config)
CLOUDFLARE_ENV=preview pnpm build   # preview build, selects env.preview bindings
```

The preview environment is chosen when you build, not when you deploy.

## Deploy

```bash
pnpm run deploy   # build, then wrangler deploy
```

To deploy the preview environment, set `CLOUDFLARE_ENV` for the build, since the environment is chosen at build time. The preview Worker is reachable only on its workers.dev URL because `env.preview` in `wrangler.jsonc` sets `"routes": []`; without that it would inherit the production custom domain and take it over:

```bash
CLOUDFLARE_ENV=preview pnpm run deploy
```

Use `pnpm run deploy`: pnpm's built-in `pnpm deploy` command would shadow the script.

Secrets are set once per Worker with wrangler:

```bash
wrangler secret put SESSION_SECRET
wrangler secret put BLOG_GITHUB_APP_CLIENT_ID
wrangler secret put BLOG_GITHUB_APP_INSTALLATION_ID
wrangler secret put BLOG_GITHUB_APP_PRIVATE_KEY
```

Changing `SESSION_SECRET` or moving to this version signs everyone out: sessions from the Astro version are not carried over, so log in to `/admin/login` once after the first deploy.

## Test and check

```bash
pnpm test        # vitest (jsdom)
pnpm typecheck   # wrangler types, react-router typegen, tsc -b
pnpm lint        # prettier --check and eslint
pnpm format      # prettier --write
```
