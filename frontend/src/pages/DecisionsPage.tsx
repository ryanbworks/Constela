import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarClock, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { FormSheet } from "../components/GrowthForms";
import { LinkEditor } from "../components/LinkEditor";
import { ConfirmDialog, Sheet, useToast } from "../components/overlays";
import { Button, EmptyState, ErrorState, Field, Input, PageHeader, Panel, Skeleton, Spinner, Textarea } from "../components/ui";
import { api } from "../lib/api";
import { addToDay, formatDay, OUTCOME_LABELS, plural, todayISO } from "../lib/format";
import { useDebounced, useDecision, useDecisions, useInvalidateData } from "../lib/hooks";
import { RichText } from "../lib/richtext";
import type { Decision, DecisionSummary, OutcomeRating } from "../lib/types";

const REVIEW_PRESETS: { label: string; months: number }[] = [
  { label: "1 mês", months: 1 },
  { label: "3 meses", months: 3 },
  { label: "6 meses", months: 6 },
  { label: "1 ano", months: 12 },
];

const RATING_ORDER: OutcomeRating[] = ["better", "as_expected", "worse"];

export function DecisionsPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get("abrir");
  const [query, setQuery] = useState("");
  const q = useDebounced(query.trim(), 200);
  const { data, isLoading, error, refetch } = useDecisions(q ? { q } : {});
  const [creating, setCreating] = useState(false);
  const setOpen = (id: string | null) => setParams(id ? { abrir: id } : {}, { replace: true });

  const all = data ?? [];
  const due = all.filter((d) => d.due);
  const open = all.filter((d) => d.status === "open" && !d.due);
  const reviewed = all.filter((d) => d.status === "reviewed");

  return (
    <div className="max-w-[920px]">
      <PageHeader
        title="Decisões"
        subtitle="Registre o que decidiu, por quê e o que esperava. Na data marcada, compare com o que aconteceu: é assim que se separa decisão boa de resultado bom."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)} icon={<Plus className="size-4" aria-hidden />}>
            Nova decisão
          </Button>
        }
      />
      <div className="relative mb-5 max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-text-3" aria-hidden />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar nas decisões" aria-label="Buscar nas decisões" className="pl-9" />
      </div>

      {error && <ErrorState error={error} onRetry={() => refetch()} />}
      {isLoading && <Skeleton className="h-48" />}
      {data && !all.length && !q && (
        <EmptyState title="Nenhuma decisão registrada" action={<Button variant="primary" onClick={() => setCreating(true)}>Registrar uma decisão</Button>}>
          Vale para escolhas grandes e médias: mudar de emprego, comprar algo caro, encerrar um projeto. Escreva enquanto ainda lembra do que sabia e sentia, antes de saber como termina.
        </EmptyState>
      )}
      {data && !all.length && q && <p className="text-text-2 text-[15px]">Nenhuma decisão encontrada para “{q}”.</p>}

      <div className="flex flex-col gap-6">
        {due.length > 0 && (
          <DecisionGroup title="Hora de revisar" hint="Como foi? Compare com o que você esperava." items={due} onOpen={setOpen} highlight />
        )}
        {open.length > 0 && <DecisionGroup title="Em aberto" items={open} onOpen={setOpen} />}
        {reviewed.length > 0 && <DecisionGroup title="Revisadas" items={reviewed} onOpen={setOpen} />}
      </div>

      <DecisionForm open={creating} onOpenChange={setCreating} onSaved={(d) => setOpen(d.id)} />
      <DecisionSheet decisionId={openId} onClose={() => setOpen(null)} />
    </div>
  );
}

function DecisionGroup({ title, hint, items, onOpen, highlight }: { title: string; hint?: string; items: DecisionSummary[]; onOpen: (id: string) => void; highlight?: boolean }) {
  return (
    <section aria-label={title}>
      <h2 className="text-[17px] font-semibold">
        {title} <span className="tabular text-[14px] font-normal text-text-3">{items.length}</span>
      </h2>
      {hint && <p className="text-[14px] text-text-2 mt-0.5">{hint}</p>}
      <Panel as="div" className={clsx("mt-2 px-1 py-1", highlight && "border-gold-fg/60")}>
        <ul className="divide-y divide-line-soft">
          {items.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => onOpen(d.id)} className="w-full text-left flex items-center justify-between gap-3 px-3 py-3 rounded-ctl hover:bg-surface-2">
                <span className="min-w-0">
                  <span className="block truncate text-[15.5px]">{d.title}</span>
                  <span className="block text-[12.5px] text-text-3 tabular">decidida em {formatDay(d.decided_on)}</span>
                </span>
                <ReviewChip decision={d} />
              </button>
            </li>
          ))}
        </ul>
      </Panel>
    </section>
  );
}

