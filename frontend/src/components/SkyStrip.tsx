import { useEffect, useMemo, useRef } from "react";
import clsx from "clsx";
import { Link } from "react-router";
import { magnitude, RELATIONSHIP_COLOR, starSize } from "../lib/format";
import { usePrefetchPerson } from "../lib/hooks";
import { settleSky } from "../lib/sky";
import { PersonPortal } from "./PersonPortal";
import { StarField } from "./StarField";
import type { GraphEdge, GraphNode, PersonSummary } from "../lib/types";

// O céu "acende" só na primeira vez que o painel aparece nesta visita ao app.
let alreadyLit = false;

/**
 * Faixa do céu no painel: o mesmo catálogo do Mapa do céu (mesmas coordenadas),
 * ajustado à largura da faixa. Tamanho da estrela = magnitude; linhas nas cores das relações.
 */
/**
 * A faixa é bem mais larga que alta: estrelas que no mapa ficam separadas podem cair uma em
 * cima da outra aqui. Afasta os pares próximos demais sem mudar o desenho geral do céu. A
 * distância horizontal pesa menos que a proporção real da faixa (``aspect``) porque o nome
 * ocupa espaço à direita da estrela.
 */
function spreadApart(stars: { x: number; y: number }[], aspect = 1.5, minGap = 16) {
  for (let round = 0; round < 80; round++) {
    let moved = false;
    for (let i = 0; i < stars.length; i++) {
      for (let j = i + 1; j < stars.length; j++) {
        const a = stars[i];
        const b = stars[j];
        let dx = (b.x - a.x) * aspect;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= minGap) continue;
        if (dist < 0.01) {
          dx = Math.cos(i + j);
          dy = Math.sin(i + j);
          dist = 1;
        }
        const push = (minGap - dist) / 2;
        const ux = dx / dist;
        const uy = dy / dist;
        a.x -= (ux * push) / aspect;
        a.y -= uy * push;
        b.x += (ux * push) / aspect;
        b.y += uy * push;
        moved = true;
      }
    }
    for (const s of stars) {
      s.x = Math.min(84, Math.max(5, s.x));
      s.y = Math.min(86, Math.max(14, s.y));
    }
    if (!moved) break;
  }
}

export function SkyStrip({ nodes, people, edges, className }: { nodes: GraphNode[]; people: PersonSummary[]; edges: GraphEdge[]; className?: string }) {
  const stars = useMemo(() => {
    const counts = new Map(people.map((p) => [p.id, p.memory_count]));
    // Mesma física do Mapa do céu, calculada de uma vez: as duas telas mostram o mesmo céu.
    const positions = settleSky(nodes, edges, counts);
    const pts = [...positions.values()];
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    const scale = (v: number, min: number, max: number, lo: number, hi: number) => (max - min < 1 ? (lo + hi) / 2 : lo + ((v - min) / (max - min)) * (hi - lo));
    const placed = nodes.map((n) => {
      const pos = positions.get(n.id)!;
      const count = counts.get(n.id) ?? 0;
      return {
        node: n,
        count,
        // Margens para os rótulos não saírem da faixa.
        x: scale(pos.x, minX, maxX, 5, 84),
        y: scale(pos.y, minY, maxY, 16, 84),
        mag: magnitude(count),
      };
    });
    spreadApart(placed);
    return placed;
  }, [nodes, people, edges]);
  const prefetch = usePrefetchPerson();
  const byId = new Map(stars.map((s) => [s.node.id, s]));
  // Ordem de brilho: as mais brilhantes acendem primeiro, como estrelas ao anoitecer.
  // Empate de brilho (ex.: ninguém com memórias ainda): quem tem mais conexões vem antes.
  const degree = new Map<string, number>();
  for (const e of edges) {
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  }
  const byBrightness = [...stars].sort((a, b) => a.mag - b.mag || b.count - a.count || (degree.get(b.node.id) ?? 0) - (degree.get(a.node.id) ?? 0));
  const rank = new Map(byBrightness.map((s, i) => [s.node.id, i]));
  // Rótulos só para as estrelas mais brilhantes, para não poluir.
  const labeled = new Set(byBrightness.slice(0, 8).map((s) => s.node.id));

  const lighting = useRef(!alreadyLit && stars.length > 0).current;
  useEffect(() => {
    if (stars.length > 0) alreadyLit = true;
  }, [stars.length]);
  const starDelay = (id: string) => Math.min((rank.get(id) ?? 0) * 60, 900);
  const linesStart = Math.min(stars.length * 60, 900) + 120;

  return (
    <div className={clsx("relative h-[200px] sm:h-[240px] overflow-hidden rounded-panel border border-line-soft bg-rail graticule", className)}>
      <StarField meteors="rare" interactive density={0.7} />
      <svg className="absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {edges.map((e, i) => {
          const a = byId.get(e.source);
          const b = byId.get(e.target);
          if (!a || !b) return null;
          const confirmed = e.status === "confirmed";
          return (
            <line
              key={e.id}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={RELATIONSHIP_COLOR[e.type]}
              strokeOpacity={0.55}
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
              strokeDasharray={confirmed ? undefined : "3 4"}
              // As linhas da constelação se desenham depois que as estrelas acendem.
              className={lighting ? (confirmed ? "line-draw" : "line-fade") : undefined}
              style={lighting ? { animationDelay: `${linesStart + Math.min(i * 45, 600)}ms` } : undefined}
            />
          );
        })}
      </svg>
      <ul aria-label="Pessoas no seu céu">
        {stars.map((s) => {
          const size = starSize(s.mag);
          return (
            <li key={s.node.id} className="absolute" style={{ left: `${s.x}%`, top: `${s.y}%`, transform: `translate(-${size / 2 + 6}px, -50%)` }}>
              <Link
                to={`/pessoas/${s.node.id}`}
                viewTransition
                state={{ name: s.node.name, photo: s.node.photo_url }}
                onPointerEnter={() => prefetch(s.node.id)}
                onPointerDown={() => prefetch(s.node.id)}
                onFocus={() => prefetch(s.node.id)}
                className="group flex items-center gap-1.5 rounded-full p-1.5 focus-visible:outline-gold-fg"
                aria-label={`${s.node.name}, ${s.count} memórias`}
              >
                <span className={s.mag === 6 ? undefined : "star-twinkle"} style={{ ["--twinkle-delay" as string]: `-${(rank.get(s.node.id) ?? 0) * 0.7}s` }}>
                  <PersonPortal personId={s.node.id}>
                    <span
                      className={clsx("block rounded-full", s.mag === 6 ? "border border-text-3" : "bg-star", lighting && "star-ignite")}
                      style={{ width: size, height: size, animationDelay: lighting ? `${starDelay(s.node.id)}ms` : undefined }}
                    />
                  </PersonPortal>
                </span>
                <span
                  className={clsx(
                    labeled.has(s.node.id)
                      ? "text-[12.5px] text-text-2 whitespace-nowrap group-hover:text-text transition-colors"
                      : "sr-only group-hover:not-sr-only group-focus-visible:not-sr-only text-[12.5px] whitespace-nowrap",
                    lighting && labeled.has(s.node.id) && "label-in",
                  )}
                  style={lighting ? { animationDelay: `${starDelay(s.node.id) + 220}ms` } : undefined}
                >
                  {s.node.name.split(" ")[0]}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
