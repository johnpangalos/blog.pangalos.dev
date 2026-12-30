import { describe, expect, it } from "vitest";
import { getBlocks, hasText, holds, type Block } from "./blocks";
import {
  deleteBackward,
  deleteForward,
  deleteRange,
  insertBlock,
  removeBlock,
  setProseKind,
  splitBlock,
  toggleMark,
  type Edit,
  type ProseKind,
} from "./commands";
import { getBodyStart, parsePost } from "./mdx";

const posts = import.meta.glob<string>("../../content/blog/*.mdx", {
  query: "?raw",
  import: "default",
  eager: true,
});

const SAMPLE = `---
title: "x"
---

- a **b** c
- d
  - [e](https://x.com) f

1. one
2. two

> quote *one*
>
> two

| a | b |
| - | - |
| c | \`d\` |

one \\
two &darr; \\* ![](x.png) {/* c */}

\`\`\`js
let a;
\`\`\`

---

last
`;

function makeRandom(seed: number) {
  let state = seed;
  return (limit: number) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * limit);
  };
}

/** All letters of the body, in order, without tags and Markdown. */
function getLetters(source: string): string {
  return getBlocks(source)
    .filter(hasText)
    .flatMap((block) => block.tokens)
    .filter((token) => token.role === "text")
    .map((token) => token.text)
    .join("")
    .replace(/[^\p{L}]/gu, "");
}

function checkBlocks(source: string, blocks: Block[]) {
  let end = 0;
  for (const block of blocks) {
    expect(block.from).toBeGreaterThanOrEqual(end);
    expect(block.textFrom).toBeGreaterThanOrEqual(block.from);
    expect(block.textTo).toBeLessThanOrEqual(block.to);
    end = block.textTo;
    if (!hasText(block)) continue;
    const covered = block.tokens
      .map((token) => source.slice(token.from, token.to))
      .join("");
    expect(covered).toBe(source.slice(block.textFrom, block.textTo));
  }
}

// Set VITE_FUZZ_STEPS for a longer run.
const STEPS = Number(import.meta.env.VITE_FUZZ_STEPS ?? 25);

/** Whether a cursor can be here: not inside `**` or a component. */
function isReachable(block: Block, position: number): boolean {
  return !block.tokens.some(
    ({ role, from, to }) => role !== "text" && from < position && position < to,
  );
}

const KINDS: ProseKind[] = [
  "paragraph",
  "h2",
  "h3",
  "quote",
  "bullet",
  "number",
];

const all = { ...posts, sample: SAMPLE };

describe.each(Object.entries(all))("random edits of %s", (name, original) => {
  it("covers every character", () => {
    checkBlocks(original, getBlocks(original));
  });

  it("never breaks the post or loses text", () => {
    const random = makeRandom(name.length + STEPS);
    let source = original;
    for (let step = 0; step < STEPS; step += 1) {
      if (step % 40 === 0) source = original;
      const blocks = getBlocks(source);
      const block = blocks[random(blocks.length)];
      if (block.kind === "setup") continue;
      const doc = { source, blocks };
      const length = block.textTo - block.textFrom;
      let at = block.from;
      if (hasText(block)) at = block.textFrom + random(length + 1);
      if (!isReachable(block, at)) continue;

      const kind = KINDS[random(KINDS.length)];
      const commands: Record<string, () => Edit | null> = {
        split: () => splitBlock(doc, block, at),
        "join back": () => deleteBackward(doc, block, block.textFrom),
        "join next": () => deleteForward(doc, block, block.textTo),
        [`make ${kind}`]: () => setProseKind(doc, block, at, kind),
        bold: () => {
          const head = Math.min(block.textTo, at + random(20));
          if (!isReachable(block, head)) return null;
          return toggleMark(doc, block, { anchor: at, head }, "strong");
        },
        insert: () => insertBlock(doc, block, "<Card />", 0),
      };
      const names = Object.keys(commands);
      const command = names[random(names.length)];
      const edit = commands[command]();
      if (!edit) continue;

      const where = `${command} at ${at}: ${JSON.stringify(
        source.slice(Math.max(0, at - 60), at),
      )}¦${JSON.stringify(source.slice(at, at + 60))} became ${JSON.stringify(
        edit.source.slice(Math.max(0, at - 70), at + 90),
      )}`;
      expect(() => parsePost(edit.source), where).not.toThrow();
      expect(getLetters(edit.source), where).toBe(getLetters(source));
      expect(edit.source.slice(0, getBodyStart(edit.source))).toBe(
        original.slice(0, getBodyStart(original)),
      );
      const { head } = edit.selection;
      const next = getBlocks(edit.source, head);
      expect(
        next.some((b) => holds(b, head)),
        `cursor, ${where}`,
      ).toBe(true);
      checkBlocks(edit.source, next);
      source = edit.source;
    }
  });

  it("deletes blocks and ranges without breaking the rest", () => {
    const random = makeRandom(name.length + 1);
    for (let step = 0; step < STEPS; step += 1) {
      const source = original;
      const blocks = getBlocks(source);
      const block = blocks[random(blocks.length)];
      if (block.kind === "setup") continue;
      const doc = { source, blocks };
      const removed = removeBlock(doc, block);
      expect(() => parsePost(removed.source)).not.toThrow();
      if (!hasText(block) || block.tokens.length === 0) continue;
      const first = block.tokens[random(block.tokens.length)];
      const last = block.tokens[random(block.tokens.length)];
      const from = Math.min(first.from, last.from);
      const to = Math.max(first.to, last.to);
      const cut = deleteRange(doc, block, from, to);
      expect(() => parsePost(cut.source), source.slice(from, to)).not.toThrow();
    }
  });
});
