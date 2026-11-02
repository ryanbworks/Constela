import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Play, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { keys, useInvalidateData, useStudyTimer } from "../lib/hooks";
import type { StudySession, StudyTimer, Subject } from "../lib/types";
import { Button, IconButton, Select } from "./ui";

/** Segundos desde ``startedAt``, atualizados a cada segundo enquanto o componente está na tela. */
export function useElapsed(startedAt: string | null | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return startedAt ? Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000)) : 0;
}

/** Relógio do timer: "4:07", "24:13", "1:02:45". */
export function formatClock(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function useTimerActions() {
  const client = useQueryClient();
  const invalidate = useInvalidateData();
  const settle = async (result: StudyTimer) => {
    client.setQueryData(keys.studyTimer, { active: result.active });
    await invalidate();
    return result;
  };
  const start = useMutation({ mutationFn: (subjectId: string) => api.post<StudyTimer>("/study/timer/start", { subject_id: subjectId }).then(settle) });
  const stop = useMutation({ mutationFn: () => api.post<StudyTimer>("/study/timer/stop", {}).then(settle) });
  return { start, stop };
}

/** Indicador no topo do app enquanto o timer roda, em qualquer tela. */
export function TimerPill({ className }: { className?: string }) {
  const { data } = useStudyTimer();
  const active = data?.active ?? null;
  const elapsed = useElapsed(active?.started_at);
  const { stop } = useTimerActions();
  if (!active) return null;
  return (
    <div className={clsx("flex items-center gap-1 rounded-full border border-line bg-surface pl-3 pr-1 h-9", className)}>
      <Link to="/estudos" className="flex min-w-0 items-center gap-2 text-[13.5px]" aria-label={`Estudando ${active.subject.name}: ${formatClock(elapsed)}. Abrir Estudos`}>
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-gold animate-pulse motion-reduce:animate-none" />
        <span className="hidden sm:inline max-w-[12ch] truncate text-text-2">{active.subject.name}</span>
        <span className="tabular font-mono text-[13px]">{formatClock(elapsed)}</span>
      </Link>
      <IconButton label="Parar o timer" size="sm" variant="ghost" className="!size-7 !rounded-full" loading={stop.isPending} onClick={() => stop.mutate()}>
        <Square className="size-3.5" aria-hidden />
      </IconButton>
    </div>
  );
}

/** Painel de foco da tela Estudos: escolher a matéria e iniciar, ou acompanhar e parar. */
export function FocusPanel({ subjects, onFinished }: { subjects: Subject[]; onFinished?: (session: StudySession) => void }) {
  const { data } = useStudyTimer();
  const active = data?.active ?? null;
  const elapsed = useElapsed(active?.started_at);
  const { start, stop } = useTimerActions();
  const [choice, setChoice] = useState<string>("");
  const selected = choice || subjects[0]?.id || "";
  const block = elapsed >= 50 * 60 ? 50 : elapsed >= 25 * 60 ? 25 : null;

  if (active) {
    return (
      <div className="flex flex-col items-start gap-4">
        <div>
          <p className="text-[13.5px] text-text-2">Estudando agora</p>
          <p className="text-[19px] font-semibold leading-snug">{active.subject.name}</p>
        </div>
        <p className="font-mono tabular text-[52px] sm:text-[60px] leading-none tracking-tight" aria-live="off">
          {formatClock(elapsed)}
        </p>
        <p className="text-[14px] text-text-2 min-h-[1.5em]">
          {block ? `Bloco de ${block} min concluído. Uma pausa curta ajuda a fixar.` : "Celular longe e uma coisa de cada vez."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            icon={<Square className="size-4" aria-hidden />}
            loading={stop.isPending}
            onClick={() => stop.mutate(undefined, { onSuccess: (r) => r.finished && onFinished?.(r.finished) })}
          >
            Parar e salvar
          </Button>
        </div>
        {stop.error && <p role="alert" className="text-[13.5px] text-danger">{stop.error.message}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px] text-text-2">Escolha a matéria e comece. O tempo fica salvo mesmo se você fechar o app.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Matéria" value={selected} onChange={(e) => setChoice(e.target.value)} className="min-w-0 flex-1 sm:max-w-xs">
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </Select>
        <Button variant="primary" icon={<Play className="size-4" aria-hidden />} disabled={!selected} loading={start.isPending} onClick={() => start.mutate(selected)}>
          Começar
        </Button>
      </div>
      {start.error && <p role="alert" className="text-[13.5px] text-danger">{start.error.message}</p>}
    </div>
  );
}
