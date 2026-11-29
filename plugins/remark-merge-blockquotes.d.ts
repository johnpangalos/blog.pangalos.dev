export default function remarkMergeBlockquotes(): (tree: {
  children?: { type: string; children: unknown[] }[];
}) => void;
