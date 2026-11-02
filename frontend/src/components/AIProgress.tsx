import { LoaderCircle } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

/** Feedback real de espera: mede o tempo decorrido, sem estimar uma porcentagem. */
export function AIProgress({ label, hint, source }: { label: string; hint?: string; source?: ReactNode }) {
  const [startedAt] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const elapsed = seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}min ${String(seconds % 60).padStart(2, "0")}s`;

  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="rounded-ctl border border-line-soft bg-surface px-3 py-3 text-[14px]">
      <div className="flex items-start gap-2.5">
        <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-gold-fg motion-reduce:animate-none" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-text">{label}</p>
          {source && <div className="mt-0.5 text-[12.5px] text-text-3">{source}</div>}
          {hint && <p className="mt-1 text-text-2 leading-relaxed">{hint}</p>}
          {seconds >= 30 && (
            <p className="mt-1 text-text-2 leading-relaxed">Ainda aguardando a IA. O processamento pode levar alguns minutos.</p>
          )}
        </div>
        <span aria-hidden="true" className="shrink-0 pt-0.5 font-mono text-[12px] tabular-nums text-text-3">{elapsed}</span>
      </div>
    </div>
  );
}
