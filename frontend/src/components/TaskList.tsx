import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarDays, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { formatDay, todayISO } from "../lib/format";
import { useInvalidateData } from "../lib/hooks";
import type { Task } from "../lib/types";
import { Button, Input } from "./ui";

/** Campo rápido para adicionar tarefa (com prazo opcional). */
export function TaskQuickAdd({ projectId, placeholder = "Nova tarefa" }: { projectId?: string; placeholder?: string }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const invalidate = useInvalidateData();
  const add = useMutation({
    mutationFn: () => api.post<Task>("/tasks", { title, project_id: projectId ?? null, due_on: due || null }),
    onSuccess: async () => {
      setTitle("");
      setDue("");
      await invalidate();
    },
  });
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) add.mutate();
      }}
    >
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={placeholder} aria-label="Título da tarefa" className="flex-1 min-w-48" maxLength={200} />
      <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Prazo (opcional)" className="!w-40 tabular" />
      <Button type="submit" disabled={!title.trim()} loading={add.isPending} icon={<Plus className="size-4" aria-hidden />}>
        Adicionar
      </Button>
      {add.error && <p className="w-full text-danger text-[13.5px]">{add.error.message}</p>}
    </form>
  );
}

function dueTone(due: string | null, done: boolean): string {
  if (!due || done) return "text-text-3";
  const today = todayISO();
  if (due < today) return "text-danger";
  if (due === today) return "text-gold-fg";
  return "text-text-3";
}

export function TaskRow({ task, showProject }: { task: Task; showProject?: boolean }) {
  const invalidate = useInvalidateData();
  const toggle = useMutation({ mutationFn: () => api.patch(`/tasks/${task.id}`, { done: !task.done }), onSuccess: () => invalidate() });
  const remove = useMutation({ mutationFn: () => api.delete(`/tasks/${task.id}`), onSuccess: () => invalidate() });
  return (
    <li className="group flex items-start gap-3 py-2.5 border-b border-line-soft last:border-0">
      <input
        type="checkbox"
        checked={task.done}
        onChange={() => toggle.mutate()}
        disabled={toggle.isPending}
        aria-label={task.done ? `Reabrir: ${task.title}` : `Concluir: ${task.title}`}
        className="mt-[3px] size-[18px] shrink-0 accent-[var(--gold-fg)] cursor-pointer"
      />
      <div className="min-w-0 flex-1">
        <p className={clsx("text-[15px] leading-snug", task.done && "line-through text-text-3")}>{task.title}</p>
        {task.notes && <p className="text-[13px] text-text-3 line-clamp-2 whitespace-pre-wrap">{task.notes}</p>}
        <div className="flex flex-wrap gap-x-3 text-[12.5px]">
          {task.due_on && (
            <span className={clsx("inline-flex items-center gap-1 tabular", dueTone(task.due_on, task.done))}>
              <CalendarDays className="size-3" aria-hidden />
              {task.due_on === todayISO() ? "hoje" : formatDay(task.due_on, false)}
            </span>
          )}
          {showProject && task.project && (
            <Link to={task.project.href} className="text-text-3 hover:text-text">
              {task.project.name}
            </Link>
          )}
          {task.source === "inbox" && <span className="text-text-3">da caixa de entrada</span>}
        </div>
      </div>
      <button
        type="button"
        onClick={() => remove.mutate()}
        className="grid size-8 place-items-center rounded-ctl text-text-3 hover:text-danger hover:bg-danger-soft opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
        aria-label={`Excluir tarefa: ${task.title}`}
      >
        <Trash2 className="size-3.5" aria-hidden />
      </button>
    </li>
  );
}

export function TaskList({ tasks, showProject, empty }: { tasks: Task[]; showProject?: boolean; empty?: string }) {
  if (!tasks.length) return <p className="text-[14px] text-text-3 py-2">{empty ?? "Nenhuma tarefa."}</p>;
  return (
    <ul>
      {tasks.map((t) => (
        <TaskRow key={t.id} task={t} showProject={showProject} />
      ))}
    </ul>
  );
}
