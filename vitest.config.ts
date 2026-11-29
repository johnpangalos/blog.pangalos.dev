import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["app/**/*.test.{ts,tsx}", "plugins/**/*.test.ts"],
    setupFiles: ["./app/test/setup.ts"],
    alias: {
      "cloudflare:workers": new URL(
        "./app/test/__mocks__/cloudflare-workers.ts",
        import.meta.url,
      ).pathname,
    },
  },
});
