import { useState } from "react";
import { ENERGY_LABELS, formatDay, MOOD_LABELS } from "../lib/format";
import type { JournalStats } from "../lib/types";

type Series = "mood" | "energy";

/**
 * Humor e energia dos últimos dias em duas faixas separadas (pequenos múltiplos,
 * mesma escala 1–5). Barras finas com topo arredondado, dias sem registro ficam como
 * um traço na linha de base. Cada barra tem dica ao passar o mouse/tocar e há uma
 * tabela equivalente para leitores de tela.
 */
export function MoodChart({ stats, onSelectDay, endLabel = "hoje" }: { stats: JournalStats; onSelectDay?: (day: string) => void; endLabel?: string }) {
  const [hover, setHover] = useState<{ series: Series; index: number } | null>(null);
  const rows: { series: Series; title: string; labels: string[]; avg: number | null }[] = [
    { series: "mood", title: "Humor", labels: MOOD_LABELS, avg: stats.mood_avg },
    { series: "energy", title: "Energia", labels: ENERGY_LABELS, avg: stats.energy_avg },
  ];
  const n = stats.series.length;
  const height = 56;

  return (
    <div className="flex flex-col gap-4">
      {rows.map((row) => (
        <figure key={row.series} className="m-0">
          <figcaption className="flex items-baseline justify-between gap-2 mb-1.5">
            <span className="text-[13.5px] font-medium text-text-2">{row.title}</span>
            <span className="tabular text-[12.5px] text-text-3">{row.avg ? `média ${row.avg.toFixed(1).replace(".", ",")} de 5` : "sem registros"}</span>
          </figcaption>
          <div className="relative">
            <svg viewBox={`0 0 ${n * 10} ${height}`} preserveAspectRatio="none" className="block w-full h-14" aria-hidden>
              {[1, 3, 5].map((level) => (
                <line key={level} x1={0} x2={n * 10} y1={height - (level / 5) * (height - 4)} y2={height - (level / 5) * (height - 4)} stroke="var(--line-soft)" strokeWidth={0.5} vectorEffect="non-scaling-stroke" />
              ))}
              {stats.series.map((day, i) => {
                const value = day[row.series];
                const active = hover?.series === row.series && hover.index === i;
                if (!value) {
                  return <rect key={day.day} x={i * 10 + 2} y={height - 1.5} width={6} height={1.5} fill="var(--line)" />;
                }
                const h = (value / 5) * (height - 4);
                return (
                  <path
                    key={day.day}
                    d={`M${i * 10 + 2},${height} v${-(h - 3)} q0,-3 3,-3 q3,0 3,3 v${h - 3} z`}
                    fill="var(--friend)"
                    opacity={hover && !active ? 0.45 : 0.9}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
              {stats.series.map((day, i) => (
                <button
                  key={day.day}
                  type="button"
                  aria-label={`${formatDay(day.day, false)}: ${day[row.series] ? `${row.title} ${day[row.series]} de 5` : "sem registro"}`}
                  onMouseEnter={() => setHover({ series: row.series, index: i })}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover({ series: row.series, index: i })}
                  onBlur={() => setHover(null)}
                  onClick={() => day.has_entry && onSelectDay?.(day.day)}
                  className="h-full focus-visible:outline-offset-0"
                />
              ))}
            </div>
            {hover?.series === row.series && (
              <div
                role="tooltip"
                className="pointer-events-none absolute -top-2 z-10 rounded-ctl border border-line bg-surface px-2.5 py-1.5 shadow-float text-[12.5px] whitespace-nowrap"
                style={{ left: `${((hover.index + 0.5) / n) * 100}%`, transform: `translate(${hover.index > n / 2 ? "-100%" : "0"}, -100%)` }}
              >
                <span className="tabular text-text-3">{formatDay(stats.series[hover.index].day, false)}</span>{" "}
                <span className="text-text">
                  {stats.series[hover.index][row.series]
                    ? `${stats.series[hover.index][row.series]}/5 · ${row.labels[stats.series[hover.index][row.series] ?? 0]}`
                    : "sem registro"}
                </span>
              </div>
            )}
          </div>
        </figure>
      ))}
      <div className="flex justify-between tabular text-[11.5px] text-text-3 -mt-2" aria-hidden>
        <span>{formatDay(stats.series[0].day, false)}</span>
        <span>{endLabel}</span>
      </div>
      <table className="sr-only">
        <caption>Humor e energia por dia (1 a 5)</caption>
        <thead>
          <tr>
            <th>Dia</th>
            <th>Humor</th>
            <th>Energia</th>
          </tr>
        </thead>
        <tbody>
          {stats.series.filter((d) => d.has_entry).map((d) => (
            <tr key={d.day}>
              <td>{formatDay(d.day)}</td>
              <td>{d.mood ?? "—"}</td>
              <td>{d.energy ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
