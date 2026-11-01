import { X } from "lucide-react";
import { useId, useState } from "react";

/** Campo de etiquetas: Enter ou vírgula adiciona; sugestões opcionais. */
export function TagInput({
  label,
  value,
  onChange,
  suggestions = [],
  placeholder,
  hint,
}: {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
  hint?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const item = raw.trim();
    if (item && !value.some((v) => v.toLowerCase() === item.toLowerCase())) onChange([...value, item]);
    setDraft("");
  };
  const available = suggestions.filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()));

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13.5px] font-medium text-text-2">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-1.5 rounded-ctl border border-line bg-surface px-2 py-1.5 min-h-11 focus-within:border-gold-fg focus-within:ring-2 focus-within:ring-gold-fg/25">
        {value.map((item) => (
          <span key={item} className="inline-flex items-center gap-1 rounded-[7px] bg-surface-2 pl-2 pr-1 py-0.5 text-[14px]">
            {item}
            <button type="button" onClick={() => onChange(value.filter((v) => v !== item))} className="grid size-5 place-items-center rounded hover:bg-surface-3" aria-label={`Remover ${item}`}>
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => {
            const text = e.target.value;
            if (text.endsWith(",")) add(text.slice(0, -1));
            else setDraft(text);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => draft && add(draft)}
          placeholder={value.length ? "" : placeholder}
          className="flex-1 min-w-[8rem] bg-transparent outline-none text-base sm:text-[15px] h-8 px-1 placeholder:text-text-3"
          enterKeyHint="done"
        />
      </div>
      {available.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Sugestões">
          {available.slice(0, 8).map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className="rounded-[7px] border border-dashed border-line px-2 py-0.5 text-[13.5px] text-text-2 hover:text-text hover:border-text-3">
              + {s}
            </button>
          ))}
        </div>
      )}
      {hint && <p className="text-[13px] text-text-3">{hint}</p>}
    </div>
  );
}
