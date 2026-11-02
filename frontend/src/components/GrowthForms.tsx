import clsx from "clsx";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { GOAL_STATUS_LABELS, PROJECT_STATUS_LABELS } from "../lib/format";
import { useGoals, useInvalidateData, useProjects, useSelfProfile } from "../lib/hooks";
import type { GoalDetail, GoalStatus, Habit, ProjectDetail, ProjectKind, ProjectStatus } from "../lib/types";
import { LinkEditor } from "./LinkEditor";
import { Sheet, useToast } from "./overlays";
import { Button, Field, Input, Select, Textarea } from "./ui";

const DEFAULT_AREAS = ["Saúde", "Carreira", "Finanças", "Relacionamentos", "Família", "Aprendizado", "Lazer", "Casa"];

function useLifeAreas(): string[] {
  const { data } = useSelfProfile();
  return data?.life_areas.length ? data.life_areas : DEFAULT_AREAS;
}

function AreaSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const areas = useLifeAreas();
  const options = value && !areas.includes(value) ? [...areas, value] : areas;
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Sem área</option>
      {options.map((a) => (
        <option key={a} value={a}>
          {a}
        </option>
      ))}
    </Select>
  );
}

export function FormSheet({ open, onOpenChange, title, description, onSubmit, saving, disabled, error, children, submitLabel }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  onSubmit: () => void;
  saving: boolean;
  disabled: boolean;
  error: Error | null;
  children: ReactNode;
  submitLabel: string;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={disabled} loading={saving} onClick={onSubmit}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled) onSubmit();
        }}
      >
        {children}
        {error && <p className="text-danger text-[14px]" role="alert">{error.message}</p>}
      </form>
    </Sheet>
  );
}

