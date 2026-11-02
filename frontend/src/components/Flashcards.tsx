import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { formatDay, plural, todayISO } from "../lib/format";
import { useFlashcards, useInvalidateData } from "../lib/hooks";
import type { CardGeneration, Flashcard, GeneratedCard, Subject } from "../lib/types";
import { AIProgress } from "./AIProgress";
import { Sheet, useToast } from "./overlays";
import { Button, Checkbox, Field, IconButton, Input, Select, Spinner, Textarea } from "./ui";

/** "hoje", "3 d", "2 meses", "1 ano": quando o card volta. */
export function intervalLabel(days: number): string {
  if (days <= 0) return "hoje";
  if (days < 30) return `${days} d`;
  if (days < 365) {
    const months = Math.round(days / 30);
    return months === 1 ? "1 mês" : `${months} meses`;
  }
  const years = Math.round(days / 365);
  return years === 1 ? "1 ano" : `${years} anos`;
}

// ------------------------------------------------------------------ criar card
export function CardFormSheet({ subjects, subjectId, onClose }: { subjects: Subject[]; subjectId?: string; onClose: () => void }) {
  const [form, setForm] = useState({ subject_id: subjectId ?? subjects[0]?.id ?? "", front: "", back: "" });
  const [count, setCount] = useState(0);
  const invalidate = useInvalidateData();
  const save = useMutation({
    mutationFn: () => api.post<Flashcard>("/flashcards", form),
    onSuccess: async () => {
      setCount((c) => c + 1);
      setForm((f) => ({ ...f, front: "", back: "" }));
      await invalidate();
    },
  });
  const valid = form.subject_id && form.front.trim() && form.back.trim();
  const set = (field: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: e.target.value }));
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title="Novo flashcard"
      description={count ? `${plural(count, "card criado", "cards criados")}. Continue ou feche quando terminar.` : "Uma pergunta na frente, a resposta no verso."}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{count ? "Concluir" : "Cancelar"}</Button>
          <Button variant="primary" disabled={!valid} loading={save.isPending} onClick={() => save.mutate()}>Criar card</Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(); }}>
        {!subjectId && (
          <Field label="Matéria">
            {(id) => (
              <Select id={id} value={form.subject_id} onChange={set("subject_id")}>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            )}
          </Field>
        )}
        <Field label="Frente (pergunta)">{(id) => <Textarea id={id} rows={2} value={form.front} onChange={set("front")} autoFocus />}</Field>
        <Field label="Verso (resposta)">{(id) => <Textarea id={id} rows={3} value={form.back} onChange={set("back")} />}</Field>
        {save.error && <p role="alert" className="text-[13.5px] text-danger">{save.error.message}</p>}
      </form>
    </Sheet>
  );
}

// --------------------------------------------------------- gerar com a IA
type Draft = GeneratedCard & { include: boolean };

/**
 * Cards tirados do seu material. Cada card mostra o trecho que o sustenta; os sem trecho
 * já foram descartados pelo servidor. Nada é salvo até você confirmar.
 */
