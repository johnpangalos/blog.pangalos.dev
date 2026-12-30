import {
  MDXEditor,
  headingsPlugin,
  listsPlugin,
  quotePlugin,
  thematicBreakPlugin,
  markdownShortcutPlugin,
  linkPlugin,
  linkDialogPlugin,
  imagePlugin,
  tablePlugin,
  codeBlockPlugin,
  codeMirrorPlugin,
  toolbarPlugin,
  jsxPlugin,
} from "@mdxeditor/editor";
import "@mdxeditor/editor/style.css";
import "./editor.css";
import { oneDark } from "@codemirror/theme-one-dark";
import { RichEditorBar } from "./EditorBar";
import { blogJsxComponentDescriptors } from "./jsxComponentDescriptors";
import { useIsDark } from "./useIsDark";

// Not inline: a new array would rebuild every code block on each render.
const CODE_EXTENSIONS = [oneDark];

export default function MdxEditorField({
  defaultValue,
  onChange,
  onError,
}: {
  defaultValue: string;
  /** Only called for the user's own edits. */
  onChange: (value: string) => void;
  onError: (message: string) => void;
}) {
  const isDark = useIsDark();
  let themeClass = "";
  // The library's dark theme leaves select boxes white.
  if (isDark) themeClass = "dark-theme ![--basePageBg:#1c1917]";

  return (
    <MDXEditor
      className={themeClass}
      markdown={defaultValue}
      onChange={(value, isInitialNormalize) => {
        if (!isInitialNormalize) onChange(value);
      }}
      translation={(key, defaultValue, interpolations = {}) => {
        // There is no upload, only adding by URL.
        if (key === "uploadImage.dialogTitle") return "Add an image";
        return Object.entries(interpolations).reduce(
          (text, [name, value]) =>
            text.replaceAll(`{{${name}}}`, String(value)),
          defaultValue,
        );
      }}
      onError={({ error }) => onError(error)}
      contentEditableClassName="prose prose-slate max-w-none min-h-[300px] px-4 py-2 !font-serif dark:prose-invert lg:prose-lg prose-headings:font-display prose-headings:font-bold dark:prose-headings:text-amber-500 [&_li>p]:my-0"
      plugins={[
        headingsPlugin(),
        listsPlugin(),
        quotePlugin(),
        thematicBreakPlugin(),
        linkPlugin(),
        linkDialogPlugin(),
        imagePlugin(),
        tablePlugin(),
        jsxPlugin({ jsxComponentDescriptors: blogJsxComponentDescriptors }),
        codeBlockPlugin({ defaultCodeBlockLanguage: "" }),
        codeMirrorPlugin({
          codeMirrorExtensions: CODE_EXTENSIONS,
          codeBlockLanguages: {
            "": "Plain Text",
            js: "JavaScript",
            ts: "TypeScript",
            jsx: "JSX",
            tsx: "TSX",
            css: "CSS",
            html: "HTML",
            json: "JSON",
            bash: "Bash",
            python: "Python",
            rust: "Rust",
            go: "Go",
          },
        }),
        toolbarPlugin({
          toolbarClassName:
            "!rounded-b-none !z-10 !bg-stone-100 dark:!bg-stone-800",
          toolbarContents: () => <RichEditorBar />,
        }),
        // Must come last: it only enables typing shortcuts (like
        // [text](url) for links) for plugins registered before it.
        markdownShortcutPlugin(),
      ]}
    />
  );
}