// ------------------------------------------------------------------ projeto
export function ProjectForm({ open, onOpenChange, project, defaultKind = "project", onSaved }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project?: ProjectDetail;
  defaultKind?: ProjectKind;
  onSaved?: (project: ProjectDetail) => void;
}) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProjectKind>("project");
  const [status, setStatus] = useState<ProjectStatus>("active");
  const [area, setArea] = useState("");
  const [due, setDue] = useState("");
  const [description, setDescription] = useState("");
  const invalidate = useInvalidateData();
  const toast = useToast();
  useEffect(() => {
    if (!open) return;
    setName(project?.name ?? "");
    setKind(project?.kind ?? defaultKind);
    setStatus(project?.status ?? "active");
    setArea(project?.life_area ?? "");
    setDue(project?.due_on ?? "");
    setDescription(project?.description ?? "");
  }, [open, project, defaultKind]);

  const save = useMutation({
    mutationFn: () => {
      const body = { name, kind, status, life_area: area || null, due_on: kind === "project" ? due || null : null, description };
      return project ? api.patch<ProjectDetail>(`/projects/${project.id}`, body) : api.post<ProjectDetail>("/projects", body);
    },
    onSuccess: async (saved) => {
      await invalidate();
      onOpenChange(false);
      toast({ title: project ? "Salvo" : kind === "area" ? "Área criada" : "Projeto criado" });
      onSaved?.(saved);
    },
  });

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={project ? `Editar ${project.kind === "area" ? "área" : "projeto"}` : kind === "area" ? "Nova área" : "Novo projeto"}
      description="Projetos têm um fim (reformar a cozinha). Áreas são contínuas (saúde, finanças)."
      onSubmit={() => save.mutate()}
      saving={save.isPending}
      disabled={!name.trim()}
      error={save.error}
      submitLabel={project ? "Salvar" : "Criar"}
    >
      <Field label="Nome">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus />}</Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Tipo">
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as ProjectKind)}>
              <option value="project">Projeto</option>
              <option value="area">Área</option>
            </Select>
          )}
        </Field>
        <Field label="Estado">
          {(id) => (
            <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
              {(Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).map((s) => (
                <option key={s} value={s}>
                  {PROJECT_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Área da vida">{(id) => <AreaSelect id={id} value={area} onChange={setArea} />}</Field>
      </div>
      {kind === "project" && <Field label="Prazo (opcional)">{(id) => <Input id={id} type="date" value={due} onChange={(e) => setDue(e.target.value)} className="tabular sm:!w-48" />}</Field>}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="project-description" className="text-[13.5px] font-medium text-text-2">
          Descrição
        </label>
        <LinkEditor id="project-description" value={description} onChange={setDescription} rows={5} placeholder="Objetivo, contexto, próximos passos. Use [[Nome]] para citar pessoas e notas." />
      </div>
    </FormSheet>
  );
}

// --------------------------------------------------------------------- meta
export function GoalForm({ open, onOpenChange, goal, onSaved }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal?: GoalDetail;
  onSaved?: (goal: GoalDetail) => void;
}) {
  const [name, setName] = useState("");
  const [why, setWhy] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<GoalStatus>("active");
  const [area, setArea] = useState("");
  const [target, setTarget] = useState("");
  const [progress, setProgress] = useState(0);
  const [projectId, setProjectId] = useState("");
  const { data: projects = [] } = useProjects({ status: "open" });
  const invalidate = useInvalidateData();
  const toast = useToast();
  useEffect(() => {
    if (!open) return;
    setName(goal?.name ?? "");
    setWhy(goal?.why ?? "");
    setDescription(goal?.description ?? "");
    setStatus(goal?.status ?? "active");
    setArea(goal?.life_area ?? "");
    setTarget(goal?.target_date ?? "");
    setProgress(goal?.progress ?? 0);
    setProjectId(goal?.project?.id ?? "");
  }, [open, goal]);

  const save = useMutation({
    mutationFn: () => {
      const body = { name, why, description, status, life_area: area || null, target_date: target || null, progress, project_id: projectId || null };
      return goal ? api.patch<GoalDetail>(`/goals/${goal.id}`, body) : api.post<GoalDetail>("/goals", body);
    },
    onSuccess: async (saved) => {
      await invalidate();
      onOpenChange(false);
      toast({ title: goal ? "Meta salva" : "Meta criada" });
      onSaved?.(saved);
    },
  });

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={goal ? "Editar meta" : "Nova meta"}
      description="Uma meta clara diz o que muda e por que isso importa para você."
      onSubmit={() => save.mutate()}
      saving={save.isPending}
      disabled={!name.trim()}
      error={save.error}
      submitLabel={goal ? "Salvar meta" : "Criar meta"}
    >
      <Field label="Meta">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Correr 10 km sem parar" maxLength={200} autoFocus />}</Field>
      <Field label="Por que isso importa?" hint="A motivação aparece quando você abrir a meta e ajuda a IA a formular perguntas melhores.">
        {(id) => <Textarea id={id} value={why} onChange={(e) => setWhy(e.target.value)} rows={2} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Estado">
          {(id) => (
            <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as GoalStatus)}>
              {(Object.keys(GOAL_STATUS_LABELS) as GoalStatus[]).map((s) => (
                <option key={s} value={s}>
                  {GOAL_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Área da vida">{(id) => <AreaSelect id={id} value={area} onChange={setArea} />}</Field>
        <Field label="Prazo">{(id) => <Input id={id} type="date" value={target} onChange={(e) => setTarget(e.target.value)} className="tabular" />}</Field>
      </div>
      <Field label={`Progresso: ${progress}%`}>
        {(id) => <input id={id} type="range" min={0} max={100} step={5} value={progress} onChange={(e) => setProgress(Number(e.target.value))} className="w-full accent-[var(--gold-fg)]" />}
      </Field>
      <Field label="Projeto relacionado">
        {(id) => (
          <Select id={id} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Nenhum</option>
            {goal?.project && !projects.some((p) => p.id === goal.project?.id) && <option value={goal.project.id}>{goal.project.name}</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="goal-description" className="text-[13.5px] font-medium text-text-2">
          Como saber que chegou lá?
        </label>
        <LinkEditor id="goal-description" value={description} onChange={setDescription} rows={3} placeholder="Critérios, marcos, pessoas envolvidas ([[Nome]])." />
      </div>
    </FormSheet>
  );
}

// ------------------------------------------------------------------- hábito
export function HabitForm({ open, onOpenChange, habit, goalId }: { open: boolean; onOpenChange: (open: boolean) => void; habit?: Habit; goalId?: string }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [cadence, setCadence] = useState<"daily" | "weekly">("daily");
  const [kind, setKind] = useState<"build" | "avoid">("build");
  const [target, setTarget] = useState(3);
  const [goal, setGoal] = useState("");
  const [active, setActive] = useState(true);
  const { data: goals = [] } = useGoals({ status: "open" });
  const invalidate = useInvalidateData();
  const toast = useToast();
  useEffect(() => {
    if (!open) return;
    setName(habit?.name ?? "");
    setDescription(habit?.description ?? "");
    setCadence(habit?.cadence ?? "daily");
    setKind(habit?.kind ?? "build");
    setTarget(habit && habit.cadence === "weekly" ? habit.target : 3);
    setGoal(habit?.goal?.id ?? goalId ?? "");
    setActive(habit?.active ?? true);
  }, [open, habit, goalId]);

  const save = useMutation({
    mutationFn: () => {
      const daily = kind === "avoid" ? "daily" : cadence;
      const body = { name, description, cadence: daily, target: daily === "weekly" ? target : 1, goal_id: goal || null, ...(habit ? { active } : { kind }) };
      return habit ? api.patch<Habit>(`/habits/${habit.id}`, body) : api.post<Habit>("/habits", body);
    },
    onSuccess: async () => {
      await invalidate();
      onOpenChange(false);
      toast({ title: habit ? "Hábito salvo" : "Hábito criado" });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/habits/${habit?.id}`),
    onSuccess: async () => {
      await invalidate();
      onOpenChange(false);
      toast({ title: "Hábito excluído", description: "Os check-ins dele também foram apagados." });
    },
  });

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={habit ? "Editar hábito" : "Novo hábito"}
      description={kind === "avoid" ? "Conte os dias sem. Recaída não zera o que você aprendeu: anote o motivo e siga." : "Comece pequeno: um hábito que você consegue cumprir num dia ruim."}
      onSubmit={() => save.mutate()}
      saving={save.isPending}
      disabled={!name.trim()}
      error={save.error ?? remove.error}
      submitLabel={habit ? "Salvar" : "Criar hábito"}
    >
      {!habit && (
        <div role="radiogroup" aria-label="Tipo de hábito" className="grid grid-cols-2 gap-2">
          {([["build", "Construir", "algo para fazer"], ["avoid", "Evitar", "algo para largar"]] as const).map(([value, label, hint]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              onClick={() => setKind(value)}
              className={clsx("rounded-ctl border px-3 py-2 text-left", kind === value ? "border-gold-fg bg-gold-soft" : "border-line hover:border-text-3")}
            >
              <span className="block text-[15px] font-medium">{label}</span>
              <span className="block text-[13px] text-text-3">{hint}</span>
            </button>
          ))}
        </div>
      )}
      <Field label={kind === "avoid" ? "O que você quer evitar" : "Hábito"}>
        {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "avoid" ? "Ex.: TikTok" : "Ex.: Ler 10 páginas"} maxLength={200} autoFocus />}
      </Field>
      {kind === "build" && <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Frequência">
          {(id) => (
            <Select id={id} value={cadence} onChange={(e) => setCadence(e.target.value as "daily" | "weekly")}>
              <option value="daily">Todo dia</option>
              <option value="weekly">Algumas vezes por semana</option>
            </Select>
          )}
        </Field>
        {cadence === "weekly" && (
          <Field label="Vezes por semana">
            {(id) => (
              <Select id={id} value={target} onChange={(e) => setTarget(Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </div>}
      <Field label="Meta relacionada">
        {(id) => (
          <Select id={id} value={goal} onChange={(e) => setGoal(e.target.value)}>
            <option value="">Nenhuma</option>
            {habit?.goal && !goals.some((g) => g.id === habit.goal?.id) && <option value={habit.goal.id}>{habit.goal.name}</option>}
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Detalhes (opcional)">{(id) => <Textarea id={id} value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />}</Field>
      {habit && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line-soft">
          <label className="inline-flex items-center gap-2 text-[15px]">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-[18px] accent-[var(--gold-fg)]" />
            Ativo (desmarque para pausar sem perder o histórico)
          </label>
          <Button variant="danger" size="sm" loading={remove.isPending} onClick={() => remove.mutate()}>
            Excluir hábito
          </Button>
        </div>
      )}
    </FormSheet>
  );
}