export function CardGenerateSheet({ subjects, subjectId, noteId, noteTitle, onClose }: {
  subjects: Subject[];
  subjectId?: string;
  noteId?: string;
  noteTitle?: string;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [target, setTarget] = useState(subjectId ?? subjects[0]?.id ?? "");
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [result, setResult] = useState<CardGeneration | null>(null);
  const invalidate = useInvalidateData();
  const toast = useToast();
  const generate = useMutation({
    mutationFn: () => api.post<CardGeneration>("/flashcards/generate", noteId ? { note_id: noteId } : { text }),
    onSuccess: (data) => {
      setResult(data);
      setDrafts(data.cards.map((c) => ({ ...c, include: true })));
    },
  });
  const chosen = drafts?.filter((d) => d.include && d.front.trim() && d.back.trim()) ?? [];
  const save = useMutation({
    mutationFn: () => api.post("/flashcards/batch", {
      subject_id: target,
      source_type: noteId ? "note" : "text",
      source_id: noteId ?? null,
      cards: chosen.map(({ front, back, quote }) => ({ front, back, quote })),
    }),
    onSuccess: async () => {
      await invalidate();
      toast({ title: plural(chosen.length, "card salvo", "cards salvos"), description: "Eles já entram na revisão de hoje." });
      onClose();
    },
  });
  const patchDraft = (i: number, change: Partial<Draft>) => setDrafts((all) => all && all.map((d, j) => (j === i ? { ...d, ...change } : d)));

  const canGenerate = Boolean(noteId) || text.trim().length >= 40;
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title="Criar flashcards com a IA"
      description={noteId ? `A partir da nota “${noteTitle}”.` : "Cole o seu material: resumo, anotação de aula, lista de vocabulário."}
      size="lg"
      footer={
        drafts ? (
          <>
            <Button variant="ghost" onClick={() => { setDrafts(null); setResult(null); }}>Gerar de novo</Button>
            <Button variant="primary" disabled={!chosen.length || !target} loading={save.isPending} onClick={() => save.mutate()}>
              Salvar {plural(chosen.length, "card", "cards")}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button variant="primary" disabled={!canGenerate || generate.isPending} loading={generate.isPending} onClick={() => generate.mutate()} icon={<Sparkles className="size-4" aria-hidden />}>
              Gerar cards
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Matéria">
          {(id) => (
            <Select id={id} value={target} onChange={(e) => setTarget(e.target.value)}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          )}
        </Field>

        {!drafts && !noteId && (
          <Field label="Material" hint="A IA usa só este texto: cada card cita o trecho de onde saiu.">
            {(id) => <Textarea id={id} rows={9} value={text} onChange={(e) => setText(e.target.value)} disabled={generate.isPending} />}
          </Field>
        )}

        {generate.isPending && (
          <AIProgress label="A IA está lendo o material e montando os cards…" hint="Com textos longos ou com a IA Normal, isso pode levar alguns minutos." />
        )}
        {generate.error && <p role="alert" className="text-[14px] text-danger">{generate.error.message}</p>}

        {drafts && result && (
          <div className="flex flex-col gap-3">
            <p className="text-[14px] text-text-2">
              {drafts.length ? `${plural(drafts.length, "card sugerido", "cards sugeridos")}. Edite ou desmarque o que não quiser.` : "Nenhum card passou na checagem."}
              {result.dropped > 0 && ` ${plural(result.dropped, "card foi descartado", "cards foram descartados")} por não citar o seu texto.`}
              {result.ai && <span className="text-text-3"> · {result.ai.label} · {result.ai.model}</span>}
            </p>
            <ol className="flex flex-col gap-3">
              {drafts.map((d, i) => (
                <li key={i} className={clsx("rounded-ctl border px-3 py-3 flex flex-col gap-2", d.include ? "border-line" : "border-line-soft opacity-60")}>
                  <Checkbox checked={d.include} onChange={(v) => patchDraft(i, { include: v })} label={<span className="tabular text-[13px] text-text-3">Card {i + 1}</span>} />
                  <Input aria-label={`Frente do card ${i + 1}`} value={d.front} onChange={(e) => patchDraft(i, { front: e.target.value })} />
                  <Textarea aria-label={`Verso do card ${i + 1}`} rows={2} value={d.back} onChange={(e) => patchDraft(i, { back: e.target.value })} />
                  <p className="text-[13px] text-text-3">
                    <span className="mr-1.5 inline-block rounded-[5px] border border-dashed border-line px-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em]">trecho</span>
                    “{d.quote}”
                  </p>
                </li>
              ))}
            </ol>
          </div>
        )}
        {save.error && <p role="alert" className="text-[13.5px] text-danger">{save.error.message}</p>}
      </div>
    </Sheet>
  );
}

// -------------------------------------------------------------- lista
export function CardList({ subjectId }: { subjectId: string }) {
  const { data: cards, isLoading } = useFlashcards({ subject_id: subjectId });
  const invalidate = useInvalidateData();
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/flashcards/${id}`), onSuccess: () => invalidate() });
  if (isLoading) return <Spinner />;
  if (!cards?.length) return <p className="text-[14px] text-text-3">Nenhum card ainda.</p>;
  const today = todayISO();
  return (
    <ul>
      {cards.map((c) => (
        <li key={c.id} className="group grid grid-cols-[minmax(0,1fr)_auto_auto] items-start gap-3 py-2.5 border-b border-line-soft last:border-0">
          <span className="min-w-0">
            <span className="block text-[14.5px] leading-snug">{c.front}</span>
            <span className="block text-[13px] text-text-3 leading-snug line-clamp-2">{c.back}</span>
          </span>
          <span className={clsx("tabular text-[12.5px] pt-0.5", c.due <= today ? "text-gold-fg" : "text-text-3")}>
            {c.suspended ? "pausado" : c.due <= today ? "hoje" : formatDay(c.due, false)}
          </span>
          <IconButton
            label={`Excluir card: ${c.front}`}
            size="sm"
            className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
            onClick={() => remove.mutate(c.id)}
          >
            <Trash2 className="size-3.5" aria-hidden />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}
