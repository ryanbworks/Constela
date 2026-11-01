import { starSize } from "../lib/format";

const STEPS = [
  { mag: 1, label: "20+" },
  { mag: 3, label: "5+" },
  { mag: 5, label: "1" },
  { mag: 6, label: "0" },
];

/** Legenda de magnitude desenhada como na margem de um atlas: o ponto e quantas memórias ele representa. */
export function MagnitudeKey({ className }: { className?: string }) {
  return (
    <figure className={className} aria-label="Legenda de magnitude: tamanho da estrela conforme o número de memórias">
      <figcaption className="catalog !text-[10.5px] mb-1.5">Magnitude · memórias</figcaption>
      <ul className="flex items-end gap-4">
        {STEPS.map(({ mag, label }) => (
          <li key={mag} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={mag === 6 ? "rounded-full border border-text-3" : "rounded-full bg-star"}
              style={{ width: starSize(mag), height: starSize(mag) }}
            />
            <span className="tabular text-[11.5px] text-text-3">{label}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
