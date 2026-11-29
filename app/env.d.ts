/// <reference types="@types/mdx" />

// Secrets set with `wrangler secret put`. Bindings and vars from
// wrangler.jsonc come from worker-configuration.d.ts (`pnpm cf-typegen`).
declare namespace Cloudflare {
  interface Env {
    BLOG_GITHUB_APP_CLIENT_ID: string;
    BLOG_GITHUB_APP_INSTALLATION_ID: string;
    BLOG_GITHUB_APP_PRIVATE_KEY: string;
    SESSION_SECRET?: string;
  }
}

// prismjs ships no types; the editor only needs its global side effects.
declare module "prismjs";
