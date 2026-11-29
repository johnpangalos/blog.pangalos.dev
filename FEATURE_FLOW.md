# Feature Flow: blog.pangalos.dev

<!-- Written by feature-flow-lite on its first run in this repo, then kept up to date by its
runs. Edit it like a CLAUDE.md: anything here holds for every feature-flow run in this repo.
Keep it short; a line nobody would act on is noise. -->

## Kind

Website: React Router 8 framework mode (SSR) on Cloudflare Workers via @cloudflare/vite-plugin;
MDX posts in app/content/blog; passkey-protected admin that commits posts to GitHub.

## Checks

- Full: `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm lint` (prettier --check, eslint). CI
  runs `pnpm lint` and `pnpm test`.
- Targeted: `pnpm vitest run <file>`
- Run it: `pnpm dev` (Vite + workerd, KV bindings simulated locally), then load
  http://localhost:5173/ and /blog/<slug>. Production build: `pnpm build` then
  `pnpm vite preview --port 4173`.
- In the Claude sandbox, `node` is a pnpm shim that tries to download the `.nvmrc` version and
  fails: prefix commands with `export PATH=/opt/homebrew/bin:$PATH;`. `vite preview` and
  `pnpm dev` must run outside the sandbox (wrangler's dev registry is write-blocked).

## Conventions

- No ternary operators (CLAUDE.md); use if statements or early returns.
- Dependencies are pinned to exact versions in package.json; pnpm only.
- Tests sit next to the code as `*.test.ts(x)` under app/, run in jsdom.
- Server-only modules end in `.server.ts`; routes are listed in app/routes.ts.
- New MDX component: app/components/<Name>.tsx, imported by relative path in the post, and a
  descriptor in app/components/admin/jsxComponentDescriptors.tsx for the editor.

## Standing criteria

- The existing test suite still passes and every Full check passes.
- Pages render at 360px wide without sideways scrolling.

## Reviewer checklist

- The change follows the patterns around it (naming, routes.ts registration, `.server` split).
- Keyboard navigation and visible focus on interactive controls; form labels and errors.
- Admin routes and their actions reject unauthenticated requests.
- Posts render the same HTML features as before (GFM, smartypants, Shiki, heading links).
- Load every post in a real browser and check the console: raw `<p>` blocks in MDX caused
  hydration errors that SSR curl probes missed.
- No draft body in build/client (`grep -rl "<draft sentence>" build/client`); route config and
  runtime must agree on what is a draft (both parse frontmatter with `yaml`).
- The admin editor only fails in the production build (`pnpm build` + `vite preview`); the
  tests mock it.
- Reviewers never run `pnpm run deploy` or `wrangler deploy`.
- wrangler `env.*` blocks inherit top-level `routes`: check any env change with
  `unstable_readConfig({ config: "wrangler.jsonc", env })` so a preview never takes the
  production custom domain.
- Session changes: a cookie whose id fails validation must start a fresh session on commit,
  not reuse the dead id (test commit, not just read).
