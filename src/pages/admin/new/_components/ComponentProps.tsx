import type { JsxEditorProps } from "@mdxeditor/editor";
import { useMdastNodeUpdater } from "@mdxeditor/editor";
import { useState, type ReactNode } from "react";
import {
  Button,
  Dialog,
  DialogTrigger,
  Input,
  Label,
  Popover,
  Pressable,
  TextArea,
  TextField,
} from "react-aria-components";

type Attributes = JsxEditorProps["mdastNode"]["attributes"];

export interface PropField {
  name: string;
  label: string;
  placeholder?: string;
  multiline?: boolean;
  /** Numbers are written as `name={1}` rather than `name="1"`. */
  numeric?: boolean;
  /** Leave the attribute out entirely when the field is empty. */
  optional?: boolean;
}

/** The attribute's text, or its source code when it is an expression. */
export function getAttrValue(attributes: Attributes, name: string): string {
  for (const attr of attributes) {
    if (attr.type !== "mdxJsxAttribute" || attr.name !== name) continue;
    if (typeof attr.value === "string") return attr.value;
    if (attr.value) return attr.value.value;
  }
  return "";
}

function isExpression(attributes: Attributes, name: string): boolean {
  return attributes.some(
    (attr) =>
      attr.type === "mdxJsxAttribute" &&
      attr.name === name &&
      attr.value !== null &&
      typeof attr.value === "object",
  );
}

/** Apply edited fields, keeping attributes we have no field for. */
export function updateAttributes(
  attributes: Attributes,
  fields: PropField[],
  values: Record<string, string>,
): Attributes {
  let next = [...attributes];
  for (const field of fields) {
    const value = values[field.name] ?? "";
    if (value === getAttrValue(attributes, field.name)) continue;
    if (value === "" && field.numeric) continue;

    const others = (attr: Attributes[number]) =>
      attr.type !== "mdxJsxAttribute" || attr.name !== field.name;
    if (value === "" && field.optional) {
      next = next.filter(others);
      continue;
    }

    const updated: Attributes[number] = {
      type: "mdxJsxAttribute",
      name: field.name,
      value,
    };
    if (field.numeric) {
      updated.value = { type: "mdxJsxAttributeValueExpression", value };
    }
    const index = next.findIndex((attr) => !others(attr));
    if (index === -1) next.push(updated);
    else next[index] = updated;
  }
  return next;
}

export function ComponentProps({
  mdastNode,
  fields,
  children,
}: {
  mdastNode: JsxEditorProps["mdastNode"];
  fields: PropField[];
  /** The clickable trigger; must be a single element that takes a ref. */
  children: React.ComponentProps<typeof Pressable>["children"];
}) {
  const updateMdastNode = useMdastNodeUpdater();
  const [values, setValues] = useState<Record<string, string>>({});

  const { attributes } = mdastNode;

  function reset() {
    setValues(
      Object.fromEntries(
        fields.map(({ name }) => [name, getAttrValue(attributes, name)]),
      ),
    );
  }

  function save(close: () => void) {
    updateMdastNode({
      attributes: updateAttributes(attributes, fields, values),
    });
    close();
  }

  function renderInput(field: PropField): ReactNode {
    const className =
      "w-52 rounded border text-base sm:text-sm border-stone-300 bg-white px-2 py-1 text-stone-900 disabled:opacity-60 dark:border-stone-600 dark:bg-stone-900 dark:text-white";
    if (field.multiline) {
      return <TextArea rows={3} className={`${className} resize-y`} />;
    }
    let inputMode: "numeric" | undefined;
    if (field.numeric) inputMode = "numeric";
    return (
      <Input
        placeholder={field.placeholder}
        inputMode={inputMode}
        className={className}
      />
    );
  }

  return (
    <DialogTrigger
      onOpenChange={(isOpen) => {
        if (isOpen) reset();
      }}
    >
      <Pressable>{children}</Pressable>
      <Popover
        placement="bottom"
        offset={4}
        className="z-50 rounded border border-stone-300 bg-white p-3 text-sm text-stone-900 shadow-lg dark:border-stone-600 dark:bg-stone-800 dark:text-white"
      >
        <Dialog
          aria-label={`${mdastNode.name ?? "Component"} settings`}
          className="flex flex-col gap-2 outline-none"
        >
          {({ close }) => (
            <>
              {fields.map((field, index) => (
                <TextField
                  key={field.name}
                  autoFocus={index === 0}
                  // Code such as hover={rant} can only be edited as MDX.
                  isDisabled={
                    !field.numeric && isExpression(attributes, field.name)
                  }
                  value={values[field.name] ?? ""}
                  onChange={(value) => {
                    let next = value;
                    // Anything else would be saved as broken code.
                    if (field.numeric) next = value.replace(/\D/g, "");
                    setValues((prev) => ({ ...prev, [field.name]: next }));
                  }}
                  className="flex items-start gap-2"
                >
                  <Label className="w-14 pt-1 font-semibold">
                    {field.label}
                  </Label>
                  {renderInput(field)}
                </TextField>
              ))}
              <div className="flex justify-end gap-2">
                <Button
                  onPress={close}
                  className="rounded bg-stone-200 px-3 py-1 dark:bg-stone-700"
                >
                  Cancel
                </Button>
                <Button
                  onPress={() => save(close)}
                  className="rounded bg-fuchsia-700 px-3 py-1 font-bold text-white dark:bg-fuchsia-600"
                >
                  Save
                </Button>
              </div>
            </>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
