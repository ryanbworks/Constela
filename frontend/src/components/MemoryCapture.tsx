import { useMutation } from "@tanstack/react-query";
import { ChevronRight, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api, ApiError } from "../lib/api";
import { todayISO } from "../lib/format";
import { useAIStatus, useInvalidateData } from "../lib/hooks";
import type { ApplyResult, Extraction, Memory, MemoryKind } from "../lib/types";
import type { CaptureOptions } from "./app-context";
import { celebrateConstellation } from "./ConstellationBurst";
import { ExtractionReview } from "./ExtractionReview";
import { Sheet, useToast } from "./overlays";
import { PeoplePicker } from "./PeoplePicker";
import { Button, Checkbox, Field, Input, Textarea } from "./ui";
import { AIProgress } from "./AIProgress";

const PLACEHOLDER = "Ex.: Conheci a Marina ontem. Ela gosta de gatos, trabalha com design e é amiga do Lucas.";

function yesterdayISO() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function MemoryCapture({
  open,
  onOpenChange,
  options,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: CaptureOptions;
}) {
  const [text, setText] = useState("");
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<MemoryKind>("note");
  const [important, setImportant] = useState(false);
  const [extraction, setExtraction] = useState<Extraction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: ai } = useAIStatus();
  const aiReady = Boolean(ai?.available && ai.model_installed);
  const invalidate = useInvalidateData();
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    setText(options.text ?? "");
    setPersonIds(options.personIds ?? []);
    setDate("");
    setKind("note");
    setImportant(false);
    setError(null);
    setExtraction(null);
    if (options.extractionId) {
      api.get<Extraction>(`/ai/extractions/${options.extractionId}`).then(setExtraction, (e) => setError(e.message));
    }
  }, [open, options]);

  const saveManual = useMutation({
    mutationFn: () =>
      api.post<Memory>("/memories", {
        content: text,
        person_ids: personIds,
        kind,
        occurred_on: date || null,
        important,
      }),
    onSuccess: async (memory) => {
      celebrateConstellation(memory.people.map((p) => p.name));
      await invalidate();
      toast({ title: "Memória registrada" });
      options.onSaved?.({ memoryId: memory.id });
      onOpenChange(false);
    },
    onError: (e: Error) => setError(e.message),
  });

  const interpret = useMutation({
    mutationFn: () => api.post<Extraction>("/ai/extract", { text, person_ids: personIds, save_memory: false }),
    onSuccess: (result) => {
      setExtraction(result);
      setError(null);
      invalidate();
    },
    onError: (e: Error) => {
      const unavailable = e instanceof ApiError && (e.code === "ai_unavailable" || e.code === "model_missing");
      setError(unavailable ? `${e.message} Você ainda pode salvar sem IA.` : e.message);
    },
  });

  const onApplied = async (result: ApplyResult) => {
    celebrateConstellation(
      [...result.created_people, ...result.linked_people].map((p) => p.name),
      result.memory_id ? "Nova memória no seu céu" : "Seu céu foi atualizado",
    );
    await invalidate();
    const created = result.created_people.length;
    toast({
      title: result.memory_id ? "Memória salva" : "Perfil atualizado",
      description: [
        created ? `${created} ${created === 1 ? "pessoa nova" : "pessoas novas"}` : null,
        result.linked_people.length ? `${result.linked_people.length} vinculada(s)` : null,
        result.conflicts ? `${result.conflicts} conflito(s) para revisar` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    });
    options.onSaved?.({ memoryId: result.memory_id });
    onOpenChange(false);
    const first = result.created_people[0] ?? result.linked_people[0];
    if (result.conflicts) navigate("/revisar");
    else if (first && result.created_people.length + result.linked_people.length === 1) navigate(`/pessoas/${first.id}`);
  };

  if (extraction?.proposal) {
    return (
      <ExtractionReview
        open={open}
        onOpenChange={onOpenChange}
        extraction={extraction}
        onApplied={onApplied}
        onBack={() => {
          setText(extraction.input_text);
          setExtraction(null);
        }}
        onDiscarded={async () => {
          await invalidate();
          onOpenChange(false);
        }}
      />
    );
  }

  const busy = interpret.isPending || saveManual.isPending;

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !interpret.isPending && onOpenChange(next)}
      title="Adicionar informações"
      description="A IA adiciona gostos e detalhes aos perfis. Para guardar o relato como memória, marque essa opção na revisão."
      size="lg"
      footer={
        <>
          <Button variant={aiReady ? "secondary" : "primary"} onClick={() => saveManual.mutate()} disabled={!text.trim() || busy} loading={saveManual.isPending}>
            Salvar memória sem IA
          </Button>
          {aiReady && (
            <Button
              variant="primary"
              onClick={() => interpret.mutate()}
              disabled={!text.trim() || busy}
              loading={interpret.isPending}
              icon={<Sparkles className="size-4" aria-hidden />}
            >
              Organizar informações com IA
            </Button>
          )}
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (aiReady) interpret.mutate();
          else saveManual.mutate();
        }}
      >
        <Field label="O que aconteceu ou o que você descobriu?">
          {(id) => (
            <Textarea
              id={id}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={PLACEHOLDER}
              rows={5}
              maxLength={20000}
              autoFocus
              disabled={interpret.isPending}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit();
              }}
            />
          )}
        </Field>

        {interpret.isPending && (
          <AIProgress label="A IA está organizando seu texto…" hint="Você verá uma prévia antes de qualquer informação ser salva." />
        )}

        {!aiReady && ai && (
          <p className="text-[14px] text-text-3">
            A IA está desligada no servidor agora. Selecione as pessoas abaixo e salve sem IA; você pode registrar normalmente.
          </p>
        )}

        <details className="group rounded-ctl border border-line-soft px-4 py-3" open={!aiReady || personIds.length > 0}>
          <summary className="flex items-center gap-2 cursor-pointer list-none text-[14.5px] text-text-2 select-none [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
            Detalhes para salvar sem IA (pessoas, data, tipo)
          </summary>
          <div className="mt-4 flex flex-col gap-4">
            <PeoplePicker value={personIds} onChange={setPersonIds} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Quando aconteceu?" hint="Opcional. Deixe vazio se não souber.">
                {(id) => (
                  <div className="flex gap-2">
                    <Input id={id} type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} className="flex-1" />
                    <Button size="sm" className="h-11" onClick={() => setDate(todayISO())}>
                      Hoje
                    </Button>
                    <Button size="sm" className="h-11" onClick={() => setDate(yesterdayISO())}>
                      Ontem
                    </Button>
                  </div>
                )}
              </Field>
              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-[13.5px] font-medium text-text-2 mb-1.5">Tipo</legend>
                <div className="flex gap-2" role="radiogroup">
                  {(["note", "event", "fact"] as MemoryKind[]).map((k) => (
                    <label key={k} className="flex-1">
                      <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="peer sr-only" />
                      <span className="flex h-11 items-center justify-center rounded-ctl border border-line text-[14.5px] cursor-pointer peer-checked:border-gold-fg peer-checked:bg-gold-soft peer-focus-visible:outline-2 peer-focus-visible:outline-gold-fg">
                        {{ note: "Anotação", event: "Acontecimento", fact: "Fato" }[k]}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            <Checkbox checked={important} onChange={setImportant} label="Marcar como importante (aparece em destaque no painel)" />
          </div>
        </details>

        {error && (
          <p role="alert" className="text-[14.5px] text-danger">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
