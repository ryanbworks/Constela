import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useAppActions } from "../components/app-context";
import { MemoryDetail } from "../components/MemoryDetail";
import { MemoryRow } from "../components/MemoryRow";
import { Button, EmptyState, ErrorState, Input, PageHeader, Panel, Select, Skeleton } from "../components/ui";
import { useDebounced, useMemories } from "../lib/hooks";

const PAGE = 30;

export function MemoriesPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const kind = params.get("tipo") ?? "";
  const status = params.get("estado") ?? "";
  const [limit, setLimit] = useState(PAGE);
  const debounced = useDebounced(query, 250);
  const { data, isLoading, error, refetch } = useMemories({ q: debounced || undefined, kind: kind || undefined, status: status || undefined, limit });
  const { openCapture } = useAppActions();
  const openId = params.get("abrir");

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  return (
    <div className="max-w-[920px]">
      <PageHeader
        title="Memórias"
        subtitle={data ? `${data.total} ${data.total === 1 ? "registro" : "registros"}` : undefined}
        actions={
          <Button variant="primary" onClick={() => openCapture()} icon={<Plus className="size-4" aria-hidden />}>
            Registrar memória
          </Button>
        }
      />
      <div className="flex flex-col sm:flex-row gap-2 mb-5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-text-3" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            placeholder="Buscar no conteúdo ou por pessoa"
            aria-label="Buscar memórias"
            className="pl-9"
            enterKeyHint="search"
          />
        </div>
        <div className="flex gap-2">
          <Select aria-label="Tipo" value={kind} onChange={(e) => setParam("tipo", e.target.value || null)} className="sm:!w-44">
            <option value="">Todos os tipos</option>
            <option value="note">Anotações</option>
            <option value="event">Acontecimentos</option>
            <option value="fact">Fatos</option>
          </Select>
          <Select aria-label="Estado" value={status} onChange={(e) => setParam("estado", e.target.value || null)} className="sm:!w-48">
            <option value="">Todos os estados</option>
            <option value="confirmed">Confirmadas</option>
            <option value="interpretation">Interpretações</option>
          </Select>
        </div>
      </div>

      {error && <ErrorState error={error} onRetry={() => refetch()} />}
      {isLoading && <Skeleton className="h-96" />}
      {data && data.total === 0 && (
        <EmptyState
          title={debounced || kind || status ? "Nenhuma memória encontrada" : "Nenhuma memória registrada"}
          action={!debounced && <Button variant="primary" onClick={() => openCapture()}>Registrar a primeira</Button>}
        >
          {debounced ? `Nada corresponde a “${debounced}”.` : "Memórias ficam guardadas para sempre no servidor, independentemente das conversas com a IA."}
        </EmptyState>
      )}
      {data && data.total > 0 && (
        <Panel className="stagger px-4 sm:px-5 py-1">
          {data.items.map((m) => (
            <MemoryRow key={m.id} memory={m} onOpen={() => setParam("abrir", m.id)} />
          ))}
        </Panel>
      )}
      {data && data.total > data.items.length && (
        <Button variant="ghost" className="mt-4" onClick={() => setLimit((l) => l + PAGE)}>
          Carregar mais ({data.total - data.items.length} restantes)
        </Button>
      )}
      <MemoryDetail memoryId={openId} onClose={() => setParam("abrir", null)} />
    </div>
  );
}
