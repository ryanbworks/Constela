import { MessageCircleQuestion } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { request } from "../lib/api";
import { AIProgress } from "./AIProgress";
import { Button, Field, Textarea } from "./ui";

/** Perguntas são lembretes. Só respostas preenchidas saem deste componente. */
export function PersonQuestions({ personId, name = "", context = "", disabled = false, onBusyChange, onPendingChange, onUseAnswers, actionLabel = "Usar respostas na descrição" }: {
  personId?: string; name?: string; context?: string; disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onPendingChange?: (pending: boolean) => void;
  onUseAnswers: (text: string) => boolean;
  actionLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [questions, setQuestions] = useState<string[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [used, setUsed] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const hasAnswers = answers.some((answer) => answer.trim());
  useEffect(() => () => { abort.current?.abort(); onBusyChange?.(false); }, [onBusyChange]);
  useEffect(() => { onPendingChange?.(hasAnswers); }, [hasAnswers, onPendingChange]);
  useEffect(() => () => onPendingChange?.(false), [onPendingChange]);

  async function suggest() {
    if (busy || disabled || hasAnswers) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); onBusyChange?.(true); setError(null); setUsed(false);
    try {
      const result = await request<{ questions: string[] }>("POST", "/ai/suggest-person-questions", { person_id: personId, name, context }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setQuestions(result.questions); setAnswers(result.questions.map(() => ""));
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Não foi possível sugerir perguntas. Tente novamente.");
    } finally {
      if (abort.current === controller) { abort.current = null; setBusy(false); onBusyChange?.(false); }
    }
  }

  function useAnswers() {
    // Não envia perguntas puladas como se contivessem fatos sobre a pessoa.
    const text = questions.flatMap((question, i) => answers[i]?.trim() ? [`Pergunta: ${question}\nMinha resposta: ${answers[i].trim()}`] : []).join("\n\n");
    if (text && onUseAnswers(text)) { setAnswers(questions.map(() => "")); setQuestions([]); setUsed(true); }
  }

  return <section aria-label="Perguntas para completar o perfil" className="flex min-w-0 flex-col gap-3 border-t border-line-soft pt-3">
    <div>
      <Button onClick={suggest} disabled={disabled || busy || hasAnswers} loading={busy} icon={<MessageCircleQuestion className="size-4 shrink-0" aria-hidden />}>Sugerir perguntas com IA</Button>
      <p className="mt-1.5 text-[13px] text-text-2">Sem saber o que colocar? Peça ideias de perguntas sobre gostos, preferências e outros detalhes.</p>
    </div>
    {busy && <AIProgress label="Preparando perguntas…" hint="A IA está lendo o perfil para sugerir o que você pode acrescentar." />}
    {error && <p role="alert" className="text-[14px] text-danger">{error}</p>}
    {questions.length > 0 && !busy && <div className="flex flex-col gap-3">
      <p className="text-[14px] text-text-2">Responda só o que souber. Pode pular perguntas; nada é salvo automaticamente.</p>
      {questions.map((question, i) => <Field key={question} label={question}>
        {(id) => <Textarea id={id} rows={2} maxLength={1500} placeholder="O que você sabe sobre isso?" value={answers[i] ?? ""} onChange={(event) => setAnswers((all) => all.map((answer, index) => index === i ? event.target.value : answer))} />}
      </Field>)}
      <div><Button onClick={useAnswers} disabled={!hasAnswers || disabled} variant="primary">{actionLabel}</Button></div>
      {hasAnswers && <p className="text-[13px] text-text-2">Use suas respostas antes de pedir novas perguntas.</p>}
    </div>}
    {used && <p role="status" className="text-[14px] text-text-2">{personId ? "Respostas enviadas para organizar no perfil." : "Respostas acrescentadas à descrição. Agora você pode organizar o texto com IA e conferir os campos."}</p>}
  </section>;
}
