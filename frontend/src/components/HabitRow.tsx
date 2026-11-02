import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, Flame } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { formatDay } from "../lib/format";
import { useInvalidateData } from "../lib/hooks";
import type { Habit } from "../lib/types";
import { Button, Input } from "./ui";

const WEEKDAY = ["D", "S", "T", "Q", "Q", "S", "S"];

/**
 * Hábito com o botão do dia e a faixa dos últimos 14 dias (cada dia pode ser marcado
 * ou desmarcado). Sequência e progresso vêm calculados do servidor.
 */
export function HabitRow(props: { habit: Habit; compact?: boolean; onOpen?: () => void }) {
  return props.habit.kind === "avoid" ? <AvoidRow {...props} /> : <BuildRow {...props} />;
}

/**
 * Hábito de evitar: dias sem, e um botão para registrar a recaída com o motivo. Sem cobrança:
 * a recaída recomeça a contagem e vira dado para entender o que dispara a vontade.
 */
function AvoidRow({ habit, compact, onOpen }: { habit: Habit; compact?: boolean; onOpen?: () => void }) {
  const invalidate = useInvalidateData();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const slip = useMutation({
    mutationFn: () => api.post<Habit>(`/habits/${habit.id}/slip`, { note }),
    onSuccess: async () => {
      setOpen(false);
      setNote("");
      await invalidate();
    },
  });
  const slippedToday = !habit.done_today;
  return (
    <div className="py-2.5">
      <div className="flex items-center gap-3">
        <span className="flex w-10 shrink-0 flex-col items-center leading-none" aria-hidden>
          <span className="tabular font-mono text-[19px]">{habit.streak}</span>
          <span className="catalog !text-[9.5px] mt-1">{habit.streak === 1 ? "dia" : "dias"}</span>
        </span>
        <div className="min-w-0 flex-1">
          {onOpen ? (
            <button type="button" onClick={onOpen} className="block max-w-full truncate text-left text-[15px] hover:underline">
              Sem {habit.name}
            </button>
          ) : (
            <span className="block truncate text-[15px]">Sem {habit.name}</span>
          )}
          <p className="text-[12.5px] text-text-3">
            {slippedToday ? "recaída hoje · a contagem recomeça amanhã" : `${habit.streak} ${habit.streak === 1 ? "dia" : "dias"} sem · evitar`}
            {!compact && habit.last_slip && !slippedToday && ` · última recaída ${formatDay(habit.last_slip, false)}`}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Tive uma recaída em ${habit.name}`}>
          <span className="sm:hidden">Recaída</span>
          <span className="hidden sm:inline">Tive uma recaída</span>
        </Button>
      </div>
      {open && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2 pl-[52px]"
          onSubmit={(e) => {
            e.preventDefault();
            slip.mutate();
          }}
        >
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="O que aconteceu? (opcional: tédio, ansiedade, na cama…)"
            aria-label={`Motivo da recaída em ${habit.name}`}
            maxLength={300}
            className="min-w-0 flex-1 !h-9"
            autoFocus
          />
          <Button type="submit" size="sm" loading={slip.isPending}>Registrar</Button>
          {slip.error && <p role="alert" className="w-full text-[13px] text-danger">{slip.error.message}</p>}
        </form>
      )}
    </div>
  );
}

function BuildRow({ habit, compact, onOpen }: { habit: Habit; compact?: boolean; onOpen?: () => void }) {
  const invalidate = useInvalidateData();
  const check = useMutation({
    mutationFn: (day?: string) => api.post<Habit>(`/habits/${habit.id}/check`, day ? { day } : {}),
    onSuccess: () => invalidate(),
  });
  const period = habit.cadence === "daily" ? (habit.done_today ? "feito hoje" : "pendente hoje") : `${habit.period_done}/${habit.period_target} nesta semana`;
  const periodDone = habit.period_done >= habit.period_target;

  return (
    <div className="flex items-center gap-3 py-2.5">
      <button
        type="button"
        onClick={() => check.mutate(undefined)}
        disabled={check.isPending}
        aria-pressed={habit.done_today}
        aria-label={habit.done_today ? `Desmarcar ${habit.name} hoje` : `Marcar ${habit.name} como feito hoje`}
        className={clsx(
          "grid size-10 shrink-0 place-items-center rounded-full border-2 transition-colors",
          habit.done_today ? "border-gold-fg bg-gold text-gold-ink" : "border-line text-text-3 hover:border-gold-fg hover:text-gold-fg",
        )}
      >
        <Check className="size-5" aria-hidden />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          {onOpen ? (
            <button type="button" onClick={onOpen} className="truncate text-left text-[15px] hover:underline">
              {habit.name}
            </button>
          ) : (
            <span className="truncate text-[15px]">{habit.name}</span>
          )}
          {habit.streak > 0 && (
            <span className="inline-flex items-center gap-0.5 tabular text-[12.5px] text-gold-fg shrink-0" title="Sequência atual">
              <Flame className="size-3.5" aria-hidden />
              {habit.streak}
              {habit.cadence === "weekly" ? " sem" : ""}
            </span>
          )}
        </div>
        <p className={clsx("text-[12.5px]", periodDone ? "text-text-2" : "text-text-3")}>
          {period}
          {!compact && habit.goal && (
            <>
              {" · "}
              <Link to={habit.goal.href} className="hover:text-text">
                {habit.goal.name}
              </Link>
            </>
          )}
        </p>
      </div>
      {!compact && (
        <div className="hidden sm:grid gap-1" style={{ gridTemplateColumns: "repeat(14, 18px)" }} aria-label="Últimos 14 dias">
          {habit.recent.map((d) => {
            const weekday = new Date(`${d.day}T00:00:00`).getDay();
            return (
              <button
                key={d.day}
                type="button"
                onClick={() => check.mutate(d.day)}
                title={`${formatDay(d.day, false)}: ${d.done ? "feito" : "não feito"}`}
                aria-label={`${formatDay(d.day, false)}: ${d.done ? "feito, desmarcar" : "não feito, marcar"}`}
                className={clsx(
                  "h-[18px] rounded-[4px] border text-[9px] leading-none font-mono",
                  d.done ? "bg-friend/80 border-transparent text-ground" : "border-line text-text-3 hover:border-text-3",
                  weekday === 1 && "ml-0.5",
                )}
              >
                {WEEKDAY[weekday]}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
