import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { Orbit, Plus, Sparkles, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAppActions } from "../components/app-context";
import { MagnitudeKey } from "../components/MagnitudeKey";
import { MemoryRow } from "../components/MemoryRow";
import { PersonForm } from "../components/PersonForm";
import { SkyStrip } from "../components/SkyStrip";
import { PastPanel, TodayPanel } from "../components/TodayPanel";
import { Avatar, Button, EmptyState, ErrorState, Panel, Skeleton } from "../components/ui";
import { api } from "../lib/api";
import { formatDay, plural } from "../lib/format";
import { useDashboard, useGraph, useInvalidateData, usePeople, useToday } from "../lib/hooks";
import type { Dashboard, GraphEdge, Memory, PersonSummary } from "../lib/types";

const WEEKDAY_DATE = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });

/**
 * Painel: o que pede atenção hoje, o céu de pessoas e o que você lembra.
 * Em telas largas (medidas pelo espaço do conteúdo, não da janela, porque o chat
 * pode estar aberto ao lado) vira duas colunas; no celular, segue essa mesma ordem.
 */
export function DashboardPage() {
  const { data, isLoading, error, refetch } = useDashboard();
  const today = useToday();
  const { data: people = [] } = usePeople();
  const { data: graph } = useGraph();
  const { openCapture } = useAppActions();
  const navigate = useNavigate();
  const [personFormOpen, setPersonFormOpen] = useState(false);
  const invalidate = useInvalidateData();
  const loadDemo = useMutation({ mutationFn: () => api.post("/demo"), onSuccess: () => invalidate() });

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) {
    return (
      <div className="flex max-w-[1280px] flex-col gap-6" aria-busy="true">
        <Skeleton className="h-14 w-72" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  const empty = data.people_count === 0 && data.memory_count === 0;
  const todayPanel = today.data ? (
    <TodayPanel data={today.data} conflicts={data.open_conflicts} pending={data.pending_extractions} />
  ) : today.isLoading ? (
    <Skeleton className="h-72" />
  ) : null;

  return (
    <div className="@container stagger flex max-w-[1280px] flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] sm:text-[30px] font-semibold leading-tight">Seu céu hoje</h1>
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[14px] text-text-2">
            <span className="first-letter:uppercase">{WEEKDAY_DATE.format(new Date())}</span>
            <span className="tabular flex flex-wrap gap-x-2 text-[13px] text-text-3">
              {[plural(data.people_count, "pessoa", "pessoas"), plural(data.relationship_count, "conexão", "conexões"), plural(data.memory_count, "memória", "memórias")].map((part) => (
                <span key={part} className="whitespace-nowrap before:mr-2 before:content-['·'] first:before:content-none sm:first:before:content-['·']">{part}</span>
              ))}
            </span>
          </p>
        </div>
        <Button onClick={() => setPersonFormOpen(true)} icon={<UserPlus className="size-4" aria-hidden />}>
          Nova pessoa
        </Button>
      </header>

      {empty ? (
        <>
          {todayPanel}
          <EmptyState
            title="Seu céu ainda está vazio"
            action={
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => openCapture()} icon={<Sparkles className="size-4" aria-hidden />}>
                  Registrar a primeira memória
                </Button>
                <Button onClick={() => setPersonFormOpen(true)} icon={<UserPlus className="size-4" aria-hidden />}>
                  Cadastrar uma pessoa
                </Button>
                <Button variant="ghost" loading={loadDemo.isPending} onClick={() => loadDemo.mutate()}>
                  Ver com dados de demonstração
                </Button>
              </div>
            }
          >
            Cada pessoa vira uma estrela: quanto mais você registra sobre alguém, mais ela brilha. Comece escrevendo algo como “Conheci a Marina ontem, ela gosta de gatos”. A IA organiza e você confirma.
            <span className="block mt-2 text-text-3 text-[14px]">Os dados de demonstração são fictícios, ficam marcados e podem ser removidos em Configurações.</span>
          </EmptyState>
        </>
      ) : (
        <>
          {/* Duas colunas independentes no desktop: Hoje e Memórias à esquerda, o céu e o
              passado à direita. A ordem do DOM (Hoje, céu, memórias, passado) é a do celular. */}
          <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] @4xl:grid-rows-[auto_auto_1fr]">
            <div className="@4xl:col-start-1 @4xl:row-start-1">{todayPanel}</div>
            <SkyPanel
              className="@4xl:col-start-2 @4xl:row-start-1 @4xl:row-span-2"
              data={data}
              people={people}
              nodes={graph?.nodes ?? []}
              edges={graph?.edges ?? []}
              birthdaysShown={today.data?.birthdays.map((b) => b.person.id) ?? []}
            />
            <MemoriesPanel
              className="@4xl:col-start-1 @4xl:row-start-2 @4xl:row-span-2"
              data={data}
              onOpen={(m) => navigate(`/memorias?abrir=${m.id}`)}
              onCapture={() => openCapture()}
            />
            {today.data && <PastPanel data={today.data} className="@4xl:col-start-2 @4xl:row-start-3" />}
          </div>
        </>
      )}

      <PersonForm open={personFormOpen} onOpenChange={setPersonFormOpen} onSaved={(p) => navigate(`/pessoas/${p.id}`)} />
    </div>
  );
}

