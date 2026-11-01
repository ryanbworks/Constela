import clsx from "clsx";
import { Search, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { formatDay } from "../lib/format";
import { useSearch, useSemanticSearch } from "../lib/hooks";
import { TypeBadge } from "./RelatedItems";
import { Avatar, Spinner } from "./ui";

interface Item {
  key: string;
  href: string;
  title: string;
  detail: string;
  kind: "person" | "memory" | "semantic";
  photo?: string | null;
  count?: number;
  type?: string;
  typeLabel?: string;
}

/** Busca global (Ctrl+K): pessoas por nome/apelido e memórias por conteúdo. Navegável pelo teclado. */
export function CommandSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const { data, isFetching } = useSearch(open ? query : "");
  const semantic = useSemanticSearch(open ? query : "");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const items: Item[] = useMemo(() => {
    if (!data || !query.trim()) return [];
    const exact = [
      ...data.people.map((p) => ({
        key: `p-${p.id}`,
        href: `/pessoas/${p.id}`,
        title: p.name,
        detail: [p.nicknames.join(", "), p.occupation].filter(Boolean).join(" · ") || "Pessoa",
        kind: "person" as const,
        photo: p.photo_url,
        count: p.memory_count,
      })),
      ...data.memories.map((m) => ({
        key: `m-${m.id}`,
        href: `/memorias?abrir=${m.id}`,
        title: m.content,
        detail: [formatDay(m.occurred_on ?? m.created_at.slice(0, 10)), m.people.map((p) => p.name).join(", ")].filter(Boolean).join(" · "),
        kind: "memory" as const,
      })),
    ];
    // Resultados por significado que a busca por palavras não trouxe.
    const seen = new Set(exact.map((item) => item.href));
    const meaning = (semantic.data ?? [])
      .filter((item) => !seen.has(item.href))
      .map((item) => ({
        key: `s-${item.type}-${item.id}`,
        href: item.href,
        title: item.title,
        detail: [item.type_label, item.snippet !== item.type_label ? item.snippet : null].filter(Boolean).join(" · "),
        kind: "semantic" as const,
        type: item.type,
        typeLabel: item.type_label,
      }));
    return [...exact, ...meaning];
  }, [data, query, semantic.data]);
  const firstSemantic = items.findIndex((item) => item.kind === "semantic");

  useEffect(() => setActive(0), [items.length]);

  const go = (item: Item) => {
    onOpenChange(false);
    navigate(item.href);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-fade fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-[2px]" />
        <Dialog.Content
          className="dialog-pop fixed z-50 left-1/2 -translate-x-1/2 top-0 sm:top-[10vh] w-full sm:w-[calc(100vw-48px)] max-w-xl h-dvh sm:h-auto sm:max-h-[70vh] flex flex-col bg-surface sm:rounded-panel border border-line shadow-float focus:outline-none"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
          }}
        >
          <Dialog.Title className="sr-only">Buscar</Dialog.Title>
          <Dialog.Description className="sr-only">Busque pessoas por nome ou apelido e memórias por conteúdo.</Dialog.Description>
          <div className="flex items-center gap-3 border-b border-line-soft px-4 h-14 shrink-0 pt-[env(safe-area-inset-top)] box-content sm:pt-0">
            <Search className="size-5 text-text-3 shrink-0" aria-hidden />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, items.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (e.key === "Enter" && items[active]) {
                  go(items[active]);
                }
              }}
              placeholder="Buscar pessoas e memórias"
              className="flex-1 bg-transparent text-[17px] outline-none placeholder:text-text-3"
              role="combobox"
              aria-expanded={items.length > 0}
              aria-controls="search-results"
              aria-activedescendant={items[active] ? `search-${items[active].key}` : undefined}
              autoComplete="off"
              enterKeyHint="search"
            />
            <Dialog.Close className="grid size-9 place-items-center rounded-ctl text-text-3 hover:bg-surface-2" aria-label="Fechar busca">
              <X className="size-5" aria-hidden />
            </Dialog.Close>
          </div>
          <div className="overflow-y-auto overscroll-contain p-2">
            {!query.trim() && <p className="px-3 py-6 text-text-3 text-[15px]">Digite um nome, apelido ou trecho de memória.</p>}
            {query.trim() && isFetching && !items.length && <Spinner className="px-3 py-6" label="Buscando" />}
            {query.trim() && data && !isFetching && !semantic.isFetching && !items.length && (
              <p className="px-3 py-6 text-text-2 text-[15px]">Nada encontrado para “{query}”.</p>
            )}
            <ul id="search-results" role="listbox" aria-label="Resultados">
              {items.map((item, index) => [
                index === firstSemantic && (
                  <li key="semantic-heading" role="presentation" className="catalog px-3 pt-3 pb-1 !text-[10px]">
                    Relacionados por significado
                  </li>
                ),
                <li
                  key={item.key}
                  id={`search-${item.key}`}
                  role="option"
                  aria-selected={index === active}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => go(item)}
                  className={clsx("flex items-center gap-3 rounded-ctl px-3 py-2.5 cursor-pointer", index === active && "bg-surface-2")}
                >
                  {item.kind === "person" ? (
                    <Avatar name={item.title} photoUrl={item.photo} size={36} memoryCount={item.count} />
                  ) : item.kind === "semantic" ? (
                    <TypeBadge type={item.type ?? ""} label={item.typeLabel ?? ""} />
                  ) : (
                    <span className="grid size-9 place-items-center rounded-full border border-line catalog !text-[9.5px] shrink-0">Mem</span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate text-[15px]">{item.title}</span>
                    <span className="block truncate text-[13px] text-text-3">{item.detail}</span>
                  </span>
                </li>,
              ])}
            </ul>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
