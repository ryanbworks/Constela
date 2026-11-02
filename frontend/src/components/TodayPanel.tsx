import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { Cake, Check, ChevronRight, History, NotebookPen, Pin } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { NOTE_KIND_LABELS, daysUntilLabel, formatDay, formatPeriod, plural, todayISO } from "../lib/format";
import { useCalendarEvents, useGoogleStatus, useInboxCount, useInvalidateData, useStudyBlocks, useStudySummary } from "../lib/hooks";
import type { CalendarEvent, Habit, StudyBlock, StudySummary, Task, TodayPanel as TodayData } from "../lib/types";
import { Panel } from "./ui";

/**
 * Hoje, como uma efeméride: tudo que pede atenção numa lista só, cada linha com sua etiqueta
 * de catálogo numa coluna fixa (aniversário, prazo, hábito, decisão, revisar…). O diário fecha
 * a lista. Nada aparece duas vezes no painel.
 */
export function TodayPanel({ data, conflicts, pending, className }: { data: TodayData; conflicts: number; pending: number; className?: string }) {
  const { data: inbox } = useInboxCount();
  const openInbox = inbox?.open ?? 0;
  const { data: study } = useStudySummary();
  const { data: blocks } = useStudyBlocks();
  const { data: google } = useGoogleStatus();
  const { data: calendar } = useCalendarEvents(Boolean(google?.connected));
  const build = data.habits.filter((h) => h.kind !== "avoid");
  const avoiding = data.habits.filter((h) => h.kind === "avoid");
  const habits = build.filter((h) => (h.cadence === "daily" ? !h.done_today : h.period_done < h.period_target));
  const doneHabits = build.length - habits.length;
  const review = conflicts + pending;

  const entries: ReactNode[] = [
    agendaEntry(calendar?.events),
    ...data.birthdays.map((b) => (
      <Entry key={`b-${b.person.id}`} label="Parabéns" href={`/pessoas/${b.person.id}`} trailing={daysUntilLabel(b.days_until)} accent={b.days_until === 0}>
        <span className="inline-flex items-center gap-1.5">
          {b.days_until === 0 && <Cake className="size-4 text-gold-fg shrink-0" aria-hidden />}
          <span className="truncate">{b.person.name}</span>
        </span>
        {b.turning && <Meta>faz {b.turning} anos</Meta>}
      </Entry>
    )),
    ...data.tasks_due.map((t) => <TaskEntry key={`t-${t.id}`} task={t} />),
    ...habits.map((h) => <HabitEntry key={`h-${h.id}`} habit={h} />),
    // Evitar: incentivo, não cobrança. Mostra os dias sem; depois de uma recaída, só o recomeço.
    ...avoiding.map((h) => (
      <Entry key={`a-${h.id}`} label="Evitar" href="/metas" trailing={h.done_today ? `${h.streak} d` : undefined}>
        <span className="truncate">{h.done_today ? `${h.streak} ${h.streak === 1 ? "dia" : "dias"} sem ${h.name}` : `Recomeçando sem ${h.name}`}</span>
        <Meta>{h.done_today ? "segue firme" : "recaída hoje, amanhã conta de novo"}</Meta>
      </Entry>
    )),
    studyEntry(study, blocks),
    study && study.cards_due > 0 && (
      <Entry key="cards" label="Cards" href="/estudos/revisar" trailing={String(study.cards_due)}>
        <span>{study.cards_due === 1 ? "1 flashcard para revisar" : `${study.cards_due} flashcards para revisar`}</span>
        <Meta>repetição espaçada</Meta>
      </Entry>
    ),
    ...data.decisions_due.map((d) => (
      <Entry key={`d-${d.id}`} label="Decisão" href={`/decisoes?abrir=${d.id}`}>
        <span className="truncate">{d.title}</span>
        <Meta>como foi? · decidida em {formatDay(d.decided_on, false)}</Meta>
      </Entry>
    )),
    review > 0 && (
      <Entry key="review" label="Revisar" href="/revisar">
        <span>
          {[
            conflicts > 0 && plural(conflicts, "informação contraditória", "informações contraditórias"),
            pending > 0 && plural(pending, "interpretação da IA", "interpretações da IA"),
          ].filter(Boolean).join(" e ")}
        </span>
        <Meta>esperando sua decisão</Meta>
      </Entry>
    ),
    openInbox > 0 && (
      <Entry key="inbox" label="Entrada" href="/caixa-de-entrada">
        <span>{openInbox === 1 ? "1 item na caixa de entrada" : `${openInbox} itens na caixa de entrada`}</span>
        <Meta>para organizar</Meta>
      </Entry>
    ),
    ...data.reconnect.map((r) => (
      <Entry key={`r-${r.person.id}`} label="Contato" href={`/pessoas/${r.person.id}`}
      >
        <span className="truncate">Falar com {r.person.name}</span>
        <Meta>{r.days_since_contact !== null ? `último contato há ${plural(r.days_since_contact, "dia", "dias")}` : "nenhum contato registrado"}</Meta>
      </Entry>
    )),
    data.latest_review && (
      <Entry key="weekly" label="Revisão" href={`/revisoes?abrir=${data.latest_review.id}`}>
        <span>Revisão {data.latest_review.period === "week" ? "da semana" : "do mês"} pronta</span>
        <Meta>{formatPeriod(data.latest_review.period, data.latest_review.start, data.latest_review.end)}</Meta>
      </Entry>
    ),
  ].filter(Boolean);

  const count = entries.length;
  return (
    <Panel className={clsx("px-4 sm:px-5 pt-4 pb-4", className)} aria-labelledby="today-title">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="today-title" className="text-[17px] font-semibold">Hoje</h2>
        <span className="tabular text-[12.5px] text-text-3">
          {count === 0 ? "nada pendente" : plural(count, "item", "itens")}
          {doneHabits > 0 && ` · ${plural(doneHabits, "hábito feito", "hábitos feitos")}`}
        </span>
      </div>

      {count > 0 ? (
        <ul className="mt-2">{entries}</ul>
      ) : (
        <p className="mt-2 flex items-center gap-2 py-2 text-[15px] text-text-2">
          <Check className="size-4 text-gold-fg shrink-0" aria-hidden />
          {data.habits.length ? "Hábitos feitos e nenhum prazo, aniversário ou decisão para hoje." : "Nenhum prazo, aniversário ou decisão para hoje."}
        </p>
      )}

      <div className="pt-4">
        <JournalEntry data={data} />
      </div>
    </Panel>
  );
}

