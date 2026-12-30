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
import { RichEditorBar } from "./EditorBar";
import { blogJsxComponentDescriptors } from "./jsxComponentDescriptors";
import { useIsDark } from "./useIsDark";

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
      onError={({ error }) => onError(error)}
      contentEditableClassName="prose prose-slate dark:prose-invert max-w-none min-h-[300px] px-4 py-2"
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
          toolbarClassName: "!rounded-b-none !z-10",
          toolbarContents: () => <RichEditorBar />,
        }),
        // Must come last: it only enables typing shortcuts (like
        // [text](url) for links) for plugins registered before it.
        markdownShortcutPlugin(),
      ]}
    />
  );
}
