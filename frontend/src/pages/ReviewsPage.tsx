import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { ExternalLink, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { Popover } from "radix-ui";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { MoodChart } from "../components/MoodChart";
import { ConfirmDialog, useToast } from "../components/overlays";
import { Button, ErrorState, PageHeader, Panel, SectionTitle, Skeleton, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { addToDay, formatDay, formatPeriod, plural, todayISO } from "../lib/format";
import { useInvalidateData, useReview, useReviewPreview, useReviews } from "../lib/hooks";
import type { JournalStats, Review, ReviewFact, ReviewPeriod, ReviewSummary } from "../lib/types";

const PERIOD_LABEL: Record<ReviewPeriod, string> = { week: "Semana", month: "Mês" };
const STATUS_LABEL: Record<string, string> = {
  pending: "escrevendo reflexão…",
  ready: "com reflexão",
  stats_only: "só números",
  failed: "reflexão falhou",
  preview: "parcial",
};

export function ReviewsPage() {
  const [params, setParams] = useSearchParams();
  const selected = params.get("abrir");
  const [period, setPeriod] = useState<ReviewPeriod>("week");
  const reviews = useReviews();
  const invalidate = useInvalidateData();
  const toast = useToast();
  const list = (reviews.data ?? []).filter((r) => r.period === period);
  const current = selected ?? list[0]?.id ?? null;
  const showPreview = params.get("parcial") === period || (!current && reviews.data !== undefined);
  const setOpen = (id: string | null, preview = false) => setParams(preview ? { parcial: period } : id ? { abrir: id } : {}, { replace: true });

  const create = useMutation({
    mutationFn: (p: ReviewPeriod) => api.post<Review>("/reviews", { period: p }),
    onSuccess: async (review) => {
      await invalidate();
      setPeriod(review.period);
      setOpen(review.id);
      toast({ title: "Revisão criada", description: review.status === "pending" ? "A reflexão da IA está sendo escrita em segundo plano." : undefined });
    },
  });

  return (
    <div className="max-w-[1180px]">
      <PageHeader
        title="Revisões"
        subtitle="Os números do período vêm do que você registrou. A reflexão é da IA local: cada observação cita as entradas que a sustentam, para você conferir."
        actions={
          <>
            <Button loading={create.isPending && create.variables === "month"} onClick={() => create.mutate("month")}>
              Revisar mês passado
            </Button>
            <Button variant="primary" loading={create.isPending && create.variables === "week"} onClick={() => create.mutate("week")} icon={<Sparkles className="size-4" aria-hidden />}>
              Revisar semana passada
            </Button>
          </>
        }
      />
      {create.error && <p className="text-danger text-[14px] mb-3" role="alert">{create.error.message}</p>}

      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)] items-start">
        <aside aria-label="Revisões anteriores" className="flex flex-col gap-3">
          <div className="grid grid-cols-2 rounded-ctl border border-line p-0.5" role="tablist" aria-label="Período">
            {(["week", "month"] as ReviewPeriod[]).map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={period === p}
                onClick={() => {
                  setPeriod(p);
                  setParams({}, { replace: true });
                }}
                className={clsx("h-9 rounded-[6px] text-[14px]", period === p ? "bg-surface-2 text-text font-medium" : "text-text-2 hover:text-text")}
              >
                {PERIOD_LABEL[p]}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setOpen(null, true)}
            aria-current={showPreview ? "true" : undefined}
            className={clsx("text-left rounded-ctl border border-dashed px-3 py-2.5", showPreview ? "border-gold-fg bg-gold-soft" : "border-line hover:border-text-3")}
          >
            <span className="block text-[14.5px]">{period === "week" ? "Esta semana até agora" : "Este mês até agora"}</span>
            <span className="block text-[12.5px] text-text-3">números parciais, sem reflexão</span>
          </button>
          {reviews.error && <ErrorState error={reviews.error} onRetry={() => reviews.refetch()} />}
          {reviews.isLoading && <Skeleton className="h-40" />}
          <ul className="flex flex-col gap-1">
            {list.map((r) => (
              <li key={r.id}>
                <ReviewListItem review={r} active={!showPreview && r.id === current} onOpen={() => setOpen(r.id)} />
              </li>
            ))}
          </ul>
          {reviews.data && !list.length && (
            <p className="text-[13.5px] text-text-3 px-1">
              {period === "week" ? "A revisão semanal é criada sozinha no domingo, a partir das 20h, se a semana teve registros." : "A revisão mensal é criada sozinha no último dia do mês, a partir das 20h."}
            </p>
          )}
        </aside>

        <div className="min-w-0">
          {showPreview ? <PreviewDetail period={period} /> : current ? <ReviewDetailLoader id={current} onDeleted={() => setOpen(null)} /> : null}
        </div>
      </div>
    </div>
  );
}

