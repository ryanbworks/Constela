import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { Archive, Clock, Layers, Play, Plus, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CardFormSheet, CardGenerateSheet, CardList } from "../components/Flashcards";
import { FocusPanel, useTimerActions } from "../components/FocusTimer";
import { PlanSheet, WeekBlocks } from "../components/StudyPlanner";
import { ConfirmDialog, Sheet, useToast } from "../components/overlays";
import { Button, EmptyState, ErrorState, Field, IconButton, Input, PageHeader, Panel, Select, Skeleton, Spinner, Textarea } from "../components/ui";
import { api } from "../lib/api";
import { addToDay, formatDay, plural, todayISO } from "../lib/format";
import { useGoals, useInvalidateData, useStudySummary, useStudyTimer, useSubject } from "../lib/hooks";
import type { StudySession, Subject } from "../lib/types";

const WEEKDAYS = ["S", "T", "Q", "Q", "S", "S", "D"];
const SOURCE_LABELS: Record<StudySession["source"], string> = { timer: "timer", chat: "chat", manual: "registro", calendar: "agenda" };

function minutesLabel(total: number): string {
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/** Estudos: o timer de foco, as matérias com a meta da semana e o que já foi estudado. */
export function StudyPage() {
  const { data, isLoading, error, refetch } = useStudySummary();
  const { data: timer } = useStudyTimer();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [logging, setLogging] = useState(false);
  const [finished, setFinished] = useState<StudySession | null>(null);
  const [cardForm, setCardForm] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [planning, setPlanning] = useState(false);
  const openId = params.get("materia");
  const setOpen = (id: string | null) => setParams(id ? { materia: id } : {}, { replace: true });

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) {
    return (
      <div className="flex max-w-[1180px] flex-col gap-6" aria-busy="true">
        <Skeleton className="h-14 w-64" />
        <Skeleton className="h-56" />
      </div>
    );
  }

  const subjects = data.subjects;
  const autoClosed = timer?.auto_closed ?? null;

  return (
    <div className="@container flex max-w-[1180px] flex-col gap-6">
      <PageHeader
        title="Estudos"
        subtitle={
          <span className="[font-variant-numeric:tabular-nums]">
            {minutesLabel(data.total_minutes)}
            {data.target_minutes > 0 && ` de ${minutesLabel(data.target_minutes)}`} nesta semana
            {data.streak > 0 && ` · ${plural(data.streak, "dia seguido", "dias seguidos")}`}
          </span>
        }
        actions={
          <>
            {subjects.length > 0 && (
              <Button onClick={() => setLogging(true)} icon={<Clock className="size-4" aria-hidden />}>
                Registrar tempo
              </Button>
            )}
            {subjects.length > 0 && (
              <Button onClick={() => setCreating(true)} icon={<Plus className="size-4" aria-hidden />}>
                Nova matéria
              </Button>
            )}
          </>
        }
      />

      {autoClosed && <AutoClosedNotice session={autoClosed} />}

      {subjects.length === 0 ? (
        <EmptyState title="Comece pela primeira matéria" action={<Button variant="primary" onClick={() => setCreating(true)} icon={<Plus className="size-4" aria-hidden />}>Nova matéria</Button>}>
          Uma matéria é qualquer coisa que você quer aprender: Inglês, Cálculo, Violão. Dê uma meta de minutos por semana e use o timer quando for estudar. Você também pode só contar no chat: “estudei 40 min de inglês”.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 @4xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-6">
            <Panel className="px-4 sm:px-5 py-5" aria-labelledby="focus-title">
              <h2 id="focus-title" className="sr-only">Foco</h2>
              <FocusPanel subjects={subjects} onFinished={setFinished} />
              {finished && <FinishedNote session={finished} onDone={() => setFinished(null)} />}
            </Panel>

            <Panel className="px-4 sm:px-5 pt-4 pb-2" aria-labelledby="subjects-title">
              <h2 id="subjects-title" className="text-[17px] font-semibold mb-1">Matérias</h2>
              <ul>
                {subjects.map((s) => (
                  <SubjectRow key={s.id} subject={s} running={timer?.active?.subject.id === s.id} onOpen={() => setOpen(s.id)} />
                ))}
              </ul>
            </Panel>
          </div>

          <div className="flex flex-col gap-6">
          <Panel className="px-4 sm:px-5 py-4" aria-labelledby="cards-title">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="cards-title" className="text-[17px] font-semibold">Flashcards</h2>
              <span className="tabular text-[12.5px] text-text-3">{plural(subjects.reduce((n, s) => n + s.cards_total, 0), "card", "cards")}</span>
            </div>
            <p className="mt-1 text-[15px] text-text-2">
              {data.cards_due ? (
                <><span className="tabular text-text">{data.cards_due}</span> para revisar hoje.</>
              ) : (
                "Nenhum card para revisar hoje."
              )}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {data.cards_due > 0 && (
                <Link to="/estudos/revisar" className="inline-flex h-10 items-center gap-2 rounded-ctl border border-line bg-surface-2 px-4 text-[15px] hover:bg-surface-3">
                  <Layers className="size-4" aria-hidden /> Revisar agora
                </Link>
              )}
              <Button variant="ghost" onClick={() => setCardForm(true)} icon={<Plus className="size-4" aria-hidden />}>Novo card</Button>
              <Button variant="ghost" onClick={() => setGenerating(true)} icon={<Sparkles className="size-4" aria-hidden />}>Criar com a IA</Button>
            </div>
          </Panel>

          <Panel className="px-4 sm:px-5 py-4" aria-labelledby="week-title">
            <h2 id="week-title" className="text-[17px] font-semibold">Semana</h2>
            <p className="tabular text-[13px] text-text-3 mt-0.5">
              {formatDay(data.week_start, false)} a {formatDay(data.week_end, false)}
            </p>
            <WeekStrip start={data.week_start} studied={data.days_studied} />
            <div className="mt-5">
              <WeekBlocks onPlan={() => setPlanning(true)} />
            </div>
            <h3 className="catalog mt-5 mb-1">Hoje</h3>
            {data.today.length === 0 ? (
              <p className="py-2 text-[14.5px] text-text-2">Nada estudado hoje ainda.</p>
            ) : (
              <ul>
                {data.today.map((s) => (
                  <li key={s.id} className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-baseline gap-3 py-2.5 border-b border-line-soft last:border-0">
                    <span className="tabular text-[13px] text-text-3">{timeOf(s.started_at)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px]">{s.subject.name}</span>
                      <span className="block text-[13px] text-text-3">
                        {s.running ? "em andamento" : SOURCE_LABELS[s.source]}
                        {s.focus ? ` · foco ${s.focus}/5` : ""}
                        {s.notes ? ` · ${s.notes}` : ""}
                      </span>
                    </span>
                    <span className={clsx("tabular text-[13.5px]", s.running && "text-gold-fg")}>{s.running ? "agora" : minutesLabel(s.minutes)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          </div>
        </div>
      )}

      <SubjectSheet open={creating} onClose={() => setCreating(false)} />
      <SubjectDetailSheet subjectId={openId} subjects={subjects} onClose={() => setOpen(null)} />
      {cardForm && <CardFormSheet subjects={subjects} onClose={() => setCardForm(false)} />}
      {generating && <CardGenerateSheet subjects={subjects} onClose={() => setGenerating(false)} />}
      {planning && <PlanSheet onClose={() => setPlanning(false)} />}
      {logging && <LogTimeSheet subjects={subjects} onClose={() => setLogging(false)} />}
    </div>
  );
}

// ------------------------------------------------------------------ partes
function SubjectRow({ subject: s, running, onOpen }: { subject: Subject; running: boolean; onOpen: () => void }) {
  const { start } = useTimerActions();
  const ratio = s.weekly_target_minutes ? Math.min(s.week_minutes / s.weekly_target_minutes, 1) : 0;
  const met = s.weekly_target_minutes > 0 && s.week_minutes >= s.weekly_target_minutes;
  const exam = s.exam_date ? Math.round((new Date(`${s.exam_date}T00:00:00`).getTime() - new Date(`${todayISO()}T00:00:00`).getTime()) / 86_400_000) : null;
  return (
    <li className="flex items-center gap-3 py-3 border-b border-line-soft last:border-0">
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 overflow-hidden text-left group">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate text-[15.5px] font-medium group-hover:underline">{s.name}</span>
          <span className={clsx("tabular shrink-0 text-[13px]", met ? "text-gold-fg" : "text-text-2")}>
            {s.week_minutes}
            {s.weekly_target_minutes > 0 && ` / ${s.weekly_target_minutes}`} min
          </span>
        </span>
        {s.weekly_target_minutes > 0 && (
          <span className="mt-1.5 block h-1 rounded-full bg-line-soft overflow-hidden" aria-hidden>
            <span className={clsx("block h-full rounded-full", met ? "bg-gold" : "bg-text-2")} style={{ width: `${ratio * 100}%` }} />
          </span>
        )}
        <span className="mt-1 block truncate text-[13px] text-text-3">
          {[
            met ? "meta da semana cumprida" : s.weekly_target_minutes ? `faltam ${minutesLabel(s.remaining_minutes)}` : "sem meta semanal",
            exam !== null && exam >= 0 && (exam === 0 ? "prova hoje" : `prova em ${plural(exam, "dia", "dias")}`),
            s.cards_total > 0 && (s.cards_due ? `${s.cards_due} ${s.cards_due === 1 ? "card" : "cards"} hoje` : plural(s.cards_total, "card", "cards")),
            s.last_studied && `último estudo ${formatDay(s.last_studied, false)}`,
          ].filter(Boolean).join(" · ")}
        </span>
      </button>
      {running ? (
        <span className="grid size-10 shrink-0 place-items-center" title="Timer rodando">
          <span className="size-2 rounded-full bg-gold animate-pulse motion-reduce:animate-none" aria-hidden />
          <span className="sr-only">Timer rodando</span>
        </span>
      ) : (
        <IconButton label={`Começar ${s.name}`} variant="ghost" loading={start.isPending} onClick={() => start.mutate(s.id)}>
          <Play className="size-4" aria-hidden />
        </IconButton>
      )}
    </li>
  );
}

function WeekStrip({ start, studied }: { start: string; studied: string[] }) {
  const days = Array.from({ length: 7 }, (_, i) => addToDay(start, { days: i }));
  const today = todayISO();
  return (
    <ol className="mt-3 grid grid-cols-7 gap-1" aria-label="Dias com estudo nesta semana">
      {days.map((day, i) => {
        const done = studied.includes(day);
        return (
          <li key={day} className="flex flex-col items-center gap-1.5" aria-label={`${formatDay(day, false)}: ${done ? "estudou" : day > today ? "ainda não chegou" : "sem estudo"}`}>
            <span className={clsx("catalog !text-[10.5px]", day === today && "!text-text")}>{WEEKDAYS[i]}</span>
            <span
              aria-hidden
              className={clsx(
                "size-2.5 rounded-full",
                done ? "bg-star" : day > today ? "border border-dashed border-line" : "border border-text-3",
              )}
            />
          </li>
        );
      })}
    </ol>
  );
}

function FinishedNote({ session, onDone }: { session: StudySession; onDone: () => void }) {
  const invalidate = useInvalidateData();
  const rate = useMutation({
    mutationFn: (focus: number) => api.patch(`/study/sessions/${session.id}`, { focus }),
    onSuccess: async () => {
      await invalidate();
      onDone();
    },
  });
  return (
    <div className="mt-4 rounded-ctl border border-line-soft px-3 py-3" role="status">
      <p className="text-[15px]">
        Salvei <span className="tabular">{minutesLabel(session.minutes)}</span> de {session.subject.name}. Como foi a concentração?
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <Button key={n} size="sm" variant="secondary" className="tabular w-10 justify-center" disabled={rate.isPending} onClick={() => rate.mutate(n)} aria-label={`Concentração ${n} de 5`}>
            {n}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={onDone}>Pular</Button>
      </div>
    </div>
  );
}

function AutoClosedNotice({ session }: { session: StudySession }) {
  const [minutes, setMinutes] = useState(String(session.minutes));
  const [saved, setSaved] = useState(false);
  const invalidate = useInvalidateData();
  const fix = useMutation({
    mutationFn: () => api.patch(`/study/sessions/${session.id}`, { minutes: Number(minutes) }),
    onSuccess: async () => {
      setSaved(true);
      await invalidate();
    },
  });
  if (saved) return null;
  return (
    <div role="alert" className="rounded-panel border border-dashed border-gold-fg/70 bg-gold-soft px-4 py-3">
      <p className="text-[15px]">
        O timer de {session.subject.name} ficou aberto por mais de 4 horas e foi encerrado. Quanto tempo você estudou de verdade?
      </p>
      <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); fix.mutate(); }}>
        <Input type="number" min={1} max={720} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="Minutos estudados" className="!w-28 tabular" />
        <span className="text-[14px] text-text-2">min</span>
        <Button type="submit" size="sm" loading={fix.isPending}>Corrigir</Button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- formulários
function SubjectSheet({ open, onClose, subject }: { open: boolean; onClose: () => void; subject?: Subject }) {
  const { data: goals = [] } = useGoals({ status: "active" });
  const invalidate = useInvalidateData();
  const toast = useToast();
  const [form, setForm] = useState(() => ({
    name: subject?.name ?? "",
    description: subject?.description ?? "",
    hours: subject ? String(Math.round((subject.weekly_target_minutes / 60) * 10) / 10) : "",
    exam_date: subject?.exam_date ?? "",
    goal_id: subject?.goal?.id ?? "",
  }));
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name,
        description: form.description,
        weekly_target_minutes: Math.round(Number(form.hours.replace(",", ".") || 0) * 60),
        exam_date: form.exam_date || null,
        goal_id: form.goal_id || null,
      };
      return subject ? api.patch(`/subjects/${subject.id}`, body) : api.post("/subjects", body);
    },
    onSuccess: async () => {
      await invalidate();
      toast({ title: subject ? "Matéria salva" : "Matéria criada" });
      onClose();
    },
  });
  const set = (field: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: e.target.value }));
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={subject ? "Editar matéria" : "Nova matéria"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!form.name.trim()} loading={save.isPending} onClick={() => save.mutate()}>
            {subject ? "Salvar" : "Criar matéria"}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (form.name.trim()) save.mutate(); }}>
        <Field label="Nome">{(id) => <Input id={id} value={form.name} onChange={set("name")} placeholder="Inglês, Cálculo, Violão…" maxLength={200} autoFocus />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Meta por semana (horas)" hint="Deixe vazio para estudar sem meta.">
            {(id) => <Input id={id} inputMode="decimal" value={form.hours} onChange={set("hours")} placeholder="3" className="tabular" />}
          </Field>
          <Field label="Data da prova (opcional)">{(id) => <Input id={id} type="date" value={form.exam_date} onChange={set("exam_date")} className="tabular" />}</Field>
        </div>
        {goals.length > 0 && (
          <Field label="Meta ligada (opcional)">
            {(id) => (
              <Select id={id} value={form.goal_id} onChange={set("goal_id")}>
                <option value="">Nenhuma</option>
                {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Select>
            )}
          </Field>
        )}
        <Field label="Anotações (opcional)" hint="Material, objetivo, o que cai na prova. Aceita [[links]].">
          {(id) => <Textarea id={id} rows={3} value={form.description} onChange={set("description")} />}
        </Field>
        {save.error && <p role="alert" className="text-[13.5px] text-danger">{save.error.message}</p>}
      </form>
    </Sheet>
  );
}

