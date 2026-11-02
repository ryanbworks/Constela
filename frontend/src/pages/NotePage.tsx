import { useMutation } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ArrowLeft, ExternalLink, Layers, MessageCircle, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAppActions } from "../components/app-context";
import { BacklinkList } from "../components/Backlinks";
import { CardGenerateSheet } from "../components/Flashcards";
import { NoteEditor } from "../components/NoteEditor";
import { ConfirmDialog, useToast } from "../components/overlays";
import { RelatedItems, TypeBadge } from "../components/RelatedItems";
import { Button, ErrorState, Panel, Skeleton } from "../components/ui";
import { api } from "../lib/api";
import { formatDateTime, NOTE_KIND_LABELS } from "../lib/format";
import { useInvalidateData, useNote, useSubjects } from "../lib/hooks";
import { RichText } from "../lib/richtext";

export function NotePage() {
  const { id } = useParams();
  const { data: note, isLoading, error, refetch } = useNote(id);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [makingCards, setMakingCards] = useState(false);
  const { data: subjects = [] } = useSubjects();
  const invalidate = useInvalidateData();
  const navigate = useNavigate();
  const toast = useToast();
  const { openChat } = useAppActions();

  const patch = useMutation({
    mutationFn: (changes: object) => api.patch(`/notes/${id}`, changes),
    onSuccess: () => invalidate(),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/notes/${id}`),
    onSuccess: async () => {
      await invalidate();
      toast({ title: "Nota excluída definitivamente" });
      navigate("/notas");
    },
  });

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !note) return <Skeleton className="h-96 max-w-3xl" />;

  return (
    <div className="max-w-[1080px]">
      <Link to="/notas" className="inline-flex items-center gap-1.5 text-[14px] text-text-2 hover:text-text mb-4">
        <ArrowLeft className="size-4" aria-hidden /> Notas
      </Link>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
        <article className="min-w-0">
          <header className="mb-5">
            <p className="catalog mb-1.5">
              {NOTE_KIND_LABELS[note.kind]}
              {note.archived && " · arquivada"}
            </p>
            <h1 className="text-[26px] sm:text-[30px] font-semibold leading-tight">{note.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-text-3">
              {note.tags.map((t) => (
                <Link key={t} to={`/notas?etiqueta=${encodeURIComponent(t)}`} className="hover:text-text">
                  #{t}
                </Link>
              ))}
              <span className="tabular">Atualizada {formatDateTime(note.updated_at)}</span>
            </div>
          </header>
          <div className="flex flex-wrap gap-2 mb-6">
            <Button size="sm" onClick={() => setEditing(true)} icon={<Pencil className="size-3.5" aria-hidden />}>
              Editar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => patch.mutate({ pinned: !note.pinned })} icon={note.pinned ? <PinOff className="size-3.5" aria-hidden /> : <Pin className="size-3.5" aria-hidden />}>
              {note.pinned ? "Desafixar" : "Fixar"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => patch.mutate({ archived: !note.archived })} icon={note.archived ? <ArchiveRestore className="size-3.5" aria-hidden /> : <Archive className="size-3.5" aria-hidden />}>
              {note.archived ? "Desarquivar" : "Arquivar"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => openChat({ prompt: `Sobre a minha nota “${note.title}”: ` })} icon={<MessageCircle className="size-3.5" aria-hidden />}>
              Perguntar à IA
            </Button>
            {subjects.length > 0 && note.body.trim().length >= 40 && (
              <Button size="sm" variant="ghost" onClick={() => setMakingCards(true)} icon={<Layers className="size-3.5" aria-hidden />}>
                Criar flashcards
              </Button>
            )}
          </div>
          {makingCards && <CardGenerateSheet subjects={subjects} noteId={note.id} noteTitle={note.title} onClose={() => setMakingCards(false)} />}
          {note.body.trim() ? <RichText text={note.body} targets={note.link_targets} /> : <p className="text-text-3">Nota sem texto.</p>}
          {note.source_url && (
            <a href={note.source_url} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-1.5 text-[14px] text-text-2 hover:text-text break-all">
              <ExternalLink className="size-4 shrink-0" aria-hidden /> {note.source_url}
            </a>
          )}
          {note.missing_links.length > 0 && (
            <p className="mt-6 text-[13.5px] text-text-3">
              Links sem correspondência: {note.missing_links.map((n) => `[[${n}]]`).join(", ")}. Cadastre a pessoa ou crie uma nota com esse título para ligar.
            </p>
          )}
        </article>

        <aside className="flex flex-col gap-4">
          {note.links.length > 0 && (
            <Panel className="p-4">
              <h2 className="catalog mb-2">Cita</h2>
              <ul className="flex flex-col">
                {note.links.map((l) => (
                  <li key={l.id}>
                    <Link to={l.href} className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3 rounded-ctl -mx-2 px-2 py-1.5 hover:bg-surface-2">
                      <TypeBadge type={l.type} label={l.type_label} />
                      <span className="min-w-0">
                        <span className="block truncate text-[14.5px]">{l.name}</span>
                        <span className="block text-[12px] text-text-3">{l.type_label}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel className="p-4">
            <h2 className="catalog mb-2">Mencionada em</h2>
            {note.backlinks.length ? <BacklinkList items={note.backlinks} /> : <p className="text-[14px] text-text-3">Nenhum texto cita esta nota ainda. Escreva [[{note.title}]] em outra nota ou no diário.</p>}
          </Panel>
          <RelatedItems type="note" id={note.id} className="px-1" />
          <Button variant="danger" size="sm" className="self-start" onClick={() => setConfirmDelete(true)} icon={<Trash2 className="size-3.5" aria-hidden />}>
            Excluir nota
          </Button>
        </aside>
      </div>

      <NoteEditor open={editing} onOpenChange={setEditing} note={note} />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Excluir esta nota?"
        description="A nota e os links dela serão apagados definitivamente. Textos que a citam continuam, com o link marcado como não encontrado."
        confirmLabel="Excluir"
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
