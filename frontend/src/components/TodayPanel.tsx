import { Cake, CalendarClock, Check, History, NotebookPen, Pin, Sparkles, UserRound } from "lucide-react";
import { Link } from "react-router";
import { NOTE_KIND_LABELS, formatDay, formatPeriod, plural } from "../lib/format";
import { useToday } from "../lib/hooks";
import type { TodayPanel as TodayData } from "../lib/types";
import { HabitRow } from "./HabitRow";
import { TaskList } from "./TaskList";
import { Panel, SectionTitle, Skeleton } from "./ui";

/**
 * O que pede atenção hoje, numa olhada: diário, hábitos pendentes, prazos, decisões a
 * revisar, pessoas para reconectar e algo do passado ("Neste dia" e "Relembre").
 */
export function TodayPanel() {
  const { data, isLoading, error } = useToday();
  if (error) return null; // o restante do painel continua útil sem este bloco
  if (isLoading || !data) return <Skeleton className="h-48" />;

  const pendingHabits = data.habits.filter((h) => (h.cadence === "daily" ? !h.done_today : h.period_done < h.period_target));
  const birthdaysToday = data.birthdays.filter((b) => b.days_until === 0);
  const hasPast = data.on_this_day.length > 0 || data.rediscover !== null;

  return (
    <div className={hasPast ? "grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-start" : "grid gap-6"}>
      <Panel className="px-4 sm:px-5 py-4" aria-labelledby="today-title">
        <SectionTitle id="today-title" action={<span className="tabular text-[13px] text-text-3">{formatDay(data.date)}</span>}>
          Hoje
        </SectionTitle>
        <div className="flex flex-col gap-4">
          <JournalNudge data={data} />

          {birthdaysToday.map((b) => (
            <Link key={b.person.id} to={`/pessoas/${b.person.id}`} className="flex items-center gap-2 text-[15px] text-gold-fg hover:underline">
              <Cake className="size-4" aria-hidden /> Aniversário de {b.person.name}
              {b.turning ? ` (${b.turning} anos)` : ""}
            </Link>
          ))}

          {data.habits.length > 0 && (
            <div>
              <h3 className="catalog mb-0.5">Hábitos</h3>
              {pendingHabits.length ? (
                <div className="divide-y divide-line-soft">
                  {pendingHabits.map((h) => (
                    <HabitRow key={h.id} habit={h} compact />
                  ))}
                </div>
              ) : (
                <p className="flex items-center gap-1.5 text-[14.5px] text-text-2 py-1">
                  <Check className="size-4 text-gold-fg" aria-hidden /> Tudo feito por hoje.
                </p>
              )}
            </div>
          )}

          {data.tasks_due.length > 0 && (
            <div>
              <h3 className="catalog mb-0.5">Prazos</h3>
              <TaskList tasks={data.tasks_due} showProject />
            </div>
          )}

          {data.decisions_due.length > 0 && (
            <div>
              <h3 className="catalog mb-1">Decisões para revisar</h3>
              <ul className="flex flex-col gap-1">
                {data.decisions_due.map((d) => (
                  <li key={d.id}>
                    <Link to={`/decisoes?abrir=${d.id}`} className="flex items-center gap-2 text-[15px] hover:underline">
                      <CalendarClock className="size-4 text-gold-fg shrink-0" aria-hidden />
                      <span className="truncate">{d.title}</span>
                      <span className="text-[12.5px] text-text-3 shrink-0">decidida em {formatDay(d.decided_on, false)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.reconnect.length > 0 && (
            <div>
              <h3 className="catalog mb-1">Faz tempo que vocês não se falam</h3>
              <ul className="flex flex-col gap-1">
                {data.reconnect.map((r) => (
                  <li key={r.person.id}>
                    <Link to={`/pessoas/${r.person.id}`} className="flex items-center gap-2 text-[15px] hover:underline">
                      <UserRound className="size-4 text-text-3 shrink-0" aria-hidden />
                      <span className="truncate">{r.person.name}</span>
                      <span className="text-[12.5px] text-text-3 shrink-0">
                        {r.days_since_contact !== null ? `há ${plural(r.days_since_contact, "dia", "dias")}` : "nenhum contato registrado"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.latest_review && (
            <Link to={`/revisoes?abrir=${data.latest_review.id}`} className="flex items-center gap-2 rounded-ctl border border-line-soft px-3 py-2.5 text-[14.5px] hover:border-line">
              <Sparkles className="size-4 text-gold-fg shrink-0" aria-hidden />
              <span>
                Revisão {data.latest_review.period === "week" ? "da semana" : "do mês"} pronta:{" "}
                <span className="text-text-2">{formatPeriod(data.latest_review.period, data.latest_review.start, data.latest_review.end)}</span>
              </span>
            </Link>
          )}
        </div>
      </Panel>

      {hasPast && (
        <div className="flex flex-col gap-6">
          {data.on_this_day.length > 0 && (
            <Panel className="px-4 sm:px-5 py-4" aria-labelledby="on-this-day">
              <SectionTitle id="on-this-day">Neste dia</SectionTitle>
              <ul className="flex flex-col gap-3">
                {data.on_this_day.map((item) => (
                  <li key={`${item.type}-${item.id}`}>
                    <Link to={item.href} className="block rounded-ctl -mx-2 px-2 py-1 hover:bg-surface-2">
                      <span className="flex items-center gap-1.5 text-[12.5px] text-text-3">
                        <History className="size-3.5" aria-hidden />
                        {item.years_ago === 1 ? "há 1 ano" : `há ${item.years_ago} anos`} · {item.type === "journal" ? "diário" : item.title}
                      </span>
                      <span className="block text-[15px] leading-snug line-clamp-3">{item.snippet}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {data.rediscover && (
            <Panel className="px-4 sm:px-5 py-4" aria-labelledby="rediscover">
              <SectionTitle id="rediscover">Relembre</SectionTitle>
              <Link to={data.rediscover.href} className="block rounded-ctl -mx-2 px-2 py-1 hover:bg-surface-2">
                <span className="flex items-center gap-1.5 text-[12.5px] text-text-3">
                  {data.rediscover.pinned && <Pin className="size-3.5" aria-label="fixada" />}
                  {NOTE_KIND_LABELS[data.rediscover.kind]} · escrita {data.rediscover.age_days >= 365 ? `há ${plural(Math.floor(data.rediscover.age_days / 365), "ano", "anos")}` : `há ${plural(data.rediscover.age_days, "dia", "dias")}`}
                </span>
                <span className="block text-[16px] font-semibold leading-snug mt-0.5">{data.rediscover.title}</span>
                {data.rediscover.snippet && <span className="block text-[14.5px] text-text-2 leading-snug line-clamp-4 mt-0.5">{data.rediscover.snippet}</span>}
              </Link>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}

function JournalNudge({ data }: { data: TodayData }) {
  if (data.journal_written) {
    return (
      <Link to={`/diario?dia=${data.date}`} className="flex items-center gap-2 text-[14.5px] text-text-2 hover:text-text">
        <Check className="size-4 text-gold-fg" aria-hidden /> Diário de hoje escrito
      </Link>
    );
  }
  return (
    <Link to="/diario" className="flex items-start gap-3 rounded-ctl border border-dashed border-gold-fg/60 bg-gold-soft px-3 py-2.5 hover:border-gold-fg">
      <NotebookPen className="size-5 text-gold-fg shrink-0 mt-0.5" aria-hidden />
      <span>
        <span className="block text-[12.5px] text-text-3">Pergunta do dia</span>
        <span className="block text-[15.5px] leading-snug">{data.prompt}</span>
      </span>
    </Link>
  );
}
