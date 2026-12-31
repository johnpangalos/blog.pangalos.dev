import type { Block } from "../../../../lib/editor/blocks";
import { getAttribute } from "../../../../lib/editor/components";
import { isJsx } from "../../../../lib/editor/mdx";

function Banner({ label, color }: { label: string; color: string }) {
  return (
    <span
      className="flex justify-center py-6"
      style={{
        backgroundImage: `repeating-linear-gradient(120deg, ${color} 0, ${color} 30px, #374151 30px, #374151 60px)`,
      }}
    >
      <span className="border-4 border-black bg-white px-4 py-2 font-sans text-xl font-medium text-black">
        {label}
      </span>
    </span>
  );
}

function Video({ id, title }: { id: string; title: string }) {
  return (
    <span className="relative block">
      <img
        src={`https://img.youtube.com/vi/${id}/hqdefault.jpg`}
        alt={title || "YouTube video"}
        className="aspect-video w-full rounded object-cover"
      />
      <span className="absolute inset-0 m-auto flex h-12 w-16 items-center justify-center rounded-lg bg-red-700 text-xl text-white">
        ▶
      </span>
    </span>
  );
}

export function getCardLabel(block: Block): string {
  const { node, kind } = block;
  if (kind === "divider") return "Divider";
  if (kind === "setup") return "Imports and code";
  if (node && isJsx(node)) return node.name ?? "Component";
  return "Code";
}

/** Shows something that is edited as a whole. */
export function Card({ block, source }: { block: Block; source: string }) {
  const { node, kind } = block;
  if (kind === "divider") {
    return (
      <span className="block border-t border-stone-300 dark:border-stone-600" />
    );
  }
  if (node && isJsx(node) && kind === "card") {
    if (node.name === "NerdAlert") {
      return <Banner label="NERD ALERT" color="#facc15" />;
    }
    if (node.name === "SpoilerAlert") {
      return <Banner label="SPOILER ALERT" color="#f97316" />;
    }
    let id = getAttribute(node, "videoId");
    const embed = /youtube(?:-nocookie)?\.com\/embed\/([\w-]+)/;
    if (node.name === "iframe") {
      id = embed.exec(getAttribute(node, "src"))?.[1] ?? "";
    }
    if (id) return <Video id={id} title={getAttribute(node, "title")} />;
  }
  let text = source.slice(block.textFrom, block.textTo);
  if (kind === "setup") {
    const lines = text.split("\n").length;
    text = `Imports and code (${lines} lines)`;
    if (lines === 1) text = "Imports and code (1 line)";
  }
  return <span className="mdx-chip block truncate">{text}</span>;
}