function ReviewListItem({ review, active, onOpen }: { review: ReviewSummary; active: boolean; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-current={active ? "true" : undefined} className={clsx("w-full text-left rounded-ctl px-3 py-2", active ? "bg-surface-2" : "hover:bg-surface-2")}>
      <span className="block text-[14.5px] tabular first-letter:uppercase">{formatPeriod(review.period, review.start, review.end)}</span>
      <span className="flex items-center gap-1.5 text-[12.5px] text-text-3">
        {review.status === "pending" && <span className="size-1.5 rounded-full bg-gold-fg animate-pulse" aria-hidden />}
        {STATUS_LABEL[review.status]}
        {review.mood_avg !== null && <span className="tabular">· humor {review.mood_avg.toFixed(1).replace(".", ",")}</span>}
      </span>
    </button>
  );
}

function PreviewDetail({ period }: { period: ReviewPeriod }) {
  const { data, isLoading, error, refetch } = useReviewPreview(period);
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96" />;
  return <ReviewDetail review={data} />;
}

function ReviewDetailLoader({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const { data, isLoading, error, refetch } = useReview(id);
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96" />;
  return <ReviewDetail review={data} onDeleted={onDeleted} />;
}

// --------------------------------------------------------------------- detalhe
function ReviewDetail({ review, onDeleted }: { review: Review; onDeleted?: () => void }) {
  const stats = review.stats;
  const isPreview = review.status === "preview";
  const lastDay = review.end < todayISO() ? review.end : todayISO();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const invalidate = useInvalidateData();
  const regenerate = useMutation({ mutationFn: () => api.post<Review>(`/reviews/${review.id}/regenerate`), onSuccess: () => invalidate() });
  const remove = useMutation({
    mutationFn: () => api.delete(`/reviews/${review.id}`),
    onSuccess: async () => {
      setConfirmDelete(false);
      onDeleted?.();
      await invalidate();
    },
  });

  // Série diária completa do período (dias sem registro aparecem como traço).
  const chart: JournalStats | null = useMemo(() => {
    if (!stats.journal_entries) return null;
    const byDay = new Map(stats.mood_series.map((d) => [d.day, d]));
    const series = [];
    for (let day = review.start; day <= lastDay; day = addToDay(day, { days: 1 })) {
      const entry = byDay.get(day);
      series.push({ day, mood: entry?.mood ?? null, energy: entry?.energy ?? null, has_entry: Boolean(entry) });
    }
    return { days: series.length, series, entries: stats.journal_entries, streak: 0, mood_avg: stats.mood_avg, energy_avg: stats.energy_avg, total_entries: stats.journal_entries };
  }, [stats, review.start, lastDay]);

  return (
    <article className="flex flex-col gap-5" aria-label={`Revisão: ${formatPeriod(review.period, review.start, review.end)}`}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="catalog">{isPreview ? (review.period === "week" ? "Semana em andamento" : "Mês em andamento") : `Revisão ${review.period === "week" ? "semanal" : "mensal"}`}</p>
          <h2 className="text-[22px] font-semibold tabular first-letter:uppercase">{formatPeriod(review.period, review.start, review.end)}</h2>
        </div>
        {!isPreview && (
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" disabled={review.status === "pending"} loading={regenerate.isPending} onClick={() => regenerate.mutate()} icon={<RefreshCw className="size-3.5" aria-hidden />}>
              Refazer
            </Button>
            <Button size="sm" variant="ghost" className="text-danger" onClick={() => setConfirmDelete(true)} icon={<Trash2 className="size-3.5" aria-hidden />}>
              Excluir
            </Button>
          </div>
        )}
      </header>

      {!isPreview && <Reflection review={review} onRetry={() => regenerate.mutate()} retrying={regenerate.isPending} />}

      <section aria-label="Números do período" className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatTile label="Diário" value={String(stats.journal_entries)} detail={`de ${plural(stats.days, "dia", "dias")}`} />
        <StatTile label="Humor médio" value={stats.mood_avg !== null ? stats.mood_avg.toFixed(1).replace(".", ",") : "—"} detail={stats.mood_avg !== null ? "de 5" : "sem registro"} />
        <StatTile label="Hábitos" value={stats.habit_rate !== null ? `${Math.round(stats.habit_rate * 100)}%` : "—"} detail={stats.habit_rate !== null ? "do esperado" : "nenhum ativo"} />
        <StatTile label="Contatos" value={String(stats.people_contacted_count)} detail={stats.people_contacted_count === 1 ? "pessoa" : "pessoas"} />
      </section>

      {chart && (
        <Panel className="px-4 py-4" aria-labelledby="review-mood">
          <SectionTitle id="review-mood">Humor e energia</SectionTitle>
          <MoodChart stats={chart} endLabel={formatDay(lastDay, false)} />
        </Panel>
      )}

      <div className="grid gap-5 md:grid-cols-2 items-start">
        {stats.habits.length > 0 && (
          <Panel className="px-4 py-4" aria-labelledby="review-habits">
            <SectionTitle id="review-habits" action={<Link to="/metas" className="text-[14px] text-text-2 hover:text-text">Hábitos</Link>}>
              Hábitos no período
            </SectionTitle>
            <ul className="flex flex-col gap-3">
              {stats.habits.map((h) => (
                <li key={h.id}>
                  <div className="flex items-baseline justify-between gap-2 text-[14.5px]">
                    <span className="truncate">{h.name}</span>
                    <span className="tabular text-[13px] text-text-2 shrink-0">
                      {h.done} de {h.expected}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-surface-2 overflow-hidden" role="meter" aria-valuenow={h.done} aria-valuemin={0} aria-valuemax={h.expected} aria-label={`${h.name}: ${h.done} de ${h.expected}`}>
                    <div className="h-full rounded-full bg-gold" style={{ width: `${Math.round(h.rate * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <Panel className="px-4 py-4" aria-labelledby="review-activity">
          <SectionTitle id="review-activity">O que aconteceu</SectionTitle>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-[14.5px]">
            <ActivityRow label="Notas criadas" value={stats.notes_created} />
            <ActivityRow label="Memórias registradas" value={stats.memories_created} />
            <ActivityRow label="Tarefas concluídas" value={stats.tasks_done} />
            <ActivityRow label="Decisões tomadas" value={stats.decisions_made} />
            <ActivityRow label="Decisões revisadas" value={stats.decisions_reviewed} />
            {stats.energy_avg !== null && (
              <>
                <dt className="text-text-2">Energia média</dt>
                <dd className="tabular text-right">{stats.energy_avg.toFixed(1).replace(".", ",")} de 5</dd>
              </>
            )}
          </dl>
          {stats.goals_achieved.length > 0 && <p className="mt-3 text-[14px]"><span className="text-text-2">Metas alcançadas:</span> {stats.goals_achieved.join(", ")}</p>}
          {stats.people_contacted.length > 0 && (
            <p className="mt-3 text-[14px] leading-relaxed">
              <span className="text-text-2">Contato com </span>
              {stats.people_contacted.map((p, i) => (
                <Fragment key={p.id}>
                  {i > 0 && ", "}
                  <Link to={`/pessoas/${p.id}`} className="hover:underline">
                    {p.name}
                  </Link>
                </Fragment>
              ))}
              {stats.people_contacted_count > stats.people_contacted.length && ` e mais ${stats.people_contacted_count - stats.people_contacted.length}`}
            </p>
          )}
        </Panel>
      </div>

      {!isPreview && !stats.has_activity && <p className="text-[14px] text-text-3">Nenhum registro neste período.</p>}

      {review.facts.length > 0 && (
        <details className="rounded-panel border border-line-soft px-4 py-2">
          <summary className="cursor-pointer text-[14px] text-text-2 py-1">Fontes que a IA recebeu ({review.facts.length})</summary>
          <ol className="flex flex-col gap-2 py-2">
            {review.facts.map((f) => (
              <li key={f.label} className="grid grid-cols-[36px_minmax(0,1fr)] gap-2 text-[13.5px]">
                <span className="font-mono text-[12px] text-gold-fg pt-0.5">{f.label}</span>
                <span className="text-text-2">
                  {f.text}
                  {f.href && (
                    <Link to={f.href} className="ml-1.5 inline-flex items-center gap-0.5 text-text hover:underline">
                      abrir <ExternalLink className="size-3" aria-hidden />
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Excluir esta revisão?"
        description="Os números e a reflexão deste período serão apagados. Seus registros não são afetados, e você pode criar a revisão de novo."
        confirmLabel="Excluir"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </article>
  );
}

function StatTile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-panel border border-line-soft bg-surface px-3.5 py-3">
      <p className="text-[12.5px] text-text-3">{label}</p>
      <p className="tabular text-[26px] font-semibold leading-tight mt-0.5">{value}</p>
      <p className="text-[12.5px] text-text-2">{detail}</p>
    </div>
  );
}

function ActivityRow({ label, value }: { label: string; value: number }) {
  return (
    <>
      <dt className="text-text-2">{label}</dt>
      <dd className={clsx("tabular text-right", !value && "text-text-3")}>{value}</dd>
    </>
  );
}

// -------------------------------------------------------------------- reflexão
function parseContent(content: string): { insights: { text: string; labels: string[] }[]; question: string | null } {
  const insights: { text: string; labels: string[] }[] = [];
  let question: string | null = null;
  for (const line of content.split("\n")) {
    const q = /^\*\*Para levar adiante:\*\*\s*(.+)$/.exec(line.trim());
    if (q) {
      question = q[1];
      continue;
    }
    const item = /^-\s+(.+)$/.exec(line.trim());
    if (!item) continue;
    const labels = [...item[1].matchAll(/\[(F\d+)\]/g)].map((m) => m[1]);
    insights.push({ text: item[1].replace(/\s*\[F\d+\]/g, "").trim(), labels });
  }
  return { insights, question };
}

function Reflection({ review, onRetry, retrying }: { review: Review; onRetry: () => void; retrying: boolean }) {
  if (review.status === "pending") {
    return (
      <Panel className="px-4 py-4 flex items-center gap-3">
        <Spinner label="" className="shrink-0" />
        <p className="text-[14.5px] text-text-2">A IA local está lendo o período e escrevendo a reflexão. No processador isso pode levar alguns minutos; pode sair desta tela.</p>
      </Panel>
    );
  }
  if (review.status !== "ready") {
    return (
      <div className="rounded-panel border border-dashed border-line px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14.5px] text-text-2">{review.error ?? "Sem reflexão para este período."}</p>
        {review.status === "failed" && (
          <Button size="sm" loading={retrying} onClick={onRetry} icon={<RefreshCw className="size-3.5" aria-hidden />}>
            Tentar de novo
          </Button>
        )}
      </div>
    );
  }
  const { insights, question } = parseContent(review.content);
  return (
    <Panel className="px-4 sm:px-5 py-4" aria-labelledby="review-reflection">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
        <h3 id="review-reflection" className="text-[17px] font-semibold">
          Reflexão
        </h3>
        <span className="text-[12.5px] text-text-3">interpretação da IA{review.model ? ` (${review.model})` : ""} · toque nas fontes para conferir</span>
      </div>
      <ul className="flex flex-col gap-2.5 list-disc pl-5 marker:text-text-3 text-[16px] leading-relaxed max-w-[68ch]">
        {insights.map((insight, i) => (
          <li key={i}>
            {insight.text}{" "}
            {insight.labels.map((label) => (
              <FactCitation key={label} fact={review.facts.find((f) => f.label === label)} label={label} />
            ))}
          </li>
        ))}
      </ul>
      {question && (
        <p className="mt-4 border-l-2 border-gold-fg/60 pl-3 text-[15.5px]">
          <span className="text-text-2">Para levar adiante: </span>
          {question}
        </p>
      )}
    </Panel>
  );
}

function FactCitation({ fact, label }: { fact?: ReviewFact; label: string }): ReactNode {
  if (!fact) return <span className="font-mono text-[11px] text-text-3 align-super">{label}</span>;
  return (
    <Popover.Root>
      <Popover.Trigger
        className="mx-0.5 inline-flex items-center rounded-[5px] border border-gold-fg/50 px-1 font-mono text-[11px] leading-[18px] text-gold-fg align-[1px] hover:bg-gold-soft"
        aria-label={`Fonte ${label}: ${fact.text}`}
      >
        {label}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={6} className="z-[60] max-w-xs rounded-ctl border border-line bg-surface p-3 text-[14px] shadow-float">
          <p className="catalog mb-1">Fonte {label}</p>
          <p>{fact.text}</p>
          {fact.href && (
            <Link to={fact.href} className="mt-2 inline-flex items-center gap-1 text-gold-fg hover:underline">
              Abrir registro <ExternalLink className="size-3.5" aria-hidden />
            </Link>
          )}
          <Popover.Arrow className="fill-[var(--line)]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
