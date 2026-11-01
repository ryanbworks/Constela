import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { ExternalLink, Inbox, ListTodo, NotebookPen, Share2, Sparkles, StickyNote, Trash2, Undo2, UserRound } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { useAppActions } from "../components/app-context";
import { NoteEditor, type NoteDraft } from "../components/NoteEditor";
import { useToast } from "../components/overlays";
import { Button, EmptyState, ErrorState, PageHeader, Panel, Skeleton, Textarea } from "../components/ui";
import { api } from "../lib/api";
import { relativeTime } from "../lib/format";
import { useAIStatus, useInbox, useInboxTypes, useInvalidateData } from "../lib/hooks";
import type { InboxItem, InboxSuggestion, InboxType, NoteDetail, NoteKind } from "../lib/types";

export const INBOX_TYPE_LABELS: Record<InboxType, string> = {
  note: "Nota",
  idea: "Ideia",
  reference: "Referência",
  reflection: "Reflexão",
  journal: "Diário de hoje",
  memory: "Fato sobre pessoa",
  task: "Tarefa",
};

const NOTE_LIKE: InboxType[] = ["note", "idea", "reference", "reflection"];

/** Aonde levar o que o item virou. */
function processedHref(item: InboxItem): string | null {
  if (!item.processed_id && item.processed_type !== "journal") return item.processed_type === "memory" ? "/memorias" : null;
  switch (item.processed_type) {
    case "note":
      return `/notas/${item.processed_id}`;
    case "journal":
      return `/diario?dia=${(item.processed_at ?? item.created_at).slice(0, 10)}`;
    case "memory":
      return `/memorias?abrir=${item.processed_id}`;
    case "task":
      return "/projetos?aba=tarefas";
    default:
      return null;
  }
}

export function InboxPage() {
  const [tab, setTab] = useState<"open" | "processed">("open");
  const open = useInbox("open");
  const processed = useInbox("processed");
  const current = tab === "open" ? open : processed;

  return (
    <div className="max-w-[860px]">
      <PageHeader
        title="Caixa de entrada"
        subtitle="Capture agora, decida depois. Compartilhe links e textos de qualquer app do celular para cá (com o Mental instalado como app)."
      />
      <QuickCapture />
      <div role="tablist" aria-label="Itens" className="flex gap-1 border-b border-line-soft mt-6 mb-4">
        {(["open", "processed"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={clsx("h-11 px-3 text-[15px] border-b-2 -mb-px", tab === t ? "border-gold-fg text-text" : "border-transparent text-text-2 hover:text-text")}
          >
            {t === "open" ? "Para organizar" : "Organizados"}
            {t === "open" && open.data && open.data.length > 0 && <span className="ml-1.5 tabular text-[13px] text-text-3">{open.data.length}</span>}
          </button>
        ))}
      </div>
      {current.error && <ErrorState error={current.error} onRetry={() => current.refetch()} />}
      {current.isLoading && <Skeleton className="h-64" />}
      {current.data && current.data.length === 0 && (
        <EmptyState title={tab === "open" ? "Caixa de entrada vazia" : "Nada organizado ainda"}>
          {tab === "open"
            ? "Tudo organizado. Anote qualquer coisa no campo acima: uma ideia, um link, algo que alguém contou. Você decide depois se vira nota, diário, tarefa ou memória."
            : "Itens que viraram notas, memórias ou entradas do diário aparecem aqui."}
        </EmptyState>
      )}
      <ul className="stagger flex flex-col gap-3">
        {current.data?.map((item) => (
          <li key={item.id}>{tab === "open" ? <OpenItem item={item} /> : <ProcessedItem item={item} />}</li>
        ))}
      </ul>
    </div>
  );
}

function QuickCapture() {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const invalidate = useInvalidateData();
  const add = useMutation({
    mutationFn: () => {
      const trimmed = text.trim();
      const onlyUrl = /^https?:\/\/\S+$/.test(trimmed);
      return api.post<InboxItem>("/inbox", onlyUrl ? { url: trimmed } : { content: trimmed });
    },
    onSuccess: async () => {
      setText("");
      await invalidate();
      ref.current?.focus();
    },
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) add.mutate();
      }}
      className="flex flex-col gap-2"
    >
      <label htmlFor="inbox-capture" className="sr-only">
        Nova captura
      </label>
      <Textarea
        id="inbox-capture"
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        className="min-h-0"
        placeholder="O que está na sua cabeça? Uma ideia, um link, algo para lembrar…"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && text.trim()) {
            e.preventDefault();
            add.mutate();
          }
        }}
        autoFocus
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] text-text-3">Enter guarda · Shift+Enter quebra a linha</span>
        <Button type="submit" variant="primary" size="sm" disabled={!text.trim()} loading={add.isPending} icon={<Inbox className="size-3.5" aria-hidden />}>
          Guardar
        </Button>
      </div>
      {add.error && <p className="text-danger text-[14px]">{add.error.message}</p>}
    </form>
  );
}