/** Linha da efeméride: etiqueta de catálogo, conteúdo e um marcador à direita. */
function Entry({ label, href, trailing, accent, control, children }: {
  label: string;
  href?: string;
  trailing?: string;
  accent?: boolean;
  control?: ReactNode;
  children: ReactNode;
}) {
  const body = (
    <>
      <span className="min-w-0 flex-1 flex flex-col text-[15px] leading-snug">{children}</span>
      {trailing && <span className={clsx("tabular text-[12.5px] shrink-0", accent ? "text-gold-fg" : "text-text-3")}>{trailing}</span>}
      {href && <ChevronRight className="size-4 text-text-3 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />}
    </>
  );
  return (
    <li className="grid grid-cols-[72px_minmax(0,1fr)] sm:grid-cols-[80px_minmax(0,1fr)] items-start gap-x-3 border-b border-line-soft last:border-0">
      <span className="catalog pt-[15px]">{label}</span>
      <div className="flex min-w-0 items-center gap-3">
        {control}
        {href ? (
          <Link to={href} className="group -mr-2 flex min-w-0 flex-1 items-center gap-3 rounded-ctl py-2.5 pr-2 hover:text-text">
            {body}
          </Link>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3 py-2.5">{body}</div>
        )}
      </div>
    </li>
  );
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function sameDay(iso: string, offset = 0): boolean {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return new Date(iso).toDateString() === d.toDateString();
}

/** Próximo compromisso do Google Agenda (hoje ou amanhã), do cache da última sincronização. */
function agendaEntry(events: CalendarEvent[] | undefined): ReactNode {
  const now = Date.now();
  const next = events?.find((e) => new Date(e.end).getTime() > now && (sameDay(e.start) || sameDay(e.start, 1) || (e.all_day && new Date(e.start).getTime() <= now)));
  if (!next) return null;
  const today = sameDay(next.start) || (next.all_day && new Date(next.start).getTime() <= now);
  const when = next.all_day ? (today ? "hoje, dia todo" : "amanhã, dia todo") : `${today ? "hoje" : "amanhã"} às ${clock(next.start)}`;
  return (
    <Entry key="agenda" label="Agenda" trailing={next.all_day ? undefined : clock(next.start)} accent={today && !next.all_day}>
      <span className="truncate">{next.summary}</span>
      <Meta>{when} · Google Agenda</Meta>
    </Entry>
  );
}

/** Estudo do dia: o timer rodando, o próximo bloco planejado ou a matéria mais atrasada na semana. */
function studyEntry(study: StudySummary | undefined, blocks: StudyBlock[] | undefined): ReactNode {
  if (!study) return null;
  const now = Date.now();
  const block = !study.active && blocks?.find((b) => b.status === "planned" && sameDay(b.starts_at) && new Date(b.ends_at).getTime() > now);
  if (block) {
    return (
      <Entry key="study" label="Estudo" href="/estudos" trailing={clock(block.starts_at)} accent>
        <span className="truncate">Bloco de {block.subject.name}</span>
        <Meta>{block.minutes} min{block.on_google ? " · na agenda" : ""}</Meta>
      </Entry>
    );
  }
  if (study.active) {
    return (
      <Entry key="study" label="Estudo" href="/estudos" trailing="agora" accent>
        <span className="truncate">Estudando {study.active.subject.name}</span>
        <Meta>timer rodando</Meta>
      </Entry>
    );
  }
  const behind = study.subjects.filter((s) => s.remaining_minutes > 0).sort((a, b) => b.remaining_minutes - a.remaining_minutes)[0];
  if (!behind) return null;
  return (
    <Entry key="study" label="Estudo" href="/estudos">
      <span className="truncate">{behind.name}: faltam {behind.remaining_minutes} min na semana</span>
      <Meta>{behind.week_minutes} de {behind.weekly_target_minutes} min</Meta>
    </Entry>
  );
}

function Meta({ children }: { children: ReactNode }) {
  return <span className="block truncate text-[13px] text-text-3">{children}</span>;
}

function TaskEntry({ task }: { task: Task }) {
  const invalidate = useInvalidateData();
  const toggle = useMutation({ mutationFn: () => api.patch(`/tasks/${task.id}`, { done: !task.done }), onSuccess: () => invalidate() });
  const today = todayISO();
  const late = task.due_on !== null && task.due_on < today;
  return (
    <Entry
      label="Prazo"
      trailing={late ? `atrasada · ${formatDay(task.due_on, false)}` : "hoje"}
      accent={!late}
      control={
        <input
          type="checkbox"
          checked={task.done}
          onChange={() => toggle.mutate()}
          disabled={toggle.isPending}
          aria-label={`Concluir: ${task.title}`}
          className="size-[18px] shrink-0 cursor-pointer accent-[var(--gold-fg)]"
        />
      }
    >
      <span className={clsx("truncate", task.done && "line-through text-text-3")}>{task.title}</span>
      {task.project && <Meta>{task.project.name}</Meta>}
      {late && <span className="sr-only">Atrasada.</span>}
    </Entry>
  );
}

function HabitEntry({ habit }: { habit: Habit }) {
  const invalidate = useInvalidateData();
  const check = useMutation({ mutationFn: () => api.post<Habit>(`/habits/${habit.id}/check`, {}), onSuccess: () => invalidate() });
  const progress = habit.cadence === "daily" ? (habit.streak > 0 ? `sequência de ${habit.streak}` : "ainda não feito hoje") : `${habit.period_done}/${habit.period_target} nesta semana`;
  return (
    <Entry
      label="Hábito"
      control={
        <button
          type="button"
          onClick={() => check.mutate()}
          disabled={check.isPending}
          aria-label={`Marcar ${habit.name} como feito hoje`}
          className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-line text-text-3 transition-colors hover:border-gold-fg hover:text-gold-fg disabled:opacity-50"
        >
          <Check className="size-4" aria-hidden />
        </button>
      }
    >
      <span className="truncate">{habit.name}</span>
      <Meta>{progress}</Meta>
    </Entry>
  );
}

function JournalEntry({ data }: { data: TodayData }) {
  if (data.journal_written) {
    return (
      <Link to={`/diario?dia=${data.date}`} className="flex items-center gap-2 text-[14.5px] text-text-2 hover:text-text">
        <Check className="size-4 text-gold-fg" aria-hidden /> Diário de hoje escrito
      </Link>
    );
  }
  return (
    <Link to="/diario" className="group flex items-start gap-3 rounded-ctl border border-dashed border-gold-fg/60 bg-gold-soft px-3 py-2.5 hover:border-gold-fg">
      <NotebookPen className="size-5 text-gold-fg shrink-0 mt-0.5" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] text-text-2">Pergunta do diário</span>
        <span className="block text-[15.5px] leading-snug">{data.prompt}</span>
      </span>
      <span className="shrink-0 self-center text-[13.5px] text-text-2 group-hover:text-text">Escrever</span>
    </Link>
  );
}

/** Do passado: "Neste dia" e uma nota para relembrar. Some quando não há nada. */
export function PastPanel({ data, className }: { data: TodayData; className?: string }) {
  if (!data.on_this_day.length && !data.rediscover) return null;
  return (
    <Panel className={clsx("px-4 sm:px-5 py-4", className)} aria-labelledby="past-title">
      <h2 id="past-title" className="text-[17px] font-semibold mb-1">Do passado</h2>
      <ul className="flex flex-col">
        {data.on_this_day.map((item) => (
          <li key={`${item.type}-${item.id}`} className="border-b border-line-soft last:border-0">
            <Link to={item.href} className="block rounded-ctl -mx-2 px-2 py-2.5 hover:bg-surface-2">
              <span className="flex items-center gap-1.5 text-[12.5px] text-text-3">
                <History className="size-3.5" aria-hidden />
                <span className="tabular">{item.years_ago === 1 ? "há 1 ano" : `há ${item.years_ago} anos`}</span> · {item.type === "journal" ? "diário" : item.title}
              </span>
              <span className="block text-[15px] leading-snug line-clamp-3 mt-0.5">{item.snippet}</span>
            </Link>
          </li>
        ))}
        {data.rediscover && (
          <li>
            <Link to={data.rediscover.href} className="block rounded-ctl -mx-2 px-2 py-2.5 hover:bg-surface-2">
              <span className="flex items-center gap-1.5 text-[12.5px] text-text-3">
                {data.rediscover.pinned && <Pin className="size-3.5" aria-label="fixada" />}
                Relembre · {NOTE_KIND_LABELS[data.rediscover.kind].toLowerCase()} de{" "}
                <span className="tabular">{data.rediscover.age_days >= 365 ? `há ${plural(Math.floor(data.rediscover.age_days / 365), "ano", "anos")}` : `há ${plural(data.rediscover.age_days, "dia", "dias")}`}</span>
              </span>
              <span className="block text-[15.5px] font-semibold leading-snug mt-0.5">{data.rediscover.title}</span>
              {data.rediscover.snippet && <span className="block text-[14.5px] text-text-2 leading-snug line-clamp-3 mt-0.5">{data.rediscover.snippet}</span>}
            </Link>
          </li>
        )}
      </ul>
    </Panel>
  );
}
