import Prism from "prismjs";

// The prismjs language components read a global `Prism` when they load, and
// Vite's bundle does not provide one. Expose the core before the editor loads.
// MdxEditorField imports this module first so it runs before the editor code.
Object.assign(globalThis, { Prism });
