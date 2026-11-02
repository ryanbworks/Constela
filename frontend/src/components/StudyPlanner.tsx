import { useMutation, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarCheck, CalendarPlus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { plural } from "../lib/format";
import { useGoogleStatus, useInvalidateData, useStudyBlocks } from "../lib/hooks";
import type { PlannedBlock, StudyBlock, StudyPlan, StudyWindows } from "../lib/types";
import { Sheet, useToast } from "./overlays";
import { Button, IconButton, Input, Spinner } from "./ui";

const DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const SHORT_DAYS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

function weekdayIndex(iso: string): number {
  return (new Date(iso).getDay() + 6) % 7; // segunda = 0
}

function hhmm(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/** Blocos planejados da semana, com pular e excluir. */
export function WeekBlocks({ onPlan }: { onPlan: () => void }) {
  const { data: blocks, isLoading } = useStudyBlocks();
  const invalidate = useInvalidateData();
  const patch = useMutation({ mutationFn: ({ id, status }: { id: string; status: StudyBlock["status"] }) => api.patch(`/study/blocks/${id}`, { status }), onSuccess: () => invalidate() });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/study/blocks/${id}`), onSuccess: () => invalidate() });
  const now = Date.now();
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <h3 className="catalog">Blocos</h3>
        <Button size="sm" variant="ghost" onClick={onPlan} icon={<CalendarPlus className="size-3.5" aria-hidden />}>Planejar semana</Button>
      </div>
      {isLoading && <Spinner />}
      {blocks && blocks.length === 0 && <p className="py-1 text-[14px] text-text-3">Nenhum bloco planejado. O planejador encaixa sua meta nos horários livres.</p>}
      <ul>
        {blocks?.map((b) => {
          const past = new Date(b.ends_at).getTime() < now;
          return (
            <li key={b.id} className="group grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3 py-2 border-b border-line-soft last:border-0">
              <span className={clsx("tabular text-[13px]", b.status === "planned" && !past ? "text-text-2" : "text-text-3")}>
                {SHORT_DAYS[weekdayIndex(b.starts_at)]} {hhmm(b.starts_at)}
              </span>
              <span className="min-w-0">
                <span className={clsx("block truncate text-[14.5px]", b.status === "skipped" && "line-through text-text-3")}>{b.subject.name}</span>
                <span className="block text-[12.5px] text-text-3">
                  {b.minutes} min
                  {b.status === "done" && " · feito"}
                  {b.status === "skipped" && " · pulado"}
                  {b.status === "planned" && past && " · passou"}
                  {b.on_google && " · na agenda"}
                </span>
              </span>
              <span className="flex items-center gap-0.5">
                {b.status === "done" ? (
                  <CalendarCheck className="size-4 text-gold-fg" aria-label="Feito" />
                ) : b.status === "planned" ? (
                  <Button size="sm" variant="ghost" onClick={() => patch.mutate({ id: b.id, status: "skipped" })}>Pular</Button>
                ) : null}
                <IconButton label={`Excluir bloco de ${b.subject.name}`} size="sm" className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100" onClick={() => remove.mutate(b.id)}>
                  <Trash2 className="size-3.5" aria-hidden />
                </IconButton>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Planejar a semana: janelas preferidas, proposta do servidor, ajuste e confirmação. */
export function PlanSheet({ onClose }: { onClose: () => void }) {
  const settings = useQuery({ queryKey: ["study-plan-settings"], queryFn: () => api.get<{ windows: StudyWindows }>("/study/plan/settings") });
  const { data: google } = useGoogleStatus();
  const [rows, setRows] = useState<{ on: boolean; start: string; end: string }[] | null>(null);
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [chosen, setChosen] = useState<PlannedBlock[]>([]);
  const invalidate = useInvalidateData();
  const toast = useToast();

  useEffect(() => {
    if (!settings.data || rows) return;
    setRows(DAYS.map((_, i) => {
      const span = settings.data.windows[String(i) as keyof StudyWindows]?.[0];
      return span ? { on: true, start: span[0], end: span[1] } : { on: false, start: "19:00", end: "21:00" };
    }));
  }, [settings.data, rows]);

  const preview = useMutation({
    mutationFn: async () => {
      const windows = Object.fromEntries((rows ?? []).flatMap((r, i) => (r.on && r.start < r.end ? [[String(i), [[r.start, r.end]]]] : [])));
      await api.put("/study/plan/settings", { windows });
      return api.post<StudyPlan>("/study/plan/preview");
    },
    onSuccess: (data) => {
      setPlan(data);
      setChosen(data.blocks);
    },
  });
  const confirm = useMutation({
    mutationFn: () => api.post("/study/blocks", { blocks: chosen.map(({ subject_id, starts_at, ends_at }) => ({ subject_id, starts_at, ends_at })) }),
    onSuccess: async () => {
      await invalidate();
      toast({ title: plural(chosen.length, "bloco planejado", "blocos planejados"), description: google?.connected ? "Eles vão para a agenda “Constela · Estudos” em instantes." : undefined });
      onClose();
    },
  });
  const setRow = (i: number, change: Partial<{ on: boolean; start: string; end: string }>) => {
    setRows((all) => all && all.map((r, j) => (j === i ? { ...r, ...change } : r)));
    setPlan(null);
  };

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title="Planejar a semana"
      description="O Constela divide o que falta das metas semanais nos horários livres, em blocos de 25 a 50 minutos."
      size="lg"
      footer={
        plan ? (
          <>
            <Button variant="ghost" onClick={() => setPlan(null)}>Voltar</Button>
            <Button variant="primary" disabled={!chosen.length} loading={confirm.isPending} onClick={() => confirm.mutate()}>
              Confirmar {plural(chosen.length, "bloco", "blocos")}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button variant="primary" disabled={!rows} loading={preview.isPending} onClick={() => preview.mutate()}>Ver proposta</Button>
          </>
        )
      }
    >
      {!plan && (
        <div className="flex flex-col gap-4">
          <div>
            <h3 className="catalog mb-2">Quando você costuma estudar</h3>
            {!rows ? <Spinner /> : (
              <ul className="flex flex-col gap-1.5">
                {rows.map((r, i) => (
                  <li key={DAYS[i]} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[140px_auto] items-center gap-3">
                    <label className="inline-flex items-center gap-2 text-[15px]">
                      <input type="checkbox" checked={r.on} onChange={(e) => setRow(i, { on: e.target.checked })} className="size-[18px] accent-[var(--gold-fg)]" />
                      {DAYS[i]}
                    </label>
                    <span className={clsx("flex items-center gap-2", !r.on && "opacity-40")}>
                      <Input type="time" step={900} value={r.start} disabled={!r.on} onChange={(e) => setRow(i, { start: e.target.value })} aria-label={`${DAYS[i]}: início`} className="!w-[7.5rem] !h-9 tabular" />
                      <span className="text-text-3">às</span>
                      <Input type="time" step={900} value={r.end} disabled={!r.on} onChange={(e) => setRow(i, { end: e.target.value })} aria-label={`${DAYS[i]}: fim`} className="!w-[7.5rem] !h-9 tabular" />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-[13.5px] text-text-3">
            {google?.connected
              ? "Seus compromissos do Google Agenda ficam de fora, e os blocos confirmados vão para a agenda “Constela · Estudos”."
              : <>Sem o Google Agenda, o plano não sabe dos seus compromissos. <Link to="/configuracoes#s-google" onClick={onClose} className="text-gold-fg hover:underline">Conectar</Link></>}
          </p>
          {preview.error && <p role="alert" className="text-[14px] text-danger">{preview.error.message}</p>}
        </div>
      )}

      {plan && (
        <div className="flex flex-col gap-3">
          <p className="text-[14.5px] text-text-2">{plan.summary}</p>
          {plan.calendar_considered && plan.calendar_fetched_at && (
            <p className="text-[13px] text-text-3">Compromissos do Google lidos às {hhmm(plan.calendar_fetched_at)}.</p>
          )}
          <ul>
            {chosen.map((b) => (
              <li key={`${b.subject_id}-${b.starts_at}`} className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3 py-2 border-b border-line-soft last:border-0">
                <span className="tabular text-[13.5px] text-text-2">{SHORT_DAYS[weekdayIndex(b.starts_at)]} {hhmm(b.starts_at)}</span>
                <span className="min-w-0 truncate text-[15px]">{b.subject} <span className="text-text-3 text-[13px] tabular">· {b.minutes} min</span></span>
                <IconButton label={`Tirar bloco de ${b.subject} às ${hhmm(b.starts_at)}`} size="sm" onClick={() => setChosen((all) => all.filter((x) => x !== b))}>
                  <X className="size-3.5" aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
          {confirm.error && <p role="alert" className="text-[14px] text-danger">{confirm.error.message}</p>}
        </div>
      )}
    </Sheet>
  );
}
