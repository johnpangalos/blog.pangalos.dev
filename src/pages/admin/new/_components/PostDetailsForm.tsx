import { useState } from "react";
import {
  Button,
  Input,
  Label,
  TextArea,
  TextField,
} from "react-aria-components";
import {
  readDetails,
  setDetail,
  type PostDetails,
} from "../../../../lib/frontmatter";

const INPUT =
  "w-full rounded border border-stone-300 bg-white px-2 py-1 dark:border-stone-600 dark:bg-stone-800";

function formatToday(): string {
  return new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function parseList(text: string): string[] {
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function ListField({
  label,
  defaultValue,
  onChange,
}: {
  label: string;
  defaultValue: string[];
  onChange: (value: string[]) => void;
}) {
  // Keep the raw text, so a comma can be typed before the next item.
  const [text, setText] = useState(defaultValue.join(", "));
  return (
    <TextField
      value={text}
      onChange={(value) => {
        setText(value);
        onChange(parseList(value));
      }}
    >
      <Label className="text-sm font-bold">{label}</Label>
      <Input placeholder="comma, separated" className={INPUT} />
    </TextField>
  );
}

export default function PostDetailsForm({
  yaml,
  defaultOpen,
  onChange,
}: {
  yaml: string;
  defaultOpen: boolean;
  onChange: (yaml: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const details = readDetails(yaml);

  function update<K extends keyof PostDetails>(key: K, value: PostDetails[K]) {
    onChange(setDetail(yaml, key, value));
  }

  return (
    <details
      open={isOpen}
      onToggle={(e) => setIsOpen(e.currentTarget.open)}
      className="rounded border border-stone-300 px-4 py-2 dark:border-stone-600"
    >
      <summary className="cursor-pointer font-bold">
        {details.title || "Untitled post"}
        <span className="ml-2 inline-block text-sm font-normal text-stone-500 dark:text-stone-400">
          {details.date || "No date"} · Details
        </span>
      </summary>
      <div className="space-y-3 pb-2 pt-3">
        <TextField
          value={details.title}
          onChange={(value) => update("title", value)}
        >
          <Label className="text-sm font-bold">Title</Label>
          <Input className={INPUT} />
        </TextField>
        <div className="flex items-end gap-2">
          <TextField
            className="flex-1"
            value={details.date}
            onChange={(value) => update("date", value)}
          >
            <Label className="text-sm font-bold">Date</Label>
            <Input placeholder="e.g. July 8, 2022" className={INPUT} />
          </TextField>
          <Button
            onPress={() => update("date", formatToday())}
            className="rounded bg-stone-200 px-3 py-1 hover:bg-stone-300 dark:bg-stone-700 dark:hover:bg-stone-600"
          >
            Today
          </Button>
        </div>
        <TextField
          value={details.description}
          onChange={(value) => update("description", value)}
        >
          <Label className="text-sm font-bold">Description</Label>
          <TextArea rows={3} className={INPUT} />
        </TextField>
        <ListField
          label="Tags"
          defaultValue={details.tags}
          onChange={(value) => update("tags", value)}
        />
        <ListField
          label="Categories"
          defaultValue={details.categories}
          onChange={(value) => update("categories", value)}
        />
      </div>
    </details>
  );
}
