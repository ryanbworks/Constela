import { useMutation } from "@tanstack/react-query";
import { Cake, Orbit, Plus, Scale, Sparkles, UserPlus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAppActions } from "../components/app-context";
import { MagnitudeKey } from "../components/MagnitudeKey";
import { MemoryRow } from "../components/MemoryRow";
import { PersonForm } from "../components/PersonForm";
import { SkyStrip } from "../components/SkyStrip";
import { TodayPanel } from "../components/TodayPanel";
import { Avatar, Button, EmptyState, ErrorState, Panel, SectionTitle, Skeleton } from "../components/ui";
import { api } from "../lib/api";
import { daysUntilLabel, formatDay, plural } from "../lib/format";
import { useDashboard, useGraph, useInvalidateData, usePeople } from "../lib/hooks";

export function DashboardPage() {
  const { data, isLoading, error, refetch } = useDashboard();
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
      <div className="flex flex-col gap-5">
        <Skeleton className="h-[240px]" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  const empty = data.people_count === 0 && data.memory_count === 0;

  return (
    <div className="stagger flex flex-col gap-6 max-w-[1280px]">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] sm:text-[30px] font-semibold leading-tight">Seu céu hoje</h1>
          <p className="tabular text-[13px] text-text-3 mt-1.5">
            {plural(data.people_count, "pessoa", "pessoas")} · {plural(data.memory_count, "memória", "memórias")} · {plural(data.relationship_count, "conexão", "conexões")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setPersonFormOpen(true)} icon={<UserPlus className="size-4" aria-hidden />}>
            Nova pessoa
          </Button>
          <Button variant="primary" className="lg:hidden" onClick={() => openCapture()} icon={<Plus className="size-4" aria-hidden />}>
            Registrar
          </Button>
        </div>
      </header>

      <TodayPanel />

      {empty ? (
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
      ) : (
        <section aria-label="Céu de pessoas" className="flex flex-col gap-2">
          <SkyStrip nodes={graph?.nodes ?? []} people={people} edges={graph?.edges ?? []} />
          <div className="flex flex-wrap items-end justify-between gap-3">
            <MagnitudeKey />
            <Link to="/mapa" className="inline-flex items-center gap-1.5 text-[14px] text-text-2 hover:text-text">
              <Orbit className="size-4" aria-hidden /> Abrir mapa do céu
            </Link>
          </div>
        </section>
      )}

      {(data.open_conflicts > 0 || data.pending_extractions > 0) && (
        <Link to="/revisar" className="flex items-center gap-3 rounded-panel border border-dashed border-gold-fg/70 bg-gold-soft px-4 py-3 hover:border-gold-fg">
          <Scale className="size-5 text-gold-fg shrink-0" aria-hidden />
          <span className="text-[15px]">
            {data.open_conflicts > 0 && <>{plural(data.open_conflicts, "informação contraditória", "informações contraditórias")} para decidir. </>}
            {data.pending_extractions > 0 && <>{plural(data.pending_extractions, "interpretação da IA aguardando", "interpretações da IA aguardando")} confirmação.</>}
          </span>
        </Link>
      )}

      {!empty && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-start">
          <Panel className="px-4 sm:px-5 pt-4 pb-1" aria-labelledby="recent-mem">
            <SectionTitle id="recent-mem" action={<Link to="/memorias" className="text-[14px] text-text-2 hover:text-text">Todas</Link>}>
              Memórias recentes
            </SectionTitle>
            {data.recent_memories.length === 0 ? (
              <p className="pb-4 text-text-2 text-[15px]">Nenhuma memória ainda.</p>
            ) : (
              data.recent_memories.map((m) => <MemoryRow key={m.id} memory={m} onOpen={() => navigate(`/memorias?abrir=${m.id}`)} />)
            )}
          </Panel>

          <div className="flex flex-col gap-6">
            <Panel className="px-4 sm:px-5 py-4" aria-labelledby="bdays">
              <SectionTitle id="bdays">Aniversários próximos</SectionTitle>
              {data.upcoming_birthdays.length === 0 ? (
                <p className="text-text-2 text-[15px]">Nenhum aniversário nos próximos 60 dias (entre os que você registrou).</p>
              ) : (
                <ul className="flex flex-col">
                  {data.upcoming_birthdays.map((b) => (
                    <li key={b.person.id}>
                      <Link to={`/pessoas/${b.person.id}`} className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 py-2 rounded-ctl hover:bg-surface-2 -mx-2 px-2">
                        <Avatar name={b.person.name} photoUrl={b.person.photo_url} size={36} />
                        <span className="min-w-0">
                          <span className="block truncate text-[15px]">{b.person.name}</span>
                          <span className="block text-[13px] text-text-3">
                            {formatDay(b.date, false)}
                            {b.turning ? ` · faz ${b.turning}` : ""}
                          </span>
                        </span>
                        <span className={b.days_until <= 7 ? "tabular text-[13px] text-gold-fg inline-flex items-center gap-1" : "tabular text-[13px] text-text-3"}>
                          {b.days_until === 0 && <Cake className="size-3.5" aria-hidden />}
                          {daysUntilLabel(b.days_until)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            {data.highlights.length > 0 && (
              <Panel className="px-4 sm:px-5 pt-4 pb-1" aria-labelledby="highlights">
                <SectionTitle id="highlights">Acontecimentos relevantes</SectionTitle>
                {data.highlights.map((m) => (
                  <MemoryRow key={m.id} memory={m} onOpen={() => navigate(`/memorias?abrir=${m.id}`)} />
                ))}
              </Panel>
            )}

            <Panel className="px-4 sm:px-5 py-4" aria-labelledby="new-people">
              <SectionTitle id="new-people" action={<Link to="/pessoas" className="text-[14px] text-text-2 hover:text-text">Todas</Link>}>
                Adicionadas recentemente
              </SectionTitle>
              <ul className="flex flex-col">
                {data.recent_people.map((p) => (
                  <li key={p.id}>
                    <Link to={`/pessoas/${p.id}`} className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 py-2 rounded-ctl hover:bg-surface-2 -mx-2 px-2">
                      <Avatar name={p.name} photoUrl={p.photo_url} size={36} memoryCount={p.memory_count} />
                      <span className="min-w-0">
                        <span className="block truncate text-[15px]">{p.name}</span>
                        <span className="block truncate text-[13px] text-text-3">{p.occupation ?? p.categories.join(", ")}</span>
                      </span>
                      <span className="tabular text-[12.5px] text-text-3">{formatDay(p.created_at.slice(0, 10), false)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      )}

      <PersonForm open={personFormOpen} onOpenChange={setPersonFormOpen} onSaved={(p) => navigate(`/pessoas/${p.id}`)} />
    </div>
  );
}
