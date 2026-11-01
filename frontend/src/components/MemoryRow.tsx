import clsx from "clsx";
import { Star } from "lucide-react";
import { Link } from "react-router";
import { MEMORY_KIND_LABELS } from "../lib/format";
import type { Memory } from "../lib/types";
import { Stamp } from "./ui";

/** Linha de memória em coluna fixa de data (algarismos tabulares), ordenada por tempo. */
export function MemoryRow({ memory, onOpen, hidePeople, clamp = true }: { memory: Memory; onOpen?: (m: Memory) => void; hidePeople?: boolean; clamp?: boolean }) {
  const day = memory.occurred_on ?? memory.created_at.slice(0, 10);
  const date = parseParts(day);
  return (
    <article
      className={clsx(
        "grid grid-cols-[52px_minmax(0,1fr)] gap-3 py-3 border-b border-line-soft last:border-0 rounded-[6px]",
        Date.now() - new Date(memory.created_at).getTime() < 20_000 && "just-added",
      )}
    >
      <div className="text-center pt-0.5" title={memory.occurred_on ? "Data do acontecimento" : "Data do registro (acontecimento sem data)"}>
        <div className={clsx("tabular text-[19px] leading-none font-medium", !memory.occurred_on && "text-text-3")}>{date.day}</div>
        <div className="catalog mt-1 !text-[10px]">{date.month}</div>
        {date.year !== new Date().getFullYear() && <div className="tabular text-[10.5px] text-text-3 mt-0.5">{date.year}</div>}
      </div>
      <div className="min-w-0">
        <button
          type="button"
          onClick={() => onOpen?.(memory)}
          className={clsx("block w-full text-left text-[15px] leading-relaxed hover:text-text text-text", clamp && "line-clamp-3", !onOpen && "pointer-events-none")}
        >
          {memory.important && <Star className="inline size-3.5 mr-1 -mt-0.5 text-gold-fg fill-current" aria-label="Importante" />}
          {memory.content}
        </button>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-text-3">
          {memory.kind !== "note" && <span>{MEMORY_KIND_LABELS[memory.kind]}</span>}
          {memory.status !== "confirmed" && <Stamp status={memory.status} />}
          {memory.source === "demo" && <span className="catalog !text-[10px] border border-line rounded px-1">demo</span>}
          {!hidePeople &&
            memory.people.map((p) => (
              <Link key={p.id} to={`/pessoas/${p.id}`} className="text-text-2 hover:text-text hover:underline">
                {p.name}
              </Link>
            ))}
        </div>
      </div>
    </article>
  );
}

function parseParts(day: string) {
  const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const [y, m, d] = day.split("-").map(Number);
  return { day: String(d).padStart(2, "0"), month: months[m - 1], year: y };
}

