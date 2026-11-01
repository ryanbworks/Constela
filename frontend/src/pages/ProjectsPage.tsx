import clsx from "clsx";
import { CalendarDays, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ProjectForm } from "../components/GrowthForms";
import { TaskList, TaskQuickAdd } from "../components/TaskList";
import { Button, EmptyState, ErrorState, PageHeader, Panel, SectionTitle, Skeleton } from "../components/ui";
import { formatDay, PROJECT_STATUS_LABELS, todayISO } from "../lib/format";
import { useProjects, useTasks } from "../lib/hooks";
import type { ProjectKind, ProjectSummary } from "../lib/types";

type Tab = "projetos" | "areas" | "tarefas";

export function ProjectsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("aba") as Tab) || "projetos";
  const [creating, setCreating] = useState<ProjectKind | null>(null);
  const navigate = useNavigate();

  return (
    <div className="max-w-[1080px]">
      <PageHeader
        title="Projetos e tarefas"
        subtitle="Projetos têm começo e fim; áreas são as partes da vida que você mantém em dia. Tarefas podem ficar soltas ou dentro de um projeto."
        actions={
          tab !== "tarefas" && (
            <Button variant="primary" onClick={() => setCreating(tab === "areas" ? "area" : "project")} icon={<Plus className="size-4" aria-hidden />}>
              {tab === "areas" ? "Nova área" : "Novo projeto"}
            </Button>
          )
        }
      />
      <div role="tablist" aria-label="Seções" className="flex gap-1 border-b border-line-soft mb-5 overflow-x-auto">
        {(
          [
            ["projetos", "Projetos"],
            ["areas", "Áreas"],
            ["tarefas", "Tarefas"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setParams(id === "projetos" ? {} : { aba: id }, { replace: true })}
            className={clsx("shrink-0 h-11 px-3 text-[15px] border-b-2 -mb-px", tab === id ? "border-gold-fg text-text" : "border-transparent text-text-2 hover:text-text")}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "tarefas" ? <TasksTab /> : <ProjectGrid kind={tab === "areas" ? "area" : "project"} onCreate={() => setCreating(tab === "areas" ? "area" : "project")} />}
      <ProjectForm open={creating !== null} onOpenChange={(o) => !o && setCreating(null)} defaultKind={creating ?? "project"} onSaved={(p) => navigate(`/projetos/${p.id}`)} />
    </div>
  );
}

function ProjectGrid({ kind, onCreate }: { kind: ProjectKind; onCreate: () => void }) {
  const { data, isLoading, error, refetch } = useProjects({ kind });
  const [showClosed, setShowClosed] = useState(false);
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-64" />;
  const open = data.filter((p) => p.status === "active" || p.status === "paused");
  const closed = data.filter((p) => p.status === "done" || p.status === "archived");
  if (!data.length) {
    return (
      <EmptyState title={kind === "area" ? "Nenhuma área ainda" : "Nenhum projeto ainda"} action={<Button variant="primary" onClick={onCreate}>{kind === "area" ? "Criar uma área" : "Criar um projeto"}</Button>}>
        {kind === "area"
          ? "Áreas são responsabilidades contínuas, como Saúde, Finanças ou Casa. Elas agrupam projetos, metas e notas."
          : "Um projeto é algo com resultado definido: “Reformar a cozinha”, “Lançar o portfólio”. Quebre em tarefas e cite pessoas com [[Nome]]."}
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {open.map((p) => (
          <ProjectCard key={p.id} project={p} />
        ))}
      </div>
      {closed.length > 0 && (
        <div>
          <Button variant="ghost" size="sm" onClick={() => setShowClosed((v) => !v)}>
            {showClosed ? "Esconder" : "Mostrar"} concluídos e arquivados ({closed.length})
          </Button>
          {showClosed && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 opacity-80">
              {closed.map((p) => (
                <ProjectCard key={p.id} project={p} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ProjectCard({ project }: { project: ProjectSummary }) {
  const total = project.open_tasks + project.done_tasks;
  const percent = total ? Math.round((project.done_tasks / total) * 100) : 0;
  const overdue = project.due_on && project.due_on < todayISO() && project.status === "active";
  return (
    <Link to={`/projetos/${project.id}`} className="group block">
      <Panel as="article" className="h-full p-4 transition-colors group-hover:border-line">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-[16px] font-semibold leading-snug line-clamp-2">{project.name}</h2>
          {project.status !== "active" && <span className="catalog !text-[10px] shrink-0">{PROJECT_STATUS_LABELS[project.status]}</span>}
        </div>
        <p className="mt-1 text-[13px] text-text-3">
          {[project.life_area, project.goal_count ? `${project.goal_count} ${project.goal_count === 1 ? "meta" : "metas"}` : null].filter(Boolean).join(" · ") || (project.kind === "area" ? "Área" : "Projeto")}
        </p>
        {total > 0 && (
          <div className="mt-3">
            <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Tarefas concluídas">
              <div className="h-full rounded-full bg-friend" style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-1 tabular text-[12.5px] text-text-3">
              {project.done_tasks}/{total} tarefas
            </p>
          </div>
        )}
        {project.due_on && (
          <p className={clsx("mt-2 inline-flex items-center gap-1 tabular text-[12.5px]", overdue ? "text-danger" : "text-text-3")}>
            <CalendarDays className="size-3" aria-hidden /> prazo {formatDay(project.due_on, false)}
          </p>
        )}
      </Panel>
    </Link>
  );
}

function TasksTab() {
  const today = todayISO();
  const open = useTasks({ done: false });
  const done = useTasks({ done: true, limit: 20 });
  const [showDone, setShowDone] = useState(false);
  const tasks = open.data ?? [];
  const overdue = tasks.filter((t) => t.due_on && t.due_on < today);
  const dueToday = tasks.filter((t) => t.due_on === today);
  const later = tasks.filter((t) => !t.due_on || t.due_on > today);
  return (
    <div className="flex flex-col gap-5 max-w-[760px]">
      <TaskQuickAdd placeholder="Nova tarefa solta" />
      {open.error && <ErrorState error={open.error} onRetry={() => open.refetch()} />}
      {open.isLoading && <Skeleton className="h-48" />}
      {open.data && !tasks.length && <EmptyState title="Nenhuma tarefa aberta">Tarefas vindas da caixa de entrada e dos projetos aparecem aqui.</EmptyState>}
      {overdue.length > 0 && (
        <Panel className="px-4 py-3">
          <SectionTitle>Atrasadas</SectionTitle>
          <TaskList tasks={overdue} showProject />
        </Panel>
      )}
      {dueToday.length > 0 && (
        <Panel className="px-4 py-3">
          <SectionTitle>Hoje</SectionTitle>
          <TaskList tasks={dueToday} showProject />
        </Panel>
      )}
      {later.length > 0 && (
        <Panel className="px-4 py-3">
          <SectionTitle>Próximas e sem prazo</SectionTitle>
          <TaskList tasks={later} showProject />
        </Panel>
      )}
      {(done.data?.length ?? 0) > 0 && (
        <div>
          <Button variant="ghost" size="sm" onClick={() => setShowDone((v) => !v)}>
            {showDone ? "Esconder" : "Mostrar"} concluídas recentes
          </Button>
          {showDone && done.data && (
            <Panel className="mt-2 px-4 py-2">
              <TaskList tasks={done.data} showProject />
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
