import { useMutation } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { NOTE_KIND_LABELS } from "../lib/format";
import { useInvalidateData, useNoteTags } from "../lib/hooks";
import type { NoteDetail, NoteKind } from "../lib/types";
import { LinkEditor, type LinkEditorHandle } from "./LinkEditor";
import { Sheet, useToast } from "./overlays";
import { TagInput } from "./TagInput";
import { Button, Checkbox, Field, Input, Select } from "./ui";

export interface NoteDraft {
  title?: string;
  body?: string;
  kind?: NoteKind;
  tags?: string[];
  source_url?: string | null;
}

/** Criar ou editar uma nota. Com ``note``, edita; com ``initial``, começa preenchido (ex.: da caixa de entrada). */
export function NoteEditor({
  open,
  onOpenChange,
  note,
  initial,
  onSaved,
  saveLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  note?: NoteDetail;
  initial?: NoteDraft;
  onSaved?: (note: NoteDetail) => void;
  saveLabel?: string;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<NoteKind>("note");
  const [tags, setTags] = useState<string[]>([]);
  const [pinned, setPinned] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const editor = useRef<LinkEditorHandle>(null);
  const { data: allTags = [] } = useNoteTags();
  const invalidate = useInvalidateData();
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    setTitle(note?.title ?? initial?.title ?? "");
    setBody(note?.body ?? initial?.body ?? "");
    setKind(note?.kind ?? initial?.kind ?? "note");
    setTags(note?.tags ?? initial?.tags ?? []);
    setPinned(note?.pinned ?? false);
    setUrl(note?.source_url ?? initial?.source_url ?? "");
    setError(null);
  }, [open, note, initial]);

  const save = useMutation({
    mutationFn: () => {
      const payload = { title, body, kind, tags, pinned, source_url: url.trim() || null };
      return note ? api.patch<NoteDetail>(`/notes/${note.id}`, payload) : api.post<NoteDetail>("/notes", payload);
    },
    onSuccess: async (saved) => {
      await invalidate();
      onOpenChange(false);
      toast({ title: note ? "Nota atualizada" : "Nota criada", description: saved.missing_links.length ? `Sem correspondência: ${saved.missing_links.join(", ")}` : undefined });
      onSaved?.(saved);
    },
    onError: (e: Error) => setError(e.message),
  });

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={note ? "Editar nota" : "Nova nota"}
      description="Escreva [[ para ligar pessoas, notas, projetos e metas."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={!title.trim()} onClick={() => save.mutate()}>
            {saveLabel ?? (note ? "Salvar nota" : "Criar nota")}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) save.mutate();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
          <Field label="Título">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus />}</Field>
          <Field label="Tipo">
            {(id) => (
              <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as NoteKind)}>
                {(Object.keys(NOTE_KIND_LABELS) as NoteKind[]).map((k) => (
                  <option key={k} value={k}>
                    {NOTE_KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="note-body" className="text-[13.5px] font-medium text-text-2">
              Texto
            </label>
            <Button size="sm" variant="ghost" onClick={() => editor.current?.insertLink()} icon={<Link2 className="size-3.5" aria-hidden />}>
              Inserir link
            </Button>
          </div>
          <LinkEditor
            id="note-body"
            ref={editor}
            value={body}
            onChange={setBody}
            rows={10}
            placeholder={"Escreva livremente. Markdown leve: # título, - lista, **negrito**.\nEx.: Conversei com [[Marina]] sobre o [[Projeto Casa]]."}
            className="min-h-48 font-[inherit]"
          />
        </div>
        <TagInput label="Etiquetas" value={tags} onChange={setTags} suggestions={allTags.map((t) => t.tag)} placeholder="Ex.: leitura, trabalho" />
        <Field label="Link de origem (opcional)">{(id) => <Input id={id} type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />}</Field>
        <Checkbox checked={pinned} onChange={setPinned} label="Fixar no topo da lista de notas" />
        {error && <p className="text-danger text-[14px]" role="alert">{error}</p>}
      </form>
    </Sheet>
  );
}
