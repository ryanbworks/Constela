import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { ATTRIBUTE_SINGULAR, RELATIONSHIP_COLOR, RELATIONSHIP_LABELS, RELATIONSHIP_TYPES } from "../lib/format";
import type { ApplyResult, Extraction, Proposal, ProposalPerson, RelationshipType } from "../lib/types";
import { Sheet } from "./overlays";
import { Avatar, Button, Checkbox, Input, Select, Stamp } from "./ui";

const FIELD_LABELS: Record<string, string> = { occupation: "Ocupação", description: "Descrição", birth: "Aniversário" };

export function ExtractionReview({
  open,
  onOpenChange,
  extraction,
  onApplied,
  onBack,
  onDiscarded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  extraction: Extraction;
  onApplied: (result: ApplyResult) => void;
  onBack: () => void;
  onDiscarded: () => void;
}) {
  const [draft, setDraft] = useState<Proposal>(() => structuredClone(extraction.proposal!));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(structuredClone(extraction.proposal!)), [extraction]);

  const edit = (fn: (p: Proposal) => void) =>
    setDraft((current) => {
      const next = structuredClone(current);
      fn(next);
      return next;
    });

  const apply = useMutation({
    mutationFn: () => api.post<ApplyResult>(`/ai/extractions/${extraction.id}/apply`, draft),
    onSuccess: onApplied,
    onError: (e: Error) => setError(e.message),
  });
  const discard = useMutation({
    mutationFn: () => api.post(`/ai/extractions/${extraction.id}/discard`),
    onSuccess: onDiscarded,
    onError: (e: Error) => setError(e.message),
  });

  const pending = draft.people.filter((p) => p.include && p.action === "ambiguous");
  const nameOf = (key: string) => draft.people.find((p) => p.key === key)?.name ?? key;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Confira antes de salvar"
      description="Isto é o que a IA entendeu. Desmarque o que estiver errado, ajuste o que precisar e confirme."
      size="xl"
      footer={
        <>
          <Button variant="ghost" onClick={() => discard.mutate()} loading={discard.isPending}>
            Descartar
          </Button>
          <Button variant="primary" onClick={() => apply.mutate()} loading={apply.isPending} disabled={pending.length > 0}>
            {pending.length ? "Escolha as pessoas ambíguas" : "Confirmar e salvar"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <button type="button" onClick={onBack} className="self-start inline-flex items-center gap-1.5 text-[14px] text-text-2 hover:text-text">
          <ArrowLeft className="size-4" aria-hidden /> Editar o texto
        </button>

        <section aria-labelledby="rev-memory" className="rounded-ctl border border-line-soft p-4">
          <h3 id="rev-memory" className="catalog mb-2">{draft.save_memory === false ? "Informações do perfil" : "Memória"}</h3>
          <blockquote className="text-[15.5px] leading-relaxed whitespace-pre-wrap">{draft.memory.content}</blockquote>
          <Checkbox checked={draft.save_memory !== false} onChange={(value) => edit((p) => void (p.save_memory = value))} label="Também salvar como memória" className="mt-4" />
          {draft.save_memory !== false && <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13.5px] text-text-2">
                Data {draft.memory.occurred_text && <span className="text-text-3">(“{draft.memory.occurred_text}”)</span>}
              </span>
              <Input type="date" value={draft.memory.occurred_on ?? ""} onChange={(e) => edit((p) => void (p.memory.occurred_on = e.target.value || null))} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13.5px] text-text-2">Tipo</span>
              <Select value={draft.memory.kind} onChange={(e) => edit((p) => void (p.memory.kind = e.target.value as Proposal["memory"]["kind"]))}>
                <option value="note">Anotação</option>
                <option value="event">Acontecimento</option>
                <option value="fact">Fato</option>
              </Select>
            </label>
            <Checkbox checked={draft.memory.important} onChange={(v) => edit((p) => void (p.memory.important = v))} label="Importante" className="pb-2.5" />
          </div>}
        </section>

        {(draft.uncertain.length > 0 || draft.warnings.length > 0) && (
          <section aria-label="Pontos de atenção" className="rounded-ctl border border-dashed border-gold-fg/60 bg-gold-soft p-4">
            <h3 className="flex items-center gap-2 font-medium text-[15px]">
              <TriangleAlert className="size-4 text-gold-fg" aria-hidden /> Pontos para você confirmar
            </h3>
            <ul className="mt-2 flex flex-col gap-1 text-[14.5px] text-text-2 list-disc pl-5">
              {[...draft.uncertain, ...draft.warnings].map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </section>
        )}

        {draft.people.length === 0 && (
          <p className="text-text-2 text-[15px]">A IA não identificou pessoas neste texto. A memória será salva sem vínculos; você pode vinculá-la depois.</p>
        )}

        {draft.people.map((person, index) => (
          <PersonReview key={person.key} person={person} onChange={(fn) => edit((p) => fn(p.people[index]))} />
        ))}

        {draft.relationships.length > 0 && (
          <section aria-labelledby="rev-rels" className="flex flex-col gap-2">
            <h3 id="rev-rels" className="catalog">Conexões</h3>
            {draft.relationships.map((rel, i) => (
              <div key={i} className={clsx("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-ctl border border-line-soft px-3 py-2.5", !rel.include && "opacity-60")}>
                <Checkbox
                  checked={rel.include}
                  onChange={(v) => edit((p) => void (p.relationships[i].include = v))}
                  label={
                    <span>
                      {nameOf(rel.a)} <span className="text-text-3">e</span> {nameOf(rel.b)}
                      {rel.label && <span className="text-text-2"> · {rel.label}</span>}
                      {rel.state === "known" && <span className="text-text-3"> · já registrada</span>}
                    </span>
                  }
                />
                <Select
                  aria-label="Tipo de conexão"
                  value={rel.type}
                  onChange={(e) => edit((p) => void (p.relationships[i].type = e.target.value as RelationshipType))}
                  className="!h-9 !w-auto ml-auto"
                  style={{ borderColor: RELATIONSHIP_COLOR[rel.type] }}
                >
                  {RELATIONSHIP_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {RELATIONSHIP_LABELS[t]}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
          </section>
        )}

        {error && (
          <p role="alert" className="text-danger text-[14.5px]">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}

function PersonReview({ person, onChange }: { person: ProposalPerson; onChange: (fn: (p: ProposalPerson) => void) => void }) {
  const set = (fn: (p: ProposalPerson) => void) => onChange(fn);
  const linked = person.candidates.find((c) => c.id === person.match_id);
  const fields = Object.entries(person.fields);

  return (
    <section aria-label={person.name} className={clsx("rounded-ctl border p-4", person.action === "ambiguous" && person.include ? "border-gold-fg" : "border-line-soft", !person.include && "opacity-60")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Checkbox
          checked={person.include}
          onChange={(v) => set((p) => void (p.include = v))}
          label={<span className="text-[17px] font-semibold">{person.name}</span>}
        />
        <span className="text-[13.5px] text-text-2">
          {person.action === "create" && "Nova pessoa"}
          {person.action === "link" && linked && <>Já cadastrada: <strong className="font-medium text-text">{linked.name}</strong></>}
          {person.action === "ambiguous" && <span className="text-gold-fg font-medium">Quem é?</span>}
        </span>
      </div>

      {person.include && person.candidates.length > 0 && (
        <fieldset className="mt-3">
          <legend className="sr-only">Escolha quem é {person.name}</legend>
          <div className="flex flex-col gap-1.5">
            {person.candidates.map((c) => (
              <label key={c.id} className="flex items-center gap-3 rounded-ctl border border-line-soft px-3 py-2 cursor-pointer has-[:checked]:border-gold-fg has-[:checked]:bg-gold-soft">
                <input
                  type="radio"
                  name={`who-${person.key}`}
                  checked={person.action === "link" && person.match_id === c.id}
                  onChange={() => set((p) => ((p.action = "link"), (p.match_id = c.id)))}
                  className="accent-[var(--gold-fg)] size-4"
                />
                <Avatar name={c.name} photoUrl={c.photo_url} size={28} />
                <span className="text-[15px]">
                  {c.name}
                  {c.occupation && <span className="text-text-3"> · {c.occupation}</span>}
                </span>
              </label>
            ))}
            <label className="flex items-center gap-3 rounded-ctl border border-line-soft px-3 py-2 cursor-pointer has-[:checked]:border-gold-fg has-[:checked]:bg-gold-soft">
              <input
                type="radio"
                name={`who-${person.key}`}
                checked={person.action === "create"}
                onChange={() => set((p) => ((p.action = "create"), (p.match_id = null)))}
                className="accent-[var(--gold-fg)] size-4"
              />
              <span className="text-[15px]">É outra pessoa: cadastrar “{person.name}”</span>
            </label>
          </div>
        </fieldset>
      )}

      {person.include && (
        <div className="mt-4 flex flex-col gap-4">
          {(person.categories.length > 0 || person.relation_to_user) && (
            <p className="text-[14.5px] text-text-2">
              {person.relation_to_user && <>Relação com você: <span className="text-text">{person.relation_to_user}</span>. </>}
              {person.categories.length > 0 && <>Categoria sugerida: <span className="text-text">{person.categories.join(", ")}</span></>}
            </p>
          )}

          {fields.length > 0 && (
            <div className="flex flex-col gap-2">
              {fields.map(([key, field]) => (
                <div key={key} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Checkbox
                    checked={field.include}
                    onChange={(v) => set((p) => void (p.fields[key].include = v))}
                    label={
                      <span>
                        <span className="text-text-3">{FIELD_LABELS[key] ?? key}: </span>
                        {key === "birth" ? (field.day ? `${field.day}/${String(field.month).padStart(2, "0")}${field.year ? `/${field.year}` : ""}` : `“${field.text}” (não entendi a data)`) : field.value}
                      </span>
                    }
                  />
                  {field.state === "conflict" && (
                    <span className="inline-flex items-center gap-2 text-[13.5px] text-text-2">
                      <Stamp status="conflict" /> registrado: {key === "birth" ? formatExisting(field.existing) : String(field.existing)}. Você decidirá em Revisar.
                    </span>
                  )}
                  {field.state === "same" && <span className="text-[13px] text-text-3">já registrado</span>}
                  {field.grounded === false && <Stamp status="interpretation" />}
                </div>
              ))}
            </div>
          )}

          {person.attributes.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Informações encontradas">
              {person.attributes.map((attr, i) => (
                <li key={i}>
                  <div className={clsx("flex items-center gap-2 rounded-ctl border px-2.5 py-1.5", attr.include ? "border-line bg-surface-2" : "border-line-soft opacity-60")}>
                    <input
                      type="checkbox"
                      checked={attr.include}
                      onChange={(e) => set((p) => void (p.attributes[i].include = e.target.checked))}
                      aria-label={`Incluir ${ATTRIBUTE_SINGULAR[attr.kind]}: ${attr.value}`}
                      className="accent-[var(--gold-fg)] size-4"
                    />
                    <span className="text-[14.5px]">
                      <span className="text-text-3">{ATTRIBUTE_SINGULAR[attr.kind]}:</span> {attr.value}
                    </span>
                    {attr.state === "known" && <span className="text-[12.5px] text-text-3">já registrado</span>}
                    {attr.state === "conflict" && <Stamp status="conflict" />}
                    {attr.include && attr.state !== "known" && (
                      <button
                        type="button"
                        onClick={() => set((p) => void (p.attributes[i].status = attr.status === "confirmed" ? "interpretation" : "confirmed"))}
                        title={attr.status === "confirmed" ? "Marcar como interpretação (não confirmada)" : "Confirmar como fato"}
                        className="rounded-[5px]"
                      >
                        <Stamp status={attr.status} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {person.gifts.length > 0 && (
            <ul className="flex flex-col gap-1.5" aria-label="Presentes">
              {person.gifts.map((gift, i) => (
                <li key={i}>
                  <Checkbox
                    checked={gift.include}
                    onChange={(v) => set((p) => void (p.gifts[i].include = v))}
                    label={`Presente ${gift.direction === "given" ? "dado" : "recebido"}: ${gift.description}${gift.occasion ? ` (${gift.occasion})` : ""}`}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function formatExisting(value: unknown): string {
  if (value && typeof value === "object" && "day" in value) {
    const v = value as { day: number; month: number; year?: number | null };
    return `${v.day}/${String(v.month).padStart(2, "0")}${v.year ? `/${v.year}` : ""}`;
  }
  return String(value ?? "");
}

