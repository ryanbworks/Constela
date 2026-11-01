import clsx from "clsx";
import { Archive, Link2, Pin, Plus, Search } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { NoteEditor } from "../components/NoteEditor";
import { Button, EmptyState, ErrorState, Input, PageHeader, Panel, Select, Skeleton } from "../components/ui";
import { NOTE_KIND_LABELS, relativeTime } from "../lib/format";
import { useDebounced, useNotes, useNoteTags } from "../lib/hooks";
import type { NoteKind, NoteSummary } from "../lib/types";

const PAGE = 40;

export function NotesPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [limit, setLimit] = useState(PAGE);
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const kind = params.get("tipo") ?? "";
  const tag = params.get("etiqueta") ?? "";
  const archived = params.get("arquivadas") === "1";
  const debounced = useDebounced(query, 250);
  const { data, isLoading, error, refetch } = useNotes({ q: debounced || undefined, kind: kind || undefined, tag: tag || undefined, archived, limit });
  const { data: tags = [] } = useNoteTags();

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setLimit(PAGE);
  };
  const filtered = Boolean(debounced || kind || tag || archived);

  return (
    <div className="max-w-[1080px]">
      <PageHeader
        title="Notas"
        subtitle={data ? `${data.total} ${data.total === 1 ? "nota" : "notas"}${archived ? " arquivadas" : ""}` : "Ideias, referências e reflexões ligadas às pessoas e aos seus projetos."}
        actions={
          <Button variant="primary" onClick={() => setCreating(true)} icon={<Plus className="size-4" aria-hidden />}>
            Nova nota
          </Button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-2 mb-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-text-3" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar no título, texto e etiquetas"
            aria-label="Buscar notas"
            className="pl-9"
            enterKeyHint="search"
          />
        </div>
        <div className="flex gap-2">
          <Select aria-label="Tipo" value={kind} onChange={(e) => setParam("tipo", e.target.value || null)} className="sm:!w-44">
            <option value="">Todos os tipos</option>
            {(Object.keys(NOTE_KIND_LABELS) as NoteKind[]).map((k) => (
              <option key={k} value={k}>
                {NOTE_KIND_LABELS[k]}
              </option>
            ))}
          </Select>
          <Button variant={archived ? "secondary" : "ghost"} onClick={() => setParam("arquivadas", archived ? null : "1")} icon={<Archive className="size-4" aria-hidden />} aria-pressed={archived}>
            <span className="hidden sm:inline">Arquivadas</span>
          </Button>
        </div>
      </div>

      {tags.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-3 mb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap" role="group" aria-label="Filtrar por etiqueta">
          {tags.slice(0, 24).map((t) => {
            const on = tag.toLowerCase() === t.tag.toLowerCase();
            return (
              <button
                key={t.tag}
                type="button"
                aria-pressed={on}
                onClick={() => setParam("etiqueta", on ? null : t.tag)}
                className={clsx("shrink-0 rounded-full border px-3 h-8 text-[13.5px] transition-colors", on ? "border-gold-fg bg-gold-soft text-text" : "border-line text-text-2 hover:text-text")}
              >
                #{t.tag} <span className="tabular text-text-3">{t.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {error && <ErrorState error={error} onRetry={() => refetch()} />}
      {isLoading && <Skeleton className="h-96" />}
      {data && data.total === 0 && (
        <EmptyState
          title={filtered ? "Nenhuma nota encontrada" : "Nenhuma nota ainda"}
          action={!filtered && <Button variant="primary" onClick={() => setCreating(true)}>Escrever a primeira nota</Button>}
        >
          {filtered
            ? "Tente outra palavra ou remova os filtros."
            : "Notas guardam ideias, referências e reflexões. Escreva [[Nome]] para ligar uma nota a uma pessoa, projeto, meta ou outra nota: o link aparece também na ficha de quem foi citado."}
        </EmptyState>
      )}
      {data && data.total > 0 && (
        <div className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.items.map((note) => (
            <NoteCard key={note.id} note={note} />
          ))}
        </div>
      )}
      {data && data.total > data.items.length && (
        <Button variant="ghost" className="mt-4" onClick={() => setLimit((l) => l + PAGE)}>
          Carregar mais ({data.total - data.items.length} restantes)
        </Button>
      )}
      <NoteEditor open={creating} onOpenChange={setCreating} onSaved={(note) => navigate(`/notas/${note.id}`)} />
    </div>
  );
}

function NoteCard({ note }: { note: NoteSummary }) {
  return (
    <Link to={`/notas/${note.id}`} className="group block">
      <Panel as="article" className="h-full p-4 transition-colors group-hover:border-line">
        <div className="flex items-start gap-2">
          <h2 className="flex-1 min-w-0 text-[16px] font-semibold leading-snug line-clamp-2">{note.title}</h2>
          {note.pinned && <Pin className="size-4 text-gold-fg shrink-0 mt-0.5 fill-current" aria-label="Fixada" />}
        </div>
        {note.excerpt && <p className="mt-1.5 text-[14px] text-text-2 leading-relaxed line-clamp-3">{note.excerpt.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b ?? a)}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-text-3">
          <span className="catalog !text-[10px]">{NOTE_KIND_LABELS[note.kind]}</span>
          {note.tags.slice(0, 3).map((t) => (
            <span key={t}>#{t}</span>
          ))}
          {note.backlink_count > 0 && (
            <span className="inline-flex items-center gap-1" title="Citada em outros textos">
              <Link2 className="size-3" aria-hidden />
              <span className="tabular">{note.backlink_count}</span>
            </span>
          )}
          <span className="ml-auto">{relativeTime(note.updated_at)}</span>
        </div>
      </Panel>
    </Link>
  );
}
