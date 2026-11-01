import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, Flame } from "lucide-react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { formatDay } from "../lib/format";
import { useInvalidateData } from "../lib/hooks";
import type { Habit } from "../lib/types";

const WEEKDAY = ["D", "S", "T", "Q", "Q", "S", "S"];

/**
 * Hábito com o botão do dia e a faixa dos últimos 14 dias (cada dia pode ser marcado
 * ou desmarcado). Sequência e progresso vêm calculados do servidor.
 */
export function HabitRow({ habit, compact, onOpen }: { habit: Habit; compact?: boolean; onOpen?: () => void }) {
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
