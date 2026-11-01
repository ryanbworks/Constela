import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, MessageCircle, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAppActions } from "../components/app-context";
import { BacklinkList } from "../components/Backlinks";
import { ProjectForm } from "../components/GrowthForms";
import { ConfirmDialog, useToast } from "../components/overlays";
import { RelatedItems } from "../components/RelatedItems";
import { TaskList, TaskQuickAdd } from "../components/TaskList";
import { Button, Checkbox, ErrorState, Panel, SectionTitle, Skeleton } from "../components/ui";
import { api } from "../lib/api";
import { formatDay, GOAL_STATUS_LABELS, PROJECT_STATUS_LABELS } from "../lib/format";
import { useInvalidateData, useProject } from "../lib/hooks";
import { RichText } from "../lib/richtext";

export function ProjectPage() {
  const { id } = useParams();
  const { data: project, isLoading, error, refetch } = useProject(id);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteTasks, setDeleteTasks] = useState(false);
  const invalidate = useInvalidateData();
  const navigate = useNavigate();
  const toast = useToast();
  const { openChat } = useAppActions();

  const setStatus = useMutation({ mutationFn: (status: string) => api.patch(`/projects/${id}`, { status }), onSuccess: () => invalidate() });
  const remove = useMutation({
    mutationFn: () => api.delete(`/projects/${id}${deleteTasks ? "?delete_tasks=true" : ""}`),
    onSuccess: async () => {
      await invalidate();
      toast({ title: "Projeto excluído" });
      navigate("/projetos");
    },
  });

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !project) return <Skeleton className="h-96 max-w-3xl" />;
  const isArea = project.kind === "area";
  const open = project.tasks.filter((t) => !t.done);
  const done = project.tasks.filter((t) => t.done);

  return (
    <div className="max-w-[1080px]">
      <Link to={isArea ? "/projetos?aba=areas" : "/projetos"} className="inline-flex items-center gap-1.5 text-[14px] text-text-2 hover:text-text mb-4">
        <ArrowLeft className="size-4" aria-hidden /> {isArea ? "Áreas" : "Projetos"}
      </Link>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
        <div className="min-w-0 flex flex-col gap-6">
          <header>
            <p className="catalog mb-1.5">
              {isArea ? "Área" : "Projeto"} · {PROJECT_STATUS_LABELS[project.status]}
              {project.life_area && ` · ${project.life_area}`}
            </p>
            <h1 className="text-[26px] sm:text-[30px] font-semibold leading-tight">{project.name}</h1>
            {project.due_on && <p className="mt-1 tabular text-[13.5px] text-text-3">Prazo: {formatDay(project.due_on)}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setEditing(true)} icon={<Pencil className="size-3.5" aria-hidden />}>
                Editar
              </Button>
              {!isArea && project.status !== "done" && (
                <Button size="sm" variant="ghost" onClick={() => setStatus.mutate("done")} icon={<CheckCircle2 className="size-3.5" aria-hidden />}>
                  Concluir projeto
                </Button>
              )}
              {project.status === "done" && (
                <Button size="sm" variant="ghost" onClick={() => setStatus.mutate("active")}>
                  Reabrir
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => openChat({ prompt: `Sobre o meu projeto “${project.name}”: ` })} icon={<MessageCircle className="size-3.5" aria-hidden />}>
                Perguntar à IA
              </Button>
            </div>
          </header>
          {project.description.trim() && <RichText text={project.description} targets={project.link_targets} />}
          <Panel className="px-4 py-3">
            <SectionTitle>
              Tarefas <span className="tabular text-[13px] font-normal text-text-3">{done.length}/{project.tasks.length}</span>
            </SectionTitle>
            <TaskQuickAdd projectId={project.id} />
            <div className="mt-2">
              <TaskList tasks={open} empty="Nenhuma tarefa aberta. Qual é o próximo passo concreto?" />
            </div>
            {done.length > 0 && (
              <details className="mt-2">
                <summary className="cursor-pointer text-[13.5px] text-text-2 py-1">Concluídas ({done.length})</summary>
                <TaskList tasks={done} />
              </details>
            )}
          </Panel>
        </div>
        <aside className="flex flex-col gap-4">
          {project.goals.length > 0 && (
            <Panel className="p-4">
              <h2 className="catalog mb-2">Metas</h2>
              <ul className="flex flex-col gap-2">
                {project.goals.map((g) => (
                  <li key={g.id}>
                    <Link to={`/metas?abrir=${g.id}`} className="block rounded-ctl -mx-2 px-2 py-1.5 hover:bg-surface-2">
                      <span className="flex justify-between gap-2 text-[14.5px]">
                        <span className="truncate">{g.name}</span>
                        <span className="tabular text-text-3 text-[13px]">{g.progress}%</span>
                      </span>
                      <span className="block text-[12px] text-text-3">{GOAL_STATUS_LABELS[g.status]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel className="p-4">
            <h2 className="catalog mb-2">Mencionado em</h2>
            {project.backlinks.length ? <BacklinkList items={project.backlinks} /> : <p className="text-[14px] text-text-3">Escreva [[{project.name}]] em notas ou no diário para ligar ao projeto.</p>}
          </Panel>
          <RelatedItems type="project" id={project.id} className="px-1" />
          <Button variant="danger" size="sm" className="self-start" onClick={() => setConfirmDelete(true)} icon={<Trash2 className="size-3.5" aria-hidden />}>
            Excluir {isArea ? "área" : "projeto"}
          </Button>
        </aside>
      </div>
      <ProjectForm open={editing} onOpenChange={setEditing} project={project} />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Excluir “${project.name}”?`}
        description="O projeto e seus links serão apagados. Metas ligadas a ele continuam, sem projeto."
        confirmLabel="Excluir"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      >
        {project.tasks.length > 0 && (
          <div className="mt-4">
            <Checkbox checked={deleteTasks} onChange={setDeleteTasks} label={`Excluir também as ${project.tasks.length} tarefa(s) (senão elas ficam soltas)`} />
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