// ----------------------------------------------------------------- seu céu
function SkyPanel({ data, people, nodes, edges, birthdaysShown, className }: {
  className?: string;
  data: Dashboard;
  people: PersonSummary[];
  nodes: Parameters<typeof SkyStrip>[0]["nodes"];
  edges: GraphEdge[];
  birthdaysShown: string[];
}) {
  const degree = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of edges) {
      map.set(e.source, (map.get(e.source) ?? 0) + 1);
      map.set(e.target, (map.get(e.target) ?? 0) + 1);
    }
    return map;
  }, [edges]);
  // Brilho = memórias; sem memórias ainda, quem tem mais conexões.
  const brightest = useMemo(
    () => [...people]
      .sort((a, b) => b.memory_count - a.memory_count || (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.name.localeCompare(b.name))
      .slice(0, 4),
    [people, degree],
  );
  const byMemories = brightest.some((p) => p.memory_count > 0);
  const shown = new Set([...brightest.map((p) => p.id), ...birthdaysShown]);
  // Aniversários além da semana (os da semana já estão em Hoje).
  const birthdays = data.upcoming_birthdays.filter((b) => !birthdaysShown.includes(b.person.id)).slice(0, 3);
  const newcomers = data.recent_people.filter((p) => !shown.has(p.id)).slice(0, 6);

  return (
    <Panel className={clsx("flex flex-col overflow-hidden", className)} aria-labelledby="sky-title">
      <div className="flex items-baseline justify-between gap-3 px-4 sm:px-5 pt-4 pb-3">
        <h2 id="sky-title" className="text-[17px] font-semibold">Seu céu</h2>
        <Link to="/mapa" className="inline-flex items-center gap-1.5 text-[14px] text-text-2 hover:text-text">
          <Orbit className="size-4" aria-hidden /> Mapa do céu
        </Link>
      </div>
      <SkyStrip nodes={nodes} people={people} edges={edges} className="!h-[188px] sm:!h-[208px] rounded-none border-x-0" />

      <div className="flex flex-col gap-4 px-4 sm:px-5 pt-3 pb-4">
        <MagnitudeKey className="[&_figcaption]:sr-only" />

        {brightest.length > 0 && (
          <section aria-labelledby="brightest-title">
            <h3 id="brightest-title" className="catalog mb-1">{byMemories ? "Mais conhecidas" : "Mais conectadas"}</h3>
            <ul>
              {brightest.map((p) => {
                const links = degree.get(p.id) ?? 0;
                const stats = [p.memory_count > 0 && plural(p.memory_count, "memória", "memórias"), links > 0 && plural(links, "conexão", "conexões")].filter(Boolean).join(" · ");
                return (
                  <li key={p.id}>
                    <PersonLine id={p.id} name={p.name} photo={p.photo_url} memoryCount={p.memory_count} meta={p.occupation ?? (p.categories.join(", ") || undefined)} trailing={stats || undefined} />
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {birthdays.length > 0 && (
          <section aria-labelledby="bday-title">
            <h3 id="bday-title" className="catalog mb-1">Próximos aniversários</h3>
            <ul>
              {birthdays.map((b) => (
                <li key={b.person.id}>
                  <PersonLine id={b.person.id} name={b.person.name} photo={b.person.photo_url} meta={b.turning ? `faz ${b.turning}` : undefined} trailing={`${formatDay(b.date, false)} · ${b.days_until} d`} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {newcomers.length > 0 && (
          <section aria-labelledby="new-title" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h3 id="new-title" className="catalog">Novas no céu</h3>
            <ul className="flex items-center -space-x-1.5">
              {newcomers.map((p) => (
                <li key={p.id}>
                  <Link to={`/pessoas/${p.id}`} aria-label={p.name} title={p.name} className="block rounded-full ring-2 ring-surface hover:z-10 hover:ring-line focus-visible:z-10">
                    <Avatar name={p.name} photoUrl={p.photo_url} size={30} />
                  </Link>
                </li>
              ))}
              <li className="pl-3">
                <Link to="/pessoas" className="text-[13.5px] text-text-2 hover:text-text">Todas</Link>
              </li>
            </ul>
          </section>
        )}
      </div>
    </Panel>
  );
}

function PersonLine({ id, name, photo, memoryCount, meta, trailing }: { id: string; name: string; photo?: string | null; memoryCount?: number; meta?: string; trailing?: string }) {
  return (
    <Link to={`/pessoas/${id}`} className="-mx-2 grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 rounded-ctl px-2 py-1.5 hover:bg-surface-2">
      <Avatar name={name} photoUrl={photo} size={32} memoryCount={memoryCount} />
      <span className="min-w-0">
        <span className="block truncate text-[15px] leading-snug">{name}</span>
        {meta && <span className="block truncate text-[13px] text-text-3">{meta}</span>}
      </span>
      {trailing && <span className="tabular text-[12.5px] text-text-3">{trailing}</span>}
    </Link>
  );
}

// ---------------------------------------------------------------- memórias
function MemoriesPanel({ data, onOpen, onCapture, className }: { data: Dashboard; onOpen: (m: Memory) => void; onCapture: () => void; className?: string }) {
  // Recentes primeiro; as importantes que não estão entre elas vêm depois (sem repetir).
  const recentIds = new Set(data.recent_memories.map((m) => m.id));
  const items = [...data.recent_memories, ...data.highlights.filter((m) => !recentIds.has(m.id))].slice(0, 6);

  if (items.length === 0) {
    return (
      <EmptyState
        className={className}
        title="Nenhuma memória ainda"
        action={
          <Button onClick={onCapture} icon={<Plus className="size-4" aria-hidden />}>
            Registrar memória
          </Button>
        }
      >
        {data.people_count > 0
          ? `Os perfis de ${plural(data.people_count, "pessoa", "pessoas")} já guardam gostos e conexões. Memórias são os acontecimentos: um almoço, uma conversa, uma viagem. Conte pelo chat ou registre aqui.`
          : "Memórias são os acontecimentos: um almoço, uma conversa, uma viagem."}
      </EmptyState>
    );
  }

  return (
    <Panel className={clsx("px-4 sm:px-5 pt-4 pb-1", className)} aria-labelledby="mem-title">
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <h2 id="mem-title" className="text-[17px] font-semibold">Memórias</h2>
        <Link to="/memorias" className="text-[14px] text-text-2 hover:text-text">
          Todas <span className="tabular text-text-3">({data.memory_count})</span>
        </Link>
      </div>
      <div className="max-w-[75ch]">
        {items.map((m) => (
          <MemoryRow key={m.id} memory={m} onOpen={onOpen} />
        ))}
      </div>
    </Panel>
  );
}