function ReviewChip({ decision }: { decision: DecisionSummary }) {
  if (decision.status === "reviewed") {
    return <span className="shrink-0 text-[12.5px] text-text-2">{decision.outcome_rating ? OUTCOME_LABELS[decision.outcome_rating] : "Revisada"}</span>;
  }
  if (decision.days_until_review === null) return <span className="shrink-0 text-[12.5px] text-text-3">sem data de revisão</span>;
  const days = decision.days_until_review;
  const label = days === 0 ? "revisar hoje" : days < 0 ? `revisão há ${plural(-days, "dia", "dias")}` : `revisar em ${formatDay(decision.review_on, false)}`;
  return (
    <span className={clsx("shrink-0 inline-flex items-center gap-1 tabular text-[12.5px]", days <= 0 ? "text-gold-fg" : "text-text-3")}>
      <CalendarClock className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

// ------------------------------------------------------------------ formulário
function DecisionForm({ open, onOpenChange, decision, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; decision?: Decision; onSaved?: (d: Decision) => void }) {
  const [title, setTitle] = useState("");
  const [context, setContext] = useState("");
  const [options, setOptions] = useState("");
  const [choice, setChoice] = useState("");
  const [reasoning, setReasoning] = useState("");
  const [expected, setExpected] = useState("");
  const [decidedOn, setDecidedOn] = useState(todayISO());
  const [reviewOn, setReviewOn] = useState("");
  const invalidate = useInvalidateData();
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    setTitle(decision?.title ?? "");
    setContext(decision?.context ?? "");
    setOptions(decision?.options ?? "");
    setChoice(decision?.choice ?? "");
    setReasoning(decision?.reasoning ?? "");
    setExpected(decision?.expected ?? "");
    setDecidedOn(decision?.decided_on ?? todayISO());
    setReviewOn(decision ? (decision.review_on ?? "") : addToDay(todayISO(), { months: 3 }));
  }, [open, decision]);

  const save = useMutation({
    mutationFn: () => {
      const body = { title, context, options, choice, reasoning, expected, decided_on: decidedOn, review_on: reviewOn || null };
      return decision ? api.patch<Decision>(`/decisions/${decision.id}`, body) : api.post<Decision>("/decisions", body);
    },
    onSuccess: async (saved) => {
      await invalidate();
      onOpenChange(false);
      toast({ title: decision ? "Decisão salva" : "Decisão registrada", description: saved.review_on ? `Vamos perguntar como foi em ${formatDay(saved.review_on)}.` : undefined });
      onSaved?.(saved);
    },
  });

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={decision ? "Editar decisão" : "Nova decisão"}
      description="Escreva o que você sabe agora. Não precisa preencher tudo, mas o resultado esperado é o que mais ensina depois."
      onSubmit={() => save.mutate()}
      saving={save.isPending}
      disabled={!title.trim() || !decidedOn}
      error={save.error}
      submitLabel={decision ? "Salvar" : "Registrar decisão"}
    >
      <Field label="Decisão">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Aceitar a proposta da empresa X" maxLength={300} autoFocus />}</Field>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="decision-context" className="text-[13.5px] font-medium text-text-2">
          Contexto
        </label>
        <LinkEditor id="decision-context" value={context} onChange={setContext} rows={3} placeholder="O que estava acontecendo? Quem estava envolvido ([[Nome]])?" />
      </div>
      <Field label="Opções consideradas">{(id) => <Textarea id={id} value={options} onChange={(e) => setOptions(e.target.value)} rows={2} placeholder="Inclusive a de não fazer nada." />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="O que escolheu">{(id) => <Textarea id={id} value={choice} onChange={(e) => setChoice(e.target.value)} rows={2} />}</Field>
        <Field label="Por quê">{(id) => <Textarea id={id} value={reasoning} onChange={(e) => setReasoning(e.target.value)} rows={2} />}</Field>
      </div>
      <Field label="O que você espera que aconteça?" hint="Seja concreto: o que, em quanto tempo, como vai saber.">
        {(id) => <Textarea id={id} value={expected} onChange={(e) => setExpected(e.target.value)} rows={2} placeholder="Ex.: Em 6 meses estar liderando um time, trabalhando no máximo 45 h por semana." />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Decidida em">{(id) => <Input id={id} type="date" value={decidedOn} max={todayISO()} onChange={(e) => setDecidedOn(e.target.value)} className="tabular" />}</Field>
        <Field label="Revisar em">{(id) => <Input id={id} type="date" value={reviewOn} min={decidedOn} onChange={(e) => setReviewOn(e.target.value)} className="tabular" />}</Field>
      </div>
      <div className="flex flex-wrap gap-1.5 -mt-2" role="group" aria-label="Atalhos para a data de revisão">
        {REVIEW_PRESETS.map((p) => {
          const value = addToDay(decidedOn || todayISO(), { months: p.months });
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => setReviewOn(value)}
              aria-pressed={reviewOn === value}
              className={clsx("rounded-full border px-3 h-8 text-[13px]", reviewOn === value ? "border-gold-fg bg-gold-soft text-gold-fg" : "border-line text-text-2 hover:text-text")}
            >
              {p.label}
            </button>
          );
        })}
        <button type="button" onClick={() => setReviewOn("")} aria-pressed={!reviewOn} className={clsx("rounded-full border px-3 h-8 text-[13px]", !reviewOn ? "border-gold-fg bg-gold-soft text-gold-fg" : "border-line text-text-2 hover:text-text")}>
          Sem data
        </button>
      </div>
    </FormSheet>
  );
}

