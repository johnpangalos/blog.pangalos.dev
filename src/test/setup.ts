import "@testing-library/jest-dom/vitest";

// Newer Node versions define their own localStorage, which is undefined unless
// Node is started with a storage file, and it hides the one from jsdom.
const { jsdom } = globalThis as unknown as { jsdom: { window: Window } };
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: jsdom.window.localStorage,
});
