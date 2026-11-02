import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarDays, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { BacklinkList } from "../components/Backlinks";
import { GoalForm, HabitForm } from "../components/GrowthForms";
import { HabitRow } from "../components/HabitRow";
import { ConfirmDialog, Sheet, useToast } from "../components/overlays";
import { Button, EmptyState, ErrorState, PageHeader, Panel, SectionTitle, Skeleton, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { formatDay, GOAL_STATUS_LABELS, todayISO } from "../lib/format";
import { useGoal, useGoals, useHabits, useInvalidateData } from "../lib/hooks";
import { RichText } from "../lib/richtext";
import type { GoalSummary, Habit } from "../lib/types";

export function GoalsPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get("abrir");
  const goals = useGoals();
  const habits = useHabits({ active: true });
  const paused = useHabits({ active: false });
  const [creatingGoal, setCreatingGoal] = useState(false);
  const [habitForm, setHabitForm] = useState<{ open: boolean; habit?: Habit }>({ open: false });
  const setOpen = (id: string | null) => setParams(id ? { abrir: id } : {}, { replace: true });

  const active = (goals.data ?? []).filter((g) => g.status === "active" || g.status === "paused");
  const closed = (goals.data ?? []).filter((g) => g.status === "achieved" || g.status === "abandoned");
  const habitList = habits.data ?? [];
  const buildList = habitList.filter((h) => h.kind !== "avoid");
  const doneToday = buildList.filter((h) => h.done_today).length;

  return (
    <div className="max-w-[1180px]">
      <PageHeader
        title="Metas e hábitos"
        subtitle="Metas dizem para onde você vai; hábitos são o que você faz todo dia para chegar lá."
        actions={
          <>
            <Button onClick={() => setHabitForm({ open: true })} icon={<Plus className="size-4" aria-hidden />}>
              Hábito
            </Button>
            <Button variant="primary" onClick={() => setCreatingGoal(true)} icon={<Plus className="size-4" aria-hidden />}>
              Nova meta
            </Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-start">
        <section aria-labelledby="habits-title">
          <Panel className="px-4 py-3">
            <SectionTitle id="habits-title" action={buildList.length > 0 && <span className="tabular text-[13px] text-text-3">{doneToday}/{buildList.length} hoje</span>}>
              Hábitos
            </SectionTitle>
            {habits.error && <ErrorState error={habits.error} onRetry={() => habits.refetch()} />}
            {habits.isLoading && <Skeleton className="h-40" />}
            {habits.data && !habitList.length && (
              <p className="text-[14.5px] text-text-2 pb-2">
                Nenhum hábito ainda. Escolha algo pequeno, que caiba num dia ruim: “ler 10 páginas”, “caminhar 15 minutos”.
              </p>
            )}
            <div className="divide-y divide-line-soft">
              {habitList.map((h) => (
                <HabitRow key={h.id} habit={h} onOpen={() => setHabitForm({ open: true, habit: h })} />
              ))}
            </div>
            {(paused.data?.length ?? 0) > 0 && (
              <details className="mt-2">
                <summary className="cursor-pointer text-[13.5px] text-text-2 py-1">Pausados ({paused.data!.length})</summary>
                <ul className="pb-1">
                  {paused.data!.map((h) => (
                    <li key={h.id}>
                      <button type="button" onClick={() => setHabitForm({ open: true, habit: h })} className="text-[14px] text-text-3 hover:text-text py-1">
                        {h.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Panel>
        </section>

        <section aria-labelledby="goals-title" className="flex flex-col gap-3">
          <h2 id="goals-title" className="text-[17px] font-semibold">
            Metas
          </h2>
          {goals.error && <ErrorState error={goals.error} onRetry={() => goals.refetch()} />}
          {goals.isLoading && <Skeleton className="h-48" />}
          {goals.data && !goals.data.length && (
            <EmptyState title="Nenhuma meta ainda" action={<Button variant="primary" onClick={() => setCreatingGoal(true)}>Definir a primeira meta</Button>}>
              Escreva o que quer mudar e, principalmente, por que isso importa. A IA usa suas metas para fazer perguntas melhores no diário.
            </EmptyState>
          )}
          <div className="stagger flex flex-col gap-3">
            {active.map((g) => (
              <GoalCard key={g.id} goal={g} onOpen={() => setOpen(g.id)} />
            ))}
          </div>
          {closed.length > 0 && (
            <details>
              <summary className="cursor-pointer text-[13.5px] text-text-2 py-1">Alcançadas e encerradas ({closed.length})</summary>
              <div className="mt-2 flex flex-col gap-2">
                {closed.map((g) => (
                  <GoalCard key={g.id} goal={g} onOpen={() => setOpen(g.id)} />
                ))}
              </div>
            </details>
          )}
        </section>
      </div>
      <GoalForm open={creatingGoal} onOpenChange={setCreatingGoal} onSaved={(g) => setOpen(g.id)} />
      <HabitForm open={habitForm.open} habit={habitForm.habit} onOpenChange={(o) => setHabitForm((s) => ({ ...s, open: o }))} />
      <GoalSheet goalId={openId} onClose={() => setOpen(null)} />
    </div>
  );
}

function GoalCard({ goal, onOpen }: { goal: GoalSummary; onOpen: () => void }) {
  const overdue = goal.target_date && goal.target_date < todayISO() && goal.status === "active";
  return (
    <button type="button" onClick={onOpen} className="text-left group">
      <Panel as="article" className="p-4 transition-colors group-hover:border-line">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[16px] font-semibold leading-snug">{goal.name}</h3>
          <span className="tabular text-[15px] text-text-2 shrink-0">{goal.progress}%</span>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-surface-2 overflow-hidden" role="progressbar" aria-valuenow={goal.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso de ${goal.name}`}>
          <div className={clsx("h-full rounded-full", goal.status === "achieved" ? "bg-ok" : "bg-gold")} style={{ width: `${goal.progress}%` }} />
        </div>
        <p className="mt-2 flex flex-wrap gap-x-3 text-[12.5px] text-text-3">
          {goal.status !== "active" && <span>{GOAL_STATUS_LABELS[goal.status]}</span>}
          {goal.life_area && <span>{goal.life_area}</span>}
          {goal.target_date && (
            <span className={clsx("inline-flex items-center gap-1 tabular", overdue && "text-danger")}>
              <CalendarDays className="size-3" aria-hidden /> {formatDay(goal.target_date, false)}
            </span>
          )}
          {goal.habit_count > 0 && <span>{goal.habit_count} {goal.habit_count === 1 ? "hábito" : "hábitos"}</span>}
          {goal.project && <span>{goal.project.name}</span>}
        </p>
      </Panel>
    </button>
  );
}

function GoalSheet({ goalId, onClose }: { goalId: string | null; onClose: () => void }) {
  const { data: goal, isLoading, error } = useGoal(goalId);
  const [editing, setEditing] = useState(false);
  const [habitOpen, setHabitOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const invalidate = useInvalidateData();
  const toast = useToast();
  const patch = useMutation({ mutationFn: (body: object) => api.patch(`/goals/${goalId}`, body), onSuccess: () => invalidate() });
  const remove = useMutation({
    mutationFn: () => api.delete(`/goals/${goalId}`),
    onSuccess: async () => {
      setConfirmDelete(false);
      onClose();
      await invalidate();
      toast({ title: "Meta excluída" });
    },
  });

  return (
    <>
      <Sheet open={Boolean(goalId) && !editing && !habitOpen} onOpenChange={(o) => !o && onClose()} title={goal?.name ?? "Meta"} size="lg">
        {error && <ErrorState error={error} />}
        {isLoading && <Spinner />}
        {goal && (
          <div className="flex flex-col gap-5">
            <div>
              <div className="flex items-center justify-between gap-3 mb-1.5 text-[14px]">
                <span className="text-text-2">
                  {GOAL_STATUS_LABELS[goal.status]}
                  {goal.target_date && <span className="tabular"> · prazo {formatDay(goal.target_date)}</span>}
                </span>
                <span className="tabular font-semibold">{goal.progress}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                defaultValue={goal.progress}
                key={goal.progress}
                onPointerUp={(e) => patch.mutate({ progress: Number((e.target as HTMLInputElement).value) })}
                onKeyUp={(e) => patch.mutate({ progress: Number((e.target as HTMLInputElement).value) })}
                aria-label="Progresso"
                className="w-full accent-[var(--gold-fg)]"
              />
            </div>
            {goal.why && (
              <div>
                <h3 className="catalog mb-1">Por que importa</h3>
                <p className="text-[16px] leading-relaxed">{goal.why}</p>
              </div>
            )}
            {goal.description && (
              <div>
                <h3 className="catalog mb-1">Como saber que chegou lá</h3>
                <RichText text={goal.description} targets={goal.link_targets} onNavigate={onClose} />
              </div>
            )}
            {goal.project && (
              <p className="text-[14px] text-text-2">
                Projeto:{" "}
                <Link to={goal.project.href} onClick={onClose} className="text-text hover:underline">
                  {goal.project.name}
                </Link>
              </p>
            )}
            <div>
              <div className="flex items-center justify-between mb-1">
                <h3 className="catalog">Hábitos desta meta</h3>
                <Button size="sm" variant="ghost" onClick={() => setHabitOpen(true)} icon={<Plus className="size-3.5" aria-hidden />}>
                  Hábito
                </Button>
              </div>
              {goal.habits.length ? (
                <div className="divide-y divide-line-soft">
                  {goal.habits.map((h) => (
                    <HabitRow key={h.id} habit={h} compact />
                  ))}
                </div>
              ) : (
                <p className="text-[14px] text-text-3">Que pequena ação repetida aproxima você desta meta?</p>
              )}
            </div>
            {goal.backlinks.length > 0 && (
              <div>
                <h3 className="catalog mb-1">Mencionada em</h3>
                <BacklinkList items={goal.backlinks} onNavigate={onClose} />
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-2 border-t border-line-soft">
              <Button size="sm" onClick={() => setEditing(true)} icon={<Pencil className="size-3.5" aria-hidden />}>
                Editar
              </Button>
              {goal.status !== "achieved" && (
                <Button size="sm" variant="ghost" onClick={() => patch.mutate({ status: "achieved" })}>
                  Marcar como alcançada
                </Button>
              )}
              {goal.status === "active" && (
                <Button size="sm" variant="ghost" onClick={() => patch.mutate({ status: "paused" })}>
                  Pausar
                </Button>
              )}
              {goal.status !== "active" && (
                <Button size="sm" variant="ghost" onClick={() => patch.mutate({ status: "active" })}>
                  Reativar
                </Button>
              )}
              <Button size="sm" variant="ghost" className="ml-auto text-danger" onClick={() => setConfirmDelete(true)} icon={<Trash2 className="size-3.5" aria-hidden />}>
                Excluir
              </Button>
            </div>
          </div>
        )}
      </Sheet>
      {goal && <GoalForm open={editing} onOpenChange={setEditing} goal={goal} />}
      {goal && <HabitForm open={habitOpen} onOpenChange={setHabitOpen} goalId={goal.id} />}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Excluir esta meta?"
        description="A meta e seus links serão apagados. Os hábitos ligados a ela continuam, sem meta."
        confirmLabel="Excluir"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
