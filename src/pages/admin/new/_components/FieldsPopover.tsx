import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Field } from "../../../../lib/editor/components";

export interface PopoverRequest {
  title: string;
  /** What it opens below. */
  anchor: Element;
  fields: Field[];
  values: Record<string, string>;
  /** Returns why the values can't be used, if so. */
  onSave: (values: Record<string, string>) => string | null;
  onRemove?: () => void;
}

const MARGIN = 8;

const INPUT =
  "w-full rounded border border-stone-300 bg-white px-2 py-1 text-base text-stone-900 dark:border-stone-600 dark:bg-stone-900 dark:text-white sm:text-sm";
const BUTTON = "rounded px-3 py-1";

export default function FieldsPopover({
  request,
  onClose,
}: {
  request: PopoverRequest;
  /** Called when done, unless the user went on to something else. */
  onClose: (isDone: boolean) => void;
}) {
  const { title, anchor, fields, onSave, onRemove } = request;
  const [values, setValues] = useState(request.values);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLFormElement>(null);

  useLayoutEffect(() => {
    const form = ref.current!;
    const box = anchor.getBoundingClientRect();
    const parent = form.offsetParent?.getBoundingClientRect() ?? new DOMRect();
    const mostLeft = window.innerWidth - form.offsetWidth - MARGIN;
    const left = Math.max(MARGIN, Math.min(box.left, mostLeft));
    form.style.left = `${left - parent.left}px`;
    form.style.top = `${box.bottom - parent.top + 4}px`;
    const first = form.querySelector<HTMLElement>("input, textarea, button");
    first?.focus({ preventScroll: true });
    form.scrollIntoView?.({ block: "nearest" });
  }, [anchor]);

  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) onClose(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [onClose]);

  function save() {
    const cleaned = { ...values };
    for (const { name, label, clean, isOptional, isNumber } of fields) {
      if (clean) cleaned[name] = clean(cleaned[name] ?? "");
      if (isNumber) cleaned[name] = cleaned[name].replace(/\D/g, "");
      if (!isOptional && !cleaned[name]?.trim()) {
        setError(`${label} can't be empty`);
        return;
      }
    }
    const problem = onSave(cleaned);
    if (problem) setError(problem);
    else onClose(true);
  }

  return (
    <form
      ref={ref}
      role="dialog"
      aria-label={title}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose(true);
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
      }}
      className="absolute z-50 w-80 max-w-[calc(100vw-1rem)] space-y-2 rounded border border-stone-300 bg-white p-3 font-sans text-sm text-stone-900 shadow-lg dark:border-stone-600 dark:bg-stone-800 dark:text-white"
    >
      <p className="font-bold">{title}</p>
      {fields.map(({ name, label, placeholder, isLong, isNumber }) => {
        const shared = {
          value: values[name] ?? "",
          placeholder,
          className: INPUT,
          onChange: (e: { target: { value: string } }) =>
            setValues({ ...values, [name]: e.target.value }),
        };
        let inputMode: "numeric" | undefined;
        if (isNumber) inputMode = "numeric";
        return (
          <label key={name} className="block">
            <span className="text-xs text-stone-600 dark:text-stone-300">
              {label}
            </span>
            {isLong && <textarea rows={4} {...shared} />}
            {!isLong && (
              <input inputMode={inputMode} autoComplete="off" {...shared} />
            )}
          </label>
        );
      })}
      {error && (
        <p role="alert" className="text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onRemove && (
          <button
            type="button"
            onClick={() => {
              onRemove();
              onClose(true);
            }}
            className={`${BUTTON} mr-auto text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950`}
          >
            Remove
          </button>
        )}
        <button
          type="button"
          onClick={() => onClose(true)}
          className={`${BUTTON} bg-stone-200 dark:bg-stone-700`}
        >
          Cancel
        </button>
        {fields.length > 0 && (
          <button
            type="submit"
            className={`${BUTTON} bg-fuchsia-700 font-bold text-white dark:bg-fuchsia-600`}
          >
            Save
          </button>
        )}
      </div>
    </form>
  );
}
