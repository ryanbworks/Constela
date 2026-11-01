import { useMutation } from "@tanstack/react-query";
import { PhoneCall } from "lucide-react";
import { api } from "../lib/api";
import { formatDay } from "../lib/format";
import { useInvalidateData } from "../lib/hooks";
import type { PersonDetail } from "../lib/types";
import { useToast } from "./overlays";
import { Button, Panel, Select } from "./ui";

const CADENCES = [7, 14, 30, 60, 90, 180, 365];

function cadenceLabel(days: number): string {
  if (days === 7) return "toda semana";
  if (days === 14) return "a cada 2 semanas";
  if (days === 30) return "todo mês";
  if (days === 60) return "a cada 2 meses";
  if (days === 90) return "a cada 3 meses";
  if (days === 180) return "a cada 6 meses";
  if (days === 365) return "uma vez por ano";
  return `a cada ${days} dias`;
}

/** Frequência de contato desejada e último contato (informado ou pela memória mais recente). */
export function ContactPanel({ person }: { person: PersonDetail }) {
  const invalidate = useInvalidateData();
  const toast = useToast();
  const setCadence = useMutation({
    mutationFn: (days: number | null) => api.patch(`/people/${person.id}`, { contact_every_days: days }),
    onSuccess: () => invalidate(),
  });
  const contacted = useMutation({
    mutationFn: () => api.post(`/people/${person.id}/contacted`, {}),
    onSuccess: async () => {
      await invalidate();
      toast({ title: `Contato com ${person.name} registrado hoje` });
    },
  });
  const cadence = person.contact_every_days;
  const options = cadence && !CADENCES.includes(cadence) ? [...CADENCES, cadence].sort((a, b) => a - b) : CADENCES;

  return (
    <Panel className="p-4">
      <h2 className="catalog mb-3">Contato</h2>
      <p className="text-[14.5px]">
        {person.last_contact ? (
          <>
            Último contato: <span className="tabular">{formatDay(person.last_contact)}</span>
            <span className="text-text-3"> ({person.days_since_contact === 0 ? "hoje" : `há ${person.days_since_contact} ${person.days_since_contact === 1 ? "dia" : "dias"}`})</span>
          </>
        ) : (
          <span className="text-text-3">Nenhum contato registrado.</span>
        )}
      </p>
      {person.contact_overdue_days ? (
        <p className="mt-1 text-[13.5px] text-gold-fg">
          {person.last_contact ? `Passou ${person.contact_overdue_days} ${person.contact_overdue_days === 1 ? "dia" : "dias"} do combinado.` : "Hora de puxar assunto."}
        </p>
      ) : null}
      <label className="mt-3 flex flex-col gap-1.5">
        <span className="text-[13.5px] font-medium text-text-2">Quero falar</span>
        <Select value={cadence ?? ""} onChange={(e) => setCadence.mutate(e.target.value ? Number(e.target.value) : null)} disabled={setCadence.isPending}>
          <option value="">sem lembrete</option>
          {options.map((days) => (
            <option key={days} value={days}>
              {cadenceLabel(days)}
            </option>
          ))}
        </Select>
      </label>
      <Button size="sm" className="mt-3 w-full" loading={contacted.isPending} onClick={() => contacted.mutate()} icon={<PhoneCall className="size-3.5" aria-hidden />}>
        Falei hoje
      </Button>
      <p className="mt-2 text-[12.5px] text-text-3">Memórias com a pessoa também contam como contato.</p>
    </Panel>
  );
}
