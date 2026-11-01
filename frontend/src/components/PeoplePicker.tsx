import clsx from "clsx";
import { X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { usePeople } from "../lib/hooks";
import type { PersonSummary } from "../lib/types";
import { Avatar } from "./ui";

/** Seleção de várias pessoas com busca (combobox acessível). */
export function PeoplePicker({
  value,
  onChange,
  label = "Pessoas relacionadas",
  exclude = [],
  single = false,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  label?: string;
  exclude?: string[];
  single?: boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const { data: all = [] } = usePeople({ sort: "updated" });

  const selected = value.map((v) => all.find((p) => p.id === v)).filter(Boolean) as PersonSummary[];
  const options = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu, "");
    return all
      .filter((p) => !value.includes(p.id) && !exclude.includes(p.id))
      .filter((p) => {
        if (!q) return true;
        const hay = [p.name, ...p.nicknames].join(" ").toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu, "");
        return hay.includes(q);
      })
      .slice(0, 6);
  }, [all, query, value, exclude]);

  const add = (person: PersonSummary) => {
    onChange(single ? [person.id] : [...value, person.id]);
    setQuery("");
    setActive(0);
  };

  const showList = focused && (query.length > 0 || options.length > 0) && !(single && value.length);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13.5px] font-medium text-text-2">
        {label}
      </label>
      {selected.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Selecionadas">
          {selected.map((p) => (
            <li key={p.id} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 pl-1 pr-1 py-1 text-[14px]">
              <Avatar name={p.name} photoUrl={p.photo_url} size={22} />
              {p.name}
              <button
                type="button"
                onClick={() => onChange(value.filter((v) => v !== p.id))}
                className="grid size-6 place-items-center rounded-full hover:bg-surface-3"
                aria-label={`Remover ${p.name}`}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!(single && value.length) && (
        <div className="relative">
          <input
            id={id}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, options.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter" && options[active]) {
                e.preventDefault();
                add(options[active]);
              } else if (e.key === "Backspace" && !query && value.length) {
                onChange(value.slice(0, -1));
              }
            }}
            placeholder={all.length ? "Digite um nome…" : "Nenhuma pessoa cadastrada ainda"}
            role="combobox"
            aria-expanded={showList}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            autoComplete="off"
            className="w-full h-11 rounded-ctl bg-surface border border-line px-3 text-base sm:text-[15px] placeholder:text-text-3 focus:outline-none focus:border-gold-fg focus:ring-2 focus:ring-gold-fg/25"
          />
          {showList && (
            <ul
              id={`${id}-list`}
              role="listbox"
              className="absolute z-20 mt-1 w-full rounded-ctl border border-line bg-surface shadow-float p-1 max-h-64 overflow-y-auto"
            >
              {options.length === 0 && <li className="px-3 py-2 text-[14px] text-text-3">Ninguém com esse nome.</li>}
              {options.map((p, index) => (
                <li
                  key={p.id}
                  role="option"
                  aria-selected={index === active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    add(p);
                  }}
                  onMouseEnter={() => setActive(index)}
                  className={clsx("flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 cursor-pointer", index === active && "bg-surface-2")}
                >
                  <Avatar name={p.name} photoUrl={p.photo_url} size={28} memoryCount={p.memory_count} />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px]">{p.name}</span>
                    {p.nicknames.length > 0 && <span className="block truncate text-[12.5px] text-text-3">{p.nicknames.join(", ")}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