// ---------------------------------------------------------------------- ficha
function DecisionSheet({ decisionId, onClose }: { decisionId: string | null; onClose: () => void }) {
  const { data: decision, isLoading, error } = useDecision(decisionId);
  const [editing, setEditing] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const invalidate = useInvalidateData();
  const toast = useToast();
  useEffect(() => setReviewing(false), [decisionId]);

  const reopen = useMutation({ mutationFn: () => api.post(`/decisions/${decisionId}/reopen`), onSuccess: () => invalidate() });
  const remove = useMutation({
    mutationFn: () => api.delete(`/decisions/${decisionId}`),
    onSuccess: async () => {
      setConfirmDelete(false);
      onClose();
      await invalidate();
      toast({ title: "Decisão excluída" });
    },
  });

  const sections: { title: string; text: string }[] = decision
    ? [
        { title: "Contexto", text: decision.context },
        { title: "Opções consideradas", text: decision.options },
        { title: "Escolha", text: decision.choice },
        { title: "Por quê", text: decision.reasoning },
        { title: "O que esperava", text: decision.expected },
      ].filter((s) => s.text.trim())
    : [];

  return (
    <>
      <Sheet open={Boolean(decisionId) && !editing} onOpenChange={(o) => !o && onClose()} title={decision?.title ?? "Decisão"} size="lg">
        {error && <ErrorState error={error} />}
        {isLoading && <Spinner />}
        {decision && (
          <div className="flex flex-col gap-5">
            <p className="text-[14px] text-text-2 tabular">
              Decidida em {formatDay(decision.decided_on)}
              {decision.status === "open" && decision.review_on && <> · revisar em {formatDay(decision.review_on)}</>}
              {decision.status === "reviewed" && decision.reviewed_at && <> · revisada em {formatDay(decision.reviewed_at.slice(0, 10))}</>}
            </p>

            {decision.status === "open" && (decision.due || reviewing) && <ReviewForm decision={decision} onDone={() => setReviewing(false)} />}

            {decision.status === "reviewed" && (
              <section aria-label="Resultado" className="rounded-panel border border-line bg-surface-2 p-4 flex flex-col gap-2">
                <p className="catalog">Como foi</p>
                {decision.outcome_rating && <p className="text-[16px] font-semibold">{OUTCOME_LABELS[decision.outcome_rating]}</p>}
                {decision.outcome && <RichText text={decision.outcome} targets={decision.link_targets} onNavigate={onClose} />}
                {decision.lesson && (
                  <div>
                    <p className="catalog mt-1 mb-0.5">Aprendizado</p>
                    <RichText text={decision.lesson} targets={decision.link_targets} onNavigate={onClose} />
                  </div>
                )}
              </section>
            )}

            {sections.map((s) => (
              <div key={s.title}>
                <h3 className="catalog mb-1">{s.title}</h3>
                <RichText text={s.text} targets={decision.link_targets} onNavigate={onClose} />
              </div>
            ))}
            {!sections.length && <p className="text-[14.5px] text-text-3">Sem detalhes registrados.</p>}
            {decision.missing_links.length > 0 && (
              <p className="text-[13px] text-text-3">Citados sem cadastro: {decision.missing_links.join(", ")}</p>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t border-line-soft">
              <Button size="sm" onClick={() => setEditing(true)} icon={<Pencil className="size-3.5" aria-hidden />}>
                Editar
              </Button>
              {decision.status === "open" && !decision.due && !reviewing && (
                <Button size="sm" variant="ghost" onClick={() => setReviewing(true)}>
                  Revisar agora
                </Button>
              )}
              {decision.status === "reviewed" && (
                <Button size="sm" variant="ghost" loading={reopen.isPending} onClick={() => reopen.mutate()} icon={<RotateCcw className="size-3.5" aria-hidden />}>
                  Reabrir
                </Button>
              )}
              <Button size="sm" variant="ghost" className="ml-auto text-danger" onClick={() => setConfirmDelete(true)} icon={<Trash2 className="size-3.5" aria-hidden />}>
                Excluir
              </Button>
            </div>
          </div>
        )}
      </Sheet>
      {decision && <DecisionForm open={editing} onOpenChange={setEditing} decision={decision} />}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Excluir esta decisão?"
        description="A decisão, o resultado e o aprendizado serão apagados."
        confirmLabel="Excluir"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

function ReviewForm({ decision, onDone }: { decision: Decision; onDone: () => void }) {
  const [rating, setRating] = useState<OutcomeRating | null>(decision.outcome_rating);
  const [outcome, setOutcome] = useState(decision.outcome);
  const [lesson, setLesson] = useState(decision.lesson);
  const invalidate = useInvalidateData();
  const toast = useToast();
  const save = useMutation({
    mutationFn: () => api.post<Decision>(`/decisions/${decision.id}/review`, { outcome_rating: rating, outcome, lesson }),
    onSuccess: async () => {
      await invalidate();
      onDone();
      toast({ title: "Revisão registrada" });
    },
  });

  return (
    <section aria-label="Como foi?" className="rounded-panel border border-gold-fg/60 bg-gold-soft p-4 flex flex-col gap-3">
      <div>
        <p className="text-[16px] font-semibold">Como foi?</p>
        {decision.expected && (
          <p className="text-[14px] text-text-2 mt-0.5">
            Você esperava: <span className="text-text">{decision.expected}</span>
          </p>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Resultado comparado ao esperado">
        {RATING_ORDER.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={rating === r}
            onClick={() => setRating(r)}
            className={clsx("rounded-ctl border px-2 py-2.5 text-[13.5px] leading-tight", rating === r ? "border-gold-fg bg-surface text-text font-medium" : "border-line text-text-2 hover:text-text bg-surface/60")}
          >
            {OUTCOME_LABELS[r]}
          </button>
        ))}
      </div>
      <Field label="O que aconteceu">{(id) => <Textarea id={id} value={outcome} onChange={(e) => setOutcome(e.target.value)} rows={2} />}</Field>
      <Field label="O que você aprendeu" hint="Separe sorte de julgamento: com o que sabia na época, decidiria igual?">
        {(id) => <Textarea id={id} value={lesson} onChange={(e) => setLesson(e.target.value)} rows={2} />}
      </Field>
      {save.error && <p className="text-danger text-[14px]" role="alert">{save.error.message}</p>}
      <div className="flex justify-end">
        <Button variant="primary" disabled={!rating} loading={save.isPending} onClick={() => save.mutate()}>
          Registrar revisão
        </Button>
      </div>
    </section>
  );
}