function OpenItem({ item }: { item: InboxItem }) {
  const { data: ai } = useAIStatus();
  const aiReady = Boolean(ai?.available && ai.model_installed);
  const { data: available } = useInboxTypes();
  const canTask = available?.types.includes("task") ?? false;
  const [noteDraft, setNoteDraft] = useState<NoteDraft | null>(null);
  const { openCapture } = useAppActions();
  const invalidate = useInvalidateData();
  const toast = useToast();

  const suggest = useMutation({ mutationFn: () => api.post<InboxItem>(`/inbox/${item.id}/suggest`), onSuccess: () => invalidate() });
  const convert = useMutation({
    mutationFn: (body: { type: string; title?: string; tags?: string[] }) => api.post<InboxItem>(`/inbox/${item.id}/convert`, body),
    onSuccess: async (result) => {
      await invalidate();
      toast({ title: `Organizado como ${INBOX_TYPE_LABELS[(result.processed_type ?? "note") as InboxType]?.toLowerCase() ?? "nota"}` });
    },
  });
  const processed = useMutation({
    mutationFn: (body: { type: string; ref_id: string | null }) => api.post(`/inbox/${item.id}/processed`, body),
    onSuccess: () => invalidate(),
  });
  const discard = useMutation({
    mutationFn: () => api.delete(`/inbox/${item.id}`),
    onSuccess: async () => {
      await invalidate();
      toast({ title: "Item descartado" });
    },
  });

  const text = [item.content, item.url].filter(Boolean).join("\n");
  const aboutPerson = () =>
    openCapture({ text, onSaved: ({ memoryId }) => processed.mutate({ type: "memory", ref_id: memoryId }) });
  const asNote = (kind: NoteKind = "note", suggestion?: InboxSuggestion | null) =>
    setNoteDraft({
      title: suggestion?.title || item.title || item.content.split("\n").find((l) => l.trim())?.slice(0, 80) || "Sem título",
      body: item.content,
      kind,
      tags: suggestion?.tags ?? [],
      source_url: item.url,
    });

  const accept = (s: InboxSuggestion) => {
    if (s.type === "memory") aboutPerson();
    else convert.mutate({ type: s.type, title: s.title, tags: s.tags });
  };
  const busy = convert.isPending || discard.isPending || processed.isPending;

  return (
    <Panel as="article" className="p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {item.title && item.title !== item.content && <p className="font-semibold text-[15.5px] mb-0.5">{item.title}</p>}
          {item.content && <p className="text-[15.5px] leading-relaxed whitespace-pre-wrap break-words line-clamp-6">{item.content}</p>}
          {item.url && (
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-[14px] text-gold-fg hover:underline break-all">
              <ExternalLink className="size-3.5 shrink-0" aria-hidden /> {item.url}
            </a>
          )}
          <p className="mt-1.5 flex items-center gap-2 text-[12.5px] text-text-3">
            {item.source === "share" && (
              <span className="inline-flex items-center gap-1">
                <Share2 className="size-3" aria-hidden /> compartilhado
              </span>
            )}
            <span>{relativeTime(item.created_at)}</span>
          </p>
        </div>
        <button type="button" onClick={() => discard.mutate()} disabled={busy} className="grid size-9 place-items-center rounded-ctl text-text-3 hover:text-danger hover:bg-danger-soft shrink-0" aria-label="Descartar item" title="Descartar">
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>

      {item.suggestion && (
        <div className="mt-3 rounded-ctl border border-dashed border-gold-fg/60 bg-gold-soft px-3 py-2.5">
          <p className="text-[14px]">
            <Sparkles className="inline size-3.5 mr-1 -mt-0.5 text-gold-fg" aria-hidden />
            <span className="font-medium">Sugestão: {INBOX_TYPE_LABELS[item.suggestion.type]}</span>
            {item.suggestion.title && <span className="text-text-2"> · “{item.suggestion.title}”</span>}
            {item.suggestion.tags.length > 0 && <span className="text-text-3"> · {item.suggestion.tags.map((t) => `#${t}`).join(" ")}</span>}
          </p>
          {item.suggestion.reason && <p className="text-[13px] text-text-2 mt-0.5">{item.suggestion.reason}</p>}
          {item.suggestion.people.length > 0 && <p className="text-[13px] text-text-3 mt-0.5">Cita: {item.suggestion.people.map((p) => p.name).join(", ")}</p>}
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="primary" disabled={busy || (item.suggestion.type === "task" && !canTask)} loading={convert.isPending} onClick={() => accept(item.suggestion!)}>
              Aceitar
            </Button>
            {NOTE_LIKE.includes(item.suggestion.type) && (
              <Button size="sm" variant="ghost" onClick={() => asNote(item.suggestion!.type as NoteKind, item.suggestion)}>
                Ajustar antes
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {aiReady && !item.suggestion && (
          <Button size="sm" variant="ghost" loading={suggest.isPending} disabled={busy} onClick={() => suggest.mutate()} icon={<Sparkles className="size-3.5" aria-hidden />}>
            Sugerir destino
          </Button>
        )}
        <Button size="sm" disabled={busy} onClick={() => asNote("note")} icon={<StickyNote className="size-3.5" aria-hidden />}>
          Virar nota…
        </Button>
        <Button size="sm" disabled={busy} onClick={() => convert.mutate({ type: "journal" })} icon={<NotebookPen className="size-3.5" aria-hidden />}>
          No diário
        </Button>
        <Button size="sm" disabled={busy} onClick={aboutPerson} icon={<UserRound className="size-3.5" aria-hidden />}>
          Sobre uma pessoa…
        </Button>
        {canTask && (
          <Button size="sm" disabled={busy} onClick={() => convert.mutate({ type: "task", title: item.suggestion?.title })} icon={<ListTodo className="size-3.5" aria-hidden />}>
            Tarefa
          </Button>
        )}
      </div>
      {(suggest.error || convert.error) && <p className="mt-2 text-danger text-[13.5px]">{(suggest.error ?? convert.error)?.message}</p>}
      {suggest.isPending && <p className="mt-2 text-[13px] text-text-3">A IA está lendo o item…</p>}

      <NoteEditor
        open={noteDraft !== null}
        onOpenChange={(o) => !o && setNoteDraft(null)}
        initial={noteDraft ?? undefined}
        saveLabel="Criar nota e organizar"
        onSaved={(note: NoteDetail) => processed.mutate({ type: "note", ref_id: note.id })}
      />
    </Panel>
  );
}

function ProcessedItem({ item }: { item: InboxItem }) {
  const invalidate = useInvalidateData();
  const reopen = useMutation({ mutationFn: () => api.post(`/inbox/${item.id}/reopen`), onSuccess: () => invalidate() });
  const remove = useMutation({ mutationFn: () => api.delete(`/inbox/${item.id}`), onSuccess: () => invalidate() });
  const href = processedHref(item);
  const label = INBOX_TYPE_LABELS[(item.processed_type ?? "note") as InboxType] ?? item.processed_type;
  return (
    <Panel as="article" className="p-4 flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] text-text-2 line-clamp-2 whitespace-pre-wrap">{item.title || item.content || item.url}</p>
        <p className="mt-1 text-[12.5px] text-text-3">
          Virou{" "}
          {href ? (
            <Link to={href} className="text-text-2 hover:text-text underline underline-offset-2">
              {label?.toLowerCase()}
            </Link>
          ) : (
            label?.toLowerCase()
          )}{" "}
          · {item.processed_at ? relativeTime(item.processed_at) : ""}
        </p>
      </div>
      <Button size="sm" variant="ghost" onClick={() => reopen.mutate()} icon={<Undo2 className="size-3.5" aria-hidden />}>
        Reabrir
      </Button>
      <button type="button" onClick={() => remove.mutate()} className="grid size-8 place-items-center rounded-ctl text-text-3 hover:text-danger hover:bg-danger-soft" aria-label="Apagar do histórico" title="Apagar do histórico">
        <Trash2 className="size-4" aria-hidden />
      </button>
    </Panel>
  );
}

