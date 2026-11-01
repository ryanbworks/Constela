import { useMutation } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { Link } from "react-router";
import { useAppActions } from "../components/app-context";
import { Avatar, Button, EmptyState, ErrorState, PageHeader, Panel, SectionTitle, Spinner, Stamp } from "../components/ui";
import { api } from "../lib/api";
import { ATTRIBUTE_SINGULAR, relativeTime } from "../lib/format";
import { useConflicts, useExtractions, useInvalidateData } from "../lib/hooks";
import type { AttributeKind, Conflict } from "../lib/types";

const FIELD_LABELS: Record<Conflict["field"], string> = {
  occupation: "Ocupação",
  description: "Descrição",
  birth_date: "Aniversário",
  attribute: "Informação",
};

function describe(field: Conflict["field"], value: Record<string, unknown> | null): string {
  if (!value) return "—";
  if (field === "birth_date") {
    const { day, month, year } = value as { day: number; month: number; year?: number };
    return `${day}/${String(month).padStart(2, "0")}${year ? `/${year}` : ""}`;
  }
  if (field === "attribute") return `${ATTRIBUTE_SINGULAR[value.kind as AttributeKind] ?? ""}: ${value.value}`;
  return String(value.value ?? "");
}

/** Tudo que precisa da decisão do usuário: interpretações pendentes e informações contraditórias. */
export function ReviewPage() {
  const extractions = useExtractions();
  const conflicts = useConflicts();
  const { openCapture } = useAppActions();
  const invalidate = useInvalidateData();
  const resolve = useMutation({
    mutationFn: (vars: { id: string; resolution: string }) => api.post(`/conflicts/${vars.id}/resolve`, { resolution: vars.resolution }),
    onSuccess: () => invalidate(),
  });

  const loading = extractions.isLoading || conflicts.isLoading;
  const empty = extractions.data?.length === 0 && conflicts.data?.length === 0;

  return (
    <div className="max-w-[920px]">
      <PageHeader title="Revisar" subtitle="Aqui ficam os esclarecimentos e conflitos que precisam da sua decisão." />
      {loading && <Spinner />}
      {extractions.error && <ErrorState error={extractions.error} />}
      {conflicts.error && <ErrorState error={conflicts.error} />}
      {empty && <EmptyState title="Nada para revisar">Interpretações pendentes e informações contraditórias aparecem aqui.</EmptyState>}

      {extractions.data && extractions.data.length > 0 && (
        <section className="mb-8" aria-labelledby="pending">
          <SectionTitle id="pending">Interpretações aguardando confirmação</SectionTitle>
          <Panel className="divide-y divide-line-soft">
            {extractions.data.map((e) => (
              <div key={e.id} className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] line-clamp-2">{e.input_text}</p>
                  <p className="text-[13px] text-text-3 mt-0.5">
                    {relativeTime(e.created_at)} · {e.proposal?.people.length ?? 0} pessoa(s) identificada(s)
                  </p>
                </div>
                <Button variant="primary" size="sm" onClick={() => openCapture({ extractionId: e.id })} icon={<Sparkles className="size-3.5" aria-hidden />}>
                  Revisar
                </Button>
              </div>
            ))}
          </Panel>
        </section>
      )}

      {conflicts.data && conflicts.data.length > 0 && (
        <section aria-labelledby="conflicts">
          <SectionTitle id="conflicts">Informações contraditórias</SectionTitle>
          <ul className="stagger flex flex-col gap-3">
            {conflicts.data.map((c) => (
              <li key={c.id}>
                <Panel as="article" className="p-4">
                  <div className="flex items-center gap-2.5 mb-3">
                    <Avatar name={c.entity.name} photoUrl={c.entity.photo_url} size={30} />
                    <Link to={`/pessoas/${c.entity.id}`} className="font-medium hover:underline">
                      {c.entity.name}
                    </Link>
                    <Stamp status="conflict" />
                    <span className="text-[13px] text-text-3 ml-auto">{FIELD_LABELS[c.field]}</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 text-[15px]">
                    <div className="rounded-ctl border border-line-soft px-3 py-2.5">
                      <p className="catalog mb-1">Registrado</p>
                      {describe(c.field, c.existing_value)}
                    </div>
                    <div className="rounded-ctl border border-dashed border-gold-fg/60 px-3 py-2.5">
                      <p className="catalog mb-1">Novo</p>
                      {describe(c.field, c.proposed_value)}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 justify-end">
                    <Button size="sm" variant="ghost" loading={resolve.isPending && resolve.variables?.id === c.id && resolve.variables.resolution === "keep_existing"} onClick={() => resolve.mutate({ id: c.id, resolution: "keep_existing" })}>
                      Manter o registrado
                    </Button>
                    {c.field !== "birth_date" && (
                      <Button size="sm" onClick={() => resolve.mutate({ id: c.id, resolution: "keep_both" })}>
                        Manter os dois
                      </Button>
                    )}
                    <Button size="sm" variant="primary" onClick={() => resolve.mutate({ id: c.id, resolution: "accept_new" })}>
                      Usar o novo
                    </Button>
                  </div>
                  {resolve.error && resolve.variables?.id === c.id && <p className="mt-2 text-danger text-[14px]">{resolve.error.message}</p>}
                </Panel>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
