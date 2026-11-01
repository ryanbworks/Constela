import { Sparkles } from "lucide-react";
import { Link } from "react-router";
import { formatDay } from "../lib/format";
import { useRelated } from "../lib/hooks";
import type { RelatedItem } from "../lib/types";

/** Selo curto do tipo de item, no mesmo estilo de catálogo usado na busca. */
export function TypeBadge({ type, label }: { type: string; label: string }) {
  const short: Record<string, string> = {
    memory: "Mem",
    person: "Pes",
    note: "Nota",
    journal: "Diár",
    project: "Proj",
    goal: "Meta",
    decision: "Dec",
  };
  return (
    <span title={label} className="grid size-9 place-items-center rounded-full border border-line catalog !text-[9.5px] shrink-0">
      {short[type] ?? label.slice(0, 4)}
    </span>
  );
}

export function RelatedList({ items, onNavigate }: { items: RelatedItem[]; onNavigate?: () => void }) {
  return (
    <ul className="flex flex-col">
      {items.map((item) => (
        <li key={`${item.type}-${item.id}`}>
          <Link
            to={item.href}
            onClick={onNavigate}
            className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3 rounded-ctl -mx-2 px-2 py-2 hover:bg-surface-2"
          >
            <TypeBadge type={item.type} label={item.type_label} />
            <span className="min-w-0">
              <span className="block truncate text-[14.5px]">{item.title}</span>
              <span className="block truncate text-[12.5px] text-text-3">
                {[item.type_label, item.date ? formatDay(item.date) : null, item.snippet !== item.type_label ? item.snippet : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Relacionados por significado": itens parecidos com este, encontrados pelos vetores
 * já guardados no servidor. Some quando não há nada parecido ou o índice está vazio.
 */
export function RelatedItems({ type, id, onNavigate, className }: { type: string; id: string | null | undefined; onNavigate?: () => void; className?: string }) {
  const { data } = useRelated(type, id);
  if (!data || data.length === 0) return null;
  return (
    <section aria-label="Relacionados por significado" className={className}>
      <h3 className="flex items-center gap-1.5 text-[13.5px] font-medium text-text-2 mb-1.5">
        <Sparkles className="size-3.5 text-gold-fg" aria-hidden /> Relacionados por significado
      </h3>
      <RelatedList items={data} onNavigate={onNavigate} />
    </section>
  );
}
