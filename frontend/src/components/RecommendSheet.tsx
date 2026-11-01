import { useMutation } from "@tanstack/react-query";
import { Gift, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { PersonDetail, RecommendResponse } from "../lib/types";
import { Sheet } from "./overlays";
import { Button, Field, Input, Textarea } from "./ui";
import { AIProgress } from "./AIProgress";

/** Sugestões de presente baseadas só no que foi registrado, com a justificativa de cada uma. */
export function RecommendSheet({ person, open, onOpenChange }: { person: PersonDetail; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [budget, setBudget] = useState("100");
  const [occasion, setOccasion] = useState("");
  const [notes, setNotes] = useState("");
  const recommend = useMutation({
    mutationFn: () =>
      api.post<RecommendResponse>("/ai/recommend-gifts", {
        person_id: person.id,
        budget: budget ? Number(budget.replace(",", ".")) : null,
        occasion: occasion || null,
        notes: notes || null,
      }),
  });

  useEffect(() => {
    if (!open) recommend.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const result = recommend.data;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Presente para ${person.name}`}
      description="A IA consulta gostos, desgostos e presentes anteriores registrados. Ela não pesquisa lojas nem preços."
      size="lg"
      footer={
        <Button variant="primary" onClick={() => recommend.mutate()} loading={recommend.isPending} icon={<Sparkles className="size-4" aria-hidden />}>
          {result ? "Sugerir de novo" : "Sugerir presentes"}
        </Button>
      }
    >
      <form
        className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!recommend.isPending) recommend.mutate();
        }}
      >
        <Field label="Orçamento máximo">
          {(id) => (
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3 text-[15px]">R$</span>
              <Input id={id} inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d,.]/g, ""))} className="pl-10 tabular" />
            </div>
          )}
        </Field>
        <Field label="Ocasião (opcional)">{(id) => <Input id={id} value={occasion} onChange={(e) => setOccasion(e.target.value)} placeholder="Ex.: aniversário" />}</Field>
        <Field label="Observações (opcional)" className="sm:col-span-2">
          {(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Ex.: algo que dê para entregar pelo correio" />}
        </Field>
        <button type="submit" hidden />
      </form>

      {recommend.isPending && (
        <div className="mt-5">
          <AIProgress label="A IA está preparando sugestões…" hint="Consultando os gostos, desgostos e presentes que você registrou." />
        </div>
      )}
      {recommend.error && (
        <p role="alert" className="mt-5 text-danger text-[14.5px]">
          {recommend.error.message}
        </p>
      )}
      {result && (
        <div className="mt-6 flex flex-col gap-4" aria-live="polite">
          {result.message && <p className="text-text-2 text-[15px]">{result.message}</p>}
          <ol className="flex flex-col gap-3">
            {result.suggestions.map((s, i) => (
              <li key={i} className="rounded-ctl border border-line-soft p-4">
                <h3 className="flex items-start gap-2.5 text-[16.5px] font-semibold">
                  <Gift className="size-[18px] mt-0.5 text-gold-fg shrink-0" aria-hidden />
                  {s.title}
                </h3>
                <p className="mt-1.5 text-[15px] text-text-2 max-w-[65ch]">{s.reason}</p>
                <ul className="mt-2.5 flex flex-col gap-1" aria-label="Baseado em">
                  {s.facts.map((f) => (
                    <li key={f.label} className="text-[13.5px] text-text-3">
                      <span className="font-mono text-gold-fg mr-1.5">{f.label}</span>
                      {f.text}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className="text-[13px] text-text-3">{result.disclaimer}</p>
        </div>
      )}
    </Sheet>
  );
}
