import { useEffect, useState } from "react";

/**
 * "Nasce uma constelação": recompensa visual ao salvar uma memória.
 *
 * A estrela dourada (a memória) sai de onde você clicou, as pessoas envolvidas
 * surgem ao redor como estrelas, as linhas da constelação se desenham e o conjunto
 * voa para o ícone do Mapa do céu. Não bloqueia a tela (pointer-events: none) e
 * não aparece com "reduzir movimento" (o toast já confirma o salvamento).
 */

const EVENT = "constela:constellation";
const MAX_STARS = 7;
const TOTAL_MS = 2500;

let lastPointer: { x: number; y: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => (lastPointer = { x: e.clientX, y: e.clientY }), { capture: true, passive: true });
}

export function celebrateConstellation(names: string[], caption = "Nova memória no seu céu") {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { names, caption } }));
}

interface Burst {
  key: number;
  names: string[];
  extra: number;
  caption: string;
  origin: { x: number; y: number };
  center: { x: number; y: number };
  target: { x: number; y: number } | null;
  radius: number;
  width: number;
  height: number;
}

function findMapTarget(): HTMLElement | null {
  const links = [...document.querySelectorAll<HTMLElement>('a[href="/mapa"]')];
  return links.find((el) => el.offsetParent !== null && el.getBoundingClientRect().width > 0) ?? null;
}

export function ConstellationBurst() {
  const [burst, setBurst] = useState<Burst | null>(null);

  useEffect(() => {
    let counter = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onEvent = (e: Event) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const { names = [], caption } = (e as CustomEvent<{ names: string[]; caption: string }>).detail ?? {};
      const width = window.innerWidth;
      const height = window.innerHeight;
      const center = { x: width / 2, y: height * 0.42 };
      const targetEl = findMapTarget();
      const rect = targetEl?.getBoundingClientRect();
      const unique = [...new Set(names)];
      counter += 1;
      setBurst({
        key: counter,
        names: unique.slice(0, MAX_STARS),
        extra: Math.max(0, unique.length - MAX_STARS),
        caption,
        origin: lastPointer ?? { x: center.x, y: height * 0.8 },
        center,
        target: rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null,
        radius: Math.max(72, Math.min(130, Math.min(width, height) * 0.17)),
        width,
        height,
      });
      clearTimeout(timer);
      timer = setTimeout(() => {
        setBurst(null);
        // O ícone do mapa "recebe" a constelação.
        targetEl?.animate(
          [
            { transform: "scale(1)", color: "" },
            { transform: "scale(1.25)", color: "var(--gold-fg)" },
            { transform: "scale(1)", color: "" },
          ],
          { duration: 520, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        );
      }, TOTAL_MS);
    };
    window.addEventListener(EVENT, onEvent);
    return () => {
      window.removeEventListener(EVENT, onEvent);
      clearTimeout(timer);
    };
  }, []);

  if (!burst) return null;
  const { center: c, origin: o, target: t, radius, names } = burst;
  const n = names.length;
  const points = names.map((_, i) => {
    const angle = (i / Math.max(n, 1)) * Math.PI * 2 - Math.PI / 2 + (n === 2 ? Math.PI / 6 : 0);
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * 0.82 };
  });
  const ring = n > 2 ? `M ${points.map((p) => `${p.x} ${p.y}`).join(" L ")} Z` : n === 2 ? `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}` : "";
  const fly = t ? { "--fly-x": `${t.x - c.x}px`, "--fly-y": `${t.y - c.y}px` } : { "--fly-x": "0px", "--fly-y": "-60px" };

  return (
    <div key={burst.key} className="fixed inset-0 z-[75] pointer-events-none" aria-hidden>
      <div className="burst-vignette absolute inset-0" style={{ ["--cx" as string]: `${c.x}px`, ["--cy" as string]: `${c.y}px` }} />
      <svg width={burst.width} height={burst.height} className="absolute inset-0 overflow-visible">
        <g className="burst-fly" style={{ ...fly, transformOrigin: `${c.x}px ${c.y}px` } as React.CSSProperties}>
          {/* A estrela da memória viaja do clique até o centro. */}
          <g style={{ ["--ox" as string]: `${o.x}px`, ["--oy" as string]: `${o.y}px`, ["--cx" as string]: `${c.x}px`, ["--cy" as string]: `${c.y}px` }} className="burst-travel">
            <circle r={radius * 0.95} className="burst-shock" fill="none" stroke="var(--gold)" strokeWidth={1.5} />
            <circle r={26} fill="var(--gold)" className="burst-halo" />
            <circle r={7} fill="var(--gold)" />
          </g>
          <g transform={`translate(${c.x} ${c.y})`}>
            {ring && (
              <path d={ring} pathLength={1} className="burst-line" stroke="var(--friend)" strokeOpacity={0.55} strokeWidth={1.2} fill="none" style={{ animationDelay: `${640 + n * 70}ms` }} />
            )}
            {points.map((p, i) => (
              <line key={`l${i}`} x1={0} y1={0} x2={p.x} y2={p.y} pathLength={1} className="burst-line" stroke="var(--gold)" strokeOpacity={0.7} strokeWidth={1.4} style={{ animationDelay: `${520 + i * 70}ms` }} />
            ))}
            {points.map((p, i) => (
              <g key={`s${i}`} className="burst-star" style={{ ["--sx" as string]: `${p.x}px`, ["--sy" as string]: `${p.y}px`, animationDelay: `${380 + i * 70}ms` }}>
                <circle r={5} fill="var(--star)" />
                <circle r={13} fill="var(--star)" opacity={0.14} />
                <text y={p.y >= 0 ? 26 : -16} textAnchor="middle" className="burst-name" style={{ animationDelay: `${560 + i * 70}ms` }}>
                  {names[i]}
                </text>
              </g>
            ))}
            <text y={radius + 58} textAnchor="middle" className="burst-caption">
              {burst.caption}
              {burst.extra > 0 ? ` · +${burst.extra}` : ""}
            </text>
          </g>
        </g>
      </svg>
    </div>
  );
}
