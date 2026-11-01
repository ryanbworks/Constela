import { Link2 } from "lucide-react";
import { Link } from "react-router";
import { formatDay } from "../lib/format";
import { useBacklinks } from "../lib/hooks";
import type { Backlink } from "../lib/types";
import { TypeBadge } from "./RelatedItems";

export function BacklinkList({ items, onNavigate }: { items: Backlink[]; onNavigate?: () => void }) {
  return (
    <ul className="flex flex-col">
      {items.map((item) => (
        <li key={`${item.source_type}-${item.id}`}>
          <Link to={item.href} onClick={onNavigate} className="grid grid-cols-[36px_minmax(0,1fr)] gap-3 rounded-ctl -mx-2 px-2 py-2 hover:bg-surface-2">
            <TypeBadge type={item.source_type} label={item.type_label} />
            <span className="min-w-0">
              <span className="flex items-baseline gap-2">
                <span className="truncate text-[14.5px]">{item.title}</span>
                {item.date && <span className="tabular text-[12px] text-text-3 shrink-0">{formatDay(item.date, false)}</span>}
              </span>
              <span className="block text-[13px] text-text-3 line-clamp-2">{item.snippet}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "Mencionado em": notas, entradas do diário e outros textos que citam esta entidade com [[Nome]]. */
export function BacklinksPanel({ entityId, className }: { entityId: string; className?: string }) {
  const { data } = useBacklinks(entityId);
  if (!data || data.length === 0) return null;
  return (
    <section aria-label="Mencionado em" className={className}>
      <h2 className="catalog mb-2 flex items-center gap-1.5">
        <Link2 className="size-3.5" aria-hidden /> Mencionado em
      </h2>
      <BacklinkList items={data} />
    </section>
  );
}
