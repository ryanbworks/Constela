import { useMutation } from "@tanstack/react-query";
import { Check, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { formatDateTime, formatDay, MEMORY_KIND_LABELS, SOURCE_LABELS } from "../lib/format";
import { useInvalidateData, useMemory } from "../lib/hooks";
import type { MemoryKind } from "../lib/types";
import { ConfirmDialog, Sheet, useToast } from "./overlays";
import { PeoplePicker } from "./PeoplePicker";
import { RelatedItems } from "./RelatedItems";
import { Avatar, Button, Checkbox, ErrorState, Field, Input, Select, Spinner, Stamp, Textarea } from "./ui";

export function MemoryDetail({ memoryId, onClose }: { memoryId: string | null; onClose: () => void }) {
  const { data: memory, isLoading, error } = useMemory(memoryId ?? undefined);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [content, setContent] = useState("");
  const [people, setPeople] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<MemoryKind>("note");
  const [important, setImportant] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const invalidate = useInvalidateData();
  const toast = useToast();

  useEffect(() => {
    setEditing(false);
    setFormError(null);
  }, [memoryId]);

  const startEdit = () => {
    if (!memory) return;
    setContent(memory.content);
    setPeople(memory.people.map((p) => p.id));
    setDate(memory.occurred_on ?? "");
    setKind(memory.kind);
    setImportant(memory.important);
    setEditing(true);
  };

  const save = useMutation({
    mutationFn: () => api.patch(`/memories/${memoryId}`, { content, person_ids: people, occurred_on: date || null, kind, important }),
    onSuccess: async () => {
      await invalidate();
      setEditing(false);
      toast({ title: "Memória atualizada", description: "A versão anterior ficou no histórico." });
    },
    onError: (e: Error) => setFormError(e.message),
  });
  const confirm = useMutation({
    mutationFn: () => api.post(`/memories/${memoryId}/confirm`),
    onSuccess: () => invalidate(),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/memories/${memoryId}`),
    onSuccess: async () => {
      setConfirmDelete(false);
      onClose();
      await invalidate();
      toast({ title: "Memória excluída definitivamente" });
    },
  });

  return (
    <>
      <Sheet
        open={Boolean(memoryId)}
        onOpenChange={(open) => !open && onClose()}
        title={editing ? "Editar memória" : memory ? MEMORY_KIND_LABELS[memory.kind] : "Memória"}
        size="lg"
        footer={
          memory &&
          (editing ? (
            <>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={() => save.mutate()} loading={save.isPending} disabled={!content.trim()}>
                Salvar
              </Button>
            </>
          ) : (
            <>
              <Button variant="danger" onClick={() => setConfirmDelete(true)} icon={<Trash2 className="size-4" aria-hidden />}>
                Excluir
              </Button>
              {memory.status !== "confirmed" && (
                <Button onClick={() => confirm.mutate()} loading={confirm.isPending} icon={<Check className="size-4" aria-hidden />}>
                  Confirmar como fato
                </Button>
              )}
              <Button variant="primary" onClick={startEdit} icon={<Pencil className="size-4" aria-hidden />}>
                Editar
              </Button>
            </>
          ))
        }
      >
        {isLoading && <Spinner />}
        {error && <ErrorState error={error} />}
        {memory && !editing && (
          <div className="flex flex-col gap-5">
            <p className="text-[16.5px] leading-relaxed whitespace-pre-wrap max-w-[65ch]">{memory.content}</p>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-2 text-[14.5px]">
              <dt className="text-text-3">Quando</dt>
              <dd>
                {memory.occurred_on ? formatDay(memory.occurred_on) : <span className="text-text-3">não informado</span>}
                {memory.occurred_text && <span className="text-text-3"> (“{memory.occurred_text}”)</span>}
              </dd>
              <dt className="text-text-3">Estado</dt>
              <dd className="flex items-center gap-2">
                <Stamp key={memory.status} status={memory.status} className="stamp-in" />
                {memory.important && <span className="text-gold-fg">Importante</span>}
              </dd>
              <dt className="text-text-3">Origem</dt>
              <dd>{SOURCE_LABELS[memory.source] ?? memory.source}</dd>
              <dt className="text-text-3">Registrada</dt>
              <dd className="tabular text-[13.5px]">{formatDateTime(memory.created_at)}</dd>
              <dt className="text-text-3">Pessoas</dt>
              <dd className="flex flex-wrap gap-2">
                {memory.people.length === 0 && <span className="text-text-3">nenhuma vinculada</span>}
                {memory.people.map((p) => (
                  <Link key={p.id} to={`/pessoas/${p.id}`} onClick={onClose} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 pl-1 pr-2.5 py-0.5 hover:bg-surface-3">
                    <Avatar name={p.name} photoUrl={p.photo_url} size={22} />
                    {p.name}
                  </Link>
                ))}
              </dd>
            </dl>
            {memory.revisions.length > 1 && (
              <details className="group rounded-ctl border border-line-soft px-4 py-3">
                <summary className="flex items-center gap-2 cursor-pointer list-none text-[14.5px] text-text-2 select-none [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
                  Histórico de alterações ({memory.revisions.length})
                </summary>
                <ol className="mt-3 flex flex-col gap-3">
                  {[...memory.revisions].reverse().map((r) => (
                    <li key={r.id} className="text-[14px]">
                      <p className="tabular text-[12.5px] text-text-3">
                        {formatDateTime(r.created_at)} · {r.change_type === "created" ? "criada" : "editada"}
                      </p>
                      <p className="text-text-2 mt-0.5 line-clamp-3">{String(r.snapshot.content ?? "")}</p>
                    </li>
                  ))}
                </ol>
              </details>
            )}
            <RelatedItems type="memory" id={memory.id} onNavigate={onClose} />
          </div>
        )}
        {memory && editing && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            <Field label="Conteúdo">{(id) => <Textarea id={id} value={content} onChange={(e) => setContent(e.target.value)} rows={5} />}</Field>
            <PeoplePicker value={people} onChange={setPeople} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Data do acontecimento">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
              <Field label="Tipo">
                {(id) => (
                  <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as MemoryKind)}>
                    <option value="note">Anotação</option>
                    <option value="event">Acontecimento</option>
                    <option value="fact">Fato</option>
                  </Select>
                )}
              </Field>
            </div>
            <Checkbox checked={important} onChange={setImportant} label="Importante" />
            {formError && (
              <p role="alert" className="text-danger text-[14.5px]">
                {formError}
              </p>
            )}
          </form>
        )}
      </Sheet>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Excluir esta memória?"
        description="A exclusão é definitiva: a memória, seu histórico e as cópias usadas pela IA são apagados do banco. Isso não pode ser desfeito."
        confirmLabel="Excluir definitivamente"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