function SubjectDetailSheet({ subjectId, subjects, onClose }: { subjectId: string | null; subjects: Subject[]; onClose: () => void }) {
  const { data: subject, isLoading, error } = useSubject(subjectId);
  const [editing, setEditing] = useState(false);
  const [cardForm, setCardForm] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const invalidate = useInvalidateData();
  const toast = useToast();
  const archive = useMutation({
    mutationFn: () => api.patch(`/subjects/${subjectId}`, { archived: !subject?.archived }),
    onSuccess: async () => {
      await invalidate();
      toast({ title: subject?.archived ? "Matéria reativada" : "Matéria arquivada" });
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/subjects/${subjectId}`),
    onSuccess: async () => {
      setConfirmDelete(false);
      onClose();
      await invalidate();
      toast({ title: "Matéria excluída" });
    },
  });
  const removeSession = useMutation({ mutationFn: (id: string) => api.delete(`/study/sessions/${id}`), onSuccess: () => invalidate() });

  return (
    <>
      <Sheet
        open={Boolean(subjectId) && !editing && !cardForm && !generating}
        onOpenChange={(o) => !o && onClose()}
        title={subject?.name ?? "Matéria"}
        size="lg"
        footer={
          subject && (
            <>
              <Button variant="danger" onClick={() => setConfirmDelete(true)} icon={<Trash2 className="size-4" aria-hidden />}>Excluir</Button>
              <Button variant="ghost" loading={archive.isPending} onClick={() => archive.mutate()} icon={<Archive className="size-4" aria-hidden />}>
                {subject.archived ? "Reativar" : "Arquivar"}
              </Button>
              <Button onClick={() => setEditing(true)}>Editar</Button>
            </>
          )
        }
      >
        {error && <ErrorState error={error} />}
        {isLoading && <Spinner />}
        {subject && (
          <div className="flex flex-col gap-5">
            <dl className="grid grid-cols-3 gap-3">
              {[
                ["Nesta semana", minutesLabel(subject.week_minutes)],
                ["Meta", subject.weekly_target_minutes ? minutesLabel(subject.weekly_target_minutes) : "sem meta"],
                ["No total", minutesLabel(subject.total_minutes)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="catalog">{label}</dt>
                  <dd className="tabular text-[17px] mt-0.5">{value}</dd>
                </div>
              ))}
            </dl>
            {(subject.exam_date || subject.goal) && (
              <p className="text-[14.5px] text-text-2">
                {subject.exam_date && <span className="tabular">Prova em {formatDay(subject.exam_date)}</span>}
                {subject.exam_date && subject.goal && " · "}
                {subject.goal && (
                  <>Meta: <Link to={subject.goal.href} onClick={onClose} className="text-text hover:underline">{subject.goal.name}</Link></>
                )}
              </p>
            )}
            {subject.description && <p className="text-[15.5px] leading-relaxed whitespace-pre-wrap">{subject.description}</p>}
            <div>
              <h3 className="catalog mb-1">Sessões</h3>
              {subject.sessions.length === 0 ? (
                <p className="text-[14px] text-text-3">Nenhuma sessão ainda. Use o timer ou conte no chat: “estudei 30 min de {subject.name.toLowerCase()}”.</p>
              ) : (
                <ul>
                  {subject.sessions.map((s) => (
                    <li key={s.id} className="group grid grid-cols-[64px_minmax(0,1fr)_auto_auto] items-center gap-3 py-2 border-b border-line-soft last:border-0">
                      <span className="tabular text-[13px] text-text-3">{formatDay(s.started_at.slice(0, 10), false)}</span>
                      <span className="min-w-0 truncate text-[14px] text-text-2">
                        {s.running ? "em andamento" : SOURCE_LABELS[s.source]}
                        {s.auto_closed && " · conferir"}
                        {s.focus ? ` · foco ${s.focus}/5` : ""}
                        {s.notes ? ` · ${s.notes}` : ""}
                      </span>
                      <span className="tabular text-[14px]">{s.running ? "…" : minutesLabel(s.minutes)}</span>
                      {!s.running ? (
                        <IconButton
                          label={`Excluir sessão de ${formatDay(s.started_at.slice(0, 10), false)}`}
                          size="sm"
                          className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                          onClick={() => removeSession.mutate(s.id)}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </IconButton>
                      ) : <span />}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <h3 className="catalog">Flashcards</h3>
                <div className="flex flex-wrap gap-1">
                  {subject.cards_due > 0 && (
                    <Link to={`/estudos/revisar?materia=${subject.id}`} onClick={onClose} className="inline-flex h-8 items-center gap-1.5 rounded-ctl px-3 text-[13.5px] text-text-2 hover:bg-surface-2 hover:text-text">
                      <Layers className="size-3.5" aria-hidden /> Revisar {subject.cards_due}
                    </Link>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setCardForm(true)} icon={<Plus className="size-3.5" aria-hidden />}>Card</Button>
                  <Button size="sm" variant="ghost" onClick={() => setGenerating(true)} icon={<Sparkles className="size-3.5" aria-hidden />}>Criar com a IA</Button>
                </div>
              </div>
              <CardList subjectId={subject.id} />
            </div>
            {subject.backlinks.length > 0 && (
              <div>
                <h3 className="catalog mb-1">Mencionada em</h3>
                <ul className="flex flex-col gap-1">
                  {subject.backlinks.map((b) => (
                    <li key={`${b.source_type}-${b.id}`}>
                      <Link to={b.href} onClick={onClose} className="text-[14.5px] hover:underline">{b.title}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Sheet>
      {editing && subject && <SubjectSheet open subject={subject} onClose={() => setEditing(false)} />}
      {cardForm && subject && <CardFormSheet subjects={subjects} subjectId={subject.id} onClose={() => setCardForm(false)} />}
      {generating && subject && <CardGenerateSheet subjects={subjects} subjectId={subject.id} onClose={() => setGenerating(false)} />}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Excluir esta matéria?"
        description="As sessões de estudo dela também serão apagadas. Para guardar o histórico, prefira arquivar."
        confirmLabel="Excluir"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

function LogTimeSheet({ subjects, onClose }: { subjects: Subject[]; onClose: () => void }) {
  const [form, setForm] = useState({ subject_id: subjects[0]?.id ?? "", minutes: "", day: todayISO(), notes: "" });
  const invalidate = useInvalidateData();
  const toast = useToast();
  const save = useMutation({
    mutationFn: () => api.post("/study/sessions", { subject_id: form.subject_id, minutes: Number(form.minutes), day: form.day, notes: form.notes }),
    onSuccess: async () => {
      await invalidate();
      toast({ title: "Tempo registrado" });
      onClose();
    },
  });
  const set = (field: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const valid = form.subject_id && Number(form.minutes) >= 1;
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title="Registrar tempo de estudo"
      description="Para quando você estudou sem o timer."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!valid} loading={save.isPending} onClick={() => save.mutate()}>Registrar</Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(); }}>
        <Field label="Matéria">
          {(id) => (
            <Select id={id} value={form.subject_id} onChange={set("subject_id")}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          )}
        </Field>
        <div className="grid gap-4 grid-cols-2">
          <Field label="Minutos">{(id) => <Input id={id} type="number" min={1} max={720} value={form.minutes} onChange={set("minutes")} className="tabular" autoFocus />}</Field>
          <Field label="Dia">{(id) => <Input id={id} type="date" max={todayISO()} value={form.day} onChange={set("day")} className="tabular" />}</Field>
        </div>
        <Field label="O que estudou (opcional)">{(id) => <Input id={id} value={form.notes} onChange={set("notes")} maxLength={2000} />}</Field>
        {save.error && <p role="alert" className="text-[13.5px] text-danger">{save.error.message}</p>}
      </form>
    </Sheet>
  );
}
