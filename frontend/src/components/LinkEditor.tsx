import clsx from "clsx";
import { forwardRef, useImperativeHandle, useRef, useState, type TextareaHTMLAttributes } from "react";
import { useEntityLookup } from "../lib/hooks";
import type { EntityRef } from "../lib/types";
import { TypeBadge } from "./RelatedItems";
import { Textarea } from "./ui";

/** Trecho digitado depois de ``[[`` (sem ``]]`` nem quebra de linha) até o cursor. */
export function pendingLinkQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const start = before.lastIndexOf("[[");
  if (start === -1) return null;
  const query = before.slice(start + 2);
  if (/[\]\n[]/.test(query) || query.length > 60) return null;
  return { start, query };
}

export interface LinkEditorHandle {
  insertLink: () => void;
  focus: () => void;
}

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
};

/**
 * Campo de texto com autocompletar de ``[[links]]``: ao digitar ``[[`` aparecem pessoas,
 * notas, projetos e metas. Enter/Tab escolhe, Esc fecha, setas navegam.
 */
export const LinkEditor = forwardRef<LinkEditorHandle, Props>(function LinkEditor({ value, onChange, className, onKeyDown, ...props }, ref) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [pending, setPending] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const { data: options = [] } = useEntityLookup(pending ? pending.query : null);
  const open = pending !== null && options.length > 0;

  const refresh = (text: string, caret: number) => {
    const next = pendingLinkQuery(text, caret);
    setPending(next);
    if (next?.query !== pending?.query) setActive(0);
  };

  const choose = (entity: EntityRef) => {
    if (!pending || !area.current) return;
    const caret = area.current.selectionStart;
    const after = value.slice(caret).replace(/^[^\]\n]*\]\]/, "");
    const inserted = `[[${entity.name}]]`;
    const next = value.slice(0, pending.start) + inserted + after;
    onChange(next);
    setPending(null);
    const position = pending.start + inserted.length;
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(position, position);
    });
  };

  useImperativeHandle(ref, () => ({
    focus: () => area.current?.focus(),
    insertLink: () => {
      const el = area.current;
      if (!el) return;
      const caret = el.selectionStart ?? value.length;
      const next = `${value.slice(0, caret)}[[${value.slice(caret)}`;
      onChange(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(caret + 2, caret + 2);
        refresh(next, caret + 2);
      });
    },
  }));

  return (
    <div className="relative">
      <Textarea
        ref={area}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          refresh(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, options.length - 1));
              return;
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              choose(options[Math.min(active, options.length - 1)]);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setPending(null);
              return;
            }
          }
          onKeyDown?.(e);
        }}
        onClick={(e) => refresh(value, e.currentTarget.selectionStart)}
        onBlur={() => setTimeout(() => setPending(null), 150)}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls="link-suggestions"
        className={className}
        {...props}
      />
      {open && (
        <ul id="link-suggestions" role="listbox" aria-label="Sugestões de link" className="absolute left-0 right-0 z-20 mt-1 max-h-64 overflow-y-auto rounded-panel border border-line bg-surface shadow-float p-1">
          {options.map((entity, index) => (
            <li
              key={entity.id}
              role="option"
              aria-selected={index === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(entity);
              }}
              onMouseEnter={() => setActive(index)}
              className={clsx("flex items-center gap-2.5 rounded-ctl px-2.5 py-1.5 cursor-pointer", index === active && "bg-surface-2")}
            >
              <TypeBadge type={entity.type} label={entity.type_label} />
              <span className="min-w-0">
                <span className="block truncate text-[14.5px]">{entity.name}</span>
                <span className="block text-[12px] text-text-3">{entity.type_label}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
