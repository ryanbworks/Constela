import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowLeft, Check, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { AIProgress } from "../components/AIProgress";
import { intervalLabel } from "../components/Flashcards";
import { Button, EmptyState, ErrorState, Panel, Skeleton, Textarea } from "../components/ui";
import { api } from "../lib/api";
import { plural } from "../lib/format";
import { useFlashcards, useInvalidateData } from "../lib/hooks";
import type { CardCheck, CardGrade, Flashcard } from "../lib/types";

const GRADES: { grade: CardGrade; label: string; key: string }[] = [
  { grade: "again", label: "Errei", key: "1" },
  { grade: "hard", label: "Difícil", key: "2" },
  { grade: "good", label: "Bom", key: "3" },
  { grade: "easy", label: "Fácil", key: "4" },
];

/**
 * Revisão de flashcards: a frente, uma tentativa de resposta (a IA pode corrigir), o verso e
 * a nota. Atalhos: Espaço vira o card; 1 a 4 dão a nota. "Errei" devolve o card ao fim da fila.
 */
export function StudyReviewPage() {
  const [params] = useSearchParams();
  const subjectId = params.get("materia") ?? undefined;
  const { data, isLoading, error, refetch } = useFlashcards({ due: true, subject_id: subjectId });
  const [queue, setQueue] = useState<Flashcard[] | null>(null);
  const [done, setDone] = useState(0);

  // A fila é uma foto do início da sessão: respostas não a recarregam do servidor.
  useEffect(() => {
    if (data && queue === null) setQueue(data);
  }, [data, queue]);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || queue === null) return <Skeleton className="h-80 max-w-2xl" />;

  const current = queue[0];
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <Link to="/estudos" className="inline-flex items-center gap-1.5 text-[14px] text-text-2 hover:text-text">
          <ArrowLeft className="size-4" aria-hidden /> Estudos
        </Link>
        {current && (
          <span className="text-[13px] text-text-3 text-right" aria-live="polite">
            <span className="text-text-2">{current.subject.name}</span>
            <span className="tabular"> · {done} feito{done === 1 ? "" : "s"} · {plural(queue.length, "restante", "restantes")}</span>
          </span>
        )}
      </div>

      {current ? (
        <CardStep
          key={`${current.id}-${done}`}
          card={current}
          onAnswered={(grade) => {
            setDone((d) => d + 1);
            setQueue((q) => {
              if (!q) return q;
              const [head, ...rest] = q;
              return grade === "again" ? [...rest, head] : rest;
            });
          }}
        />
      ) : (
        <EmptyState
          title={done ? "Revisão concluída" : "Nada para revisar agora"}
          action={<Link to="/estudos" className="text-[15px] text-gold-fg hover:underline">Voltar para Estudos</Link>}
        >
          {done
            ? `Você respondeu ${plural(done, "card", "cards")}. Os próximos voltam no dia certo, sozinhos.`
            : "Os cards aparecem aqui no dia em que precisam ser revistos. Crie cards na tela de uma matéria ou a partir de uma nota."}
        </EmptyState>
      )}
    </div>
  );
}

function CardStep({ card, onAnswered }: { card: Flashcard; onAnswered: (grade: CardGrade) => void }) {
  const [flipped, setFlipped] = useState(false);
  const [answer, setAnswer] = useState("");
  const [check, setCheck] = useState<CardCheck | null>(null);
  const answerRef = useRef<HTMLTextAreaElement>(null);
  const invalidate = useInvalidateData();
  const review = useMutation({
    mutationFn: (grade: CardGrade) => api.post<Flashcard>(`/flashcards/${card.id}/review`, { grade }),
    onSuccess: (_card, grade) => {
      void invalidate();
      onAnswered(grade);
    },
  });
  const correct = useMutation({
    mutationFn: () => api.post<CardCheck>(`/flashcards/${card.id}/check`, { answer }),
    onSuccess: (result) => {
      setCheck(result);
      setFlipped(true);
    },
  });

  // Atalhos fora do campo de resposta: Espaço vira, 1–4 respondem.
  const shortcuts = useMemo(() => ({ flipped, pending: review.isPending }), [flipped, review.isPending]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === " " && !shortcuts.flipped) {
        e.preventDefault();
        setFlipped(true);
      }
      const pick = GRADES.find((g) => g.key === e.key);
      if (pick && shortcuts.flipped && !shortcuts.pending) review.mutate(pick.grade);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcuts, review]);

  return (
    <Panel className="px-5 sm:px-7 py-6 flex flex-col gap-5" aria-labelledby="card-front">
      <h1 id="card-front" className="text-[22px] sm:text-[24px] font-semibold leading-snug whitespace-pre-wrap">{card.front}</h1>

      {!flipped && (
        <div className="flex flex-col gap-2">
          <label htmlFor="card-answer" className="text-[13.5px] text-text-2">Sua resposta (opcional)</label>
          <Textarea id="card-answer" ref={answerRef} rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} disabled={correct.isPending} />
          {correct.isPending && <AIProgress label="A IA está comparando com o verso…" />}
          {correct.error && <p role="alert" className="text-[14px] text-danger">{correct.error.message}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="primary" onClick={() => setFlipped(true)}>
              Mostrar resposta <kbd className="ml-1 hidden sm:inline font-mono text-[11px] opacity-70">Espaço</kbd>
            </Button>
            {answer.trim() && (
              <Button loading={correct.isPending} onClick={() => correct.mutate()} icon={<Sparkles className="size-4" aria-hidden />}>
                Corrigir com a IA
              </Button>
            )}
          </div>
        </div>
      )}

      {flipped && (
        <div className="flex flex-col gap-4">
          <div className="border-t border-line-soft pt-4">
            <p className="text-[18px] leading-relaxed whitespace-pre-wrap">{card.back}</p>
            {card.source_quote && (
              <p className="mt-2 text-[13px] text-text-3">
                <span className="mr-1.5 inline-block rounded-[5px] border border-dashed border-line px-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em]">trecho</span>
                “{card.source_quote}”
              </p>
            )}
          </div>
          {answer.trim() && (
            <div className="rounded-ctl border border-line-soft px-3 py-2.5 text-[14.5px]">
              <p className="text-text-2">Você respondeu: <span className="text-text">{answer}</span></p>
              {check && (
                <p className="mt-1">
                  <Check className="inline size-4 text-gold-fg mr-1 -mt-0.5" aria-hidden />
                  {check.feedback || "Comparado com o verso."}{" "}
                  <span className="text-text-3">Sugestão: {GRADES.find((g) => g.grade === check.grade)?.label}{check.ai ? ` · ${check.ai.label}` : ""}</span>
                </p>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label="Como foi lembrar?">
            {GRADES.map((g) => (
              <button
                key={g.grade}
                type="button"
                disabled={review.isPending}
                onClick={() => review.mutate(g.grade)}
                className={clsx(
                  "flex flex-col items-center gap-0.5 rounded-ctl border px-3 py-2.5 transition-colors disabled:opacity-50",
                  check?.grade === g.grade ? "border-gold-fg bg-gold-soft" : "border-line bg-surface-2 hover:bg-surface-3",
                )}
              >
                <span className="text-[15px] font-medium">{g.label}</span>
                <span className="tabular text-[12px] text-text-3">
                  <kbd className="hidden sm:inline font-mono">{g.key} · </kbd>{intervalLabel(card.next_intervals[g.grade])}
                </span>
              </button>
            ))}
          </div>
          {review.error && <p role="alert" className="text-[14px] text-danger">{review.error.message}</p>}
        </div>
      )}
    </Panel>
  );
}
