// Física do céu, compartilhada entre o Mapa do céu e a faixa do painel (um único catálogo).
//
// Simulação de forças (d3-force): as estrelas se repelem, cada relação é uma mola e
// cada constelação (primeira categoria) puxa suas estrelas para o próprio centro.
// Estrelas que o usuário arrastou ficam fixas (posição salva no servidor).
// A simulação é determinística: mesmos dados → mesmo céu, no mapa e no painel.

import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";
import { magnitude, starSize } from "./format";
import type { GraphEdge, GraphNode } from "./types";

export const NO_CATEGORY = "Sem constelação";
export const GROUP_PREFIX = "group:";

export interface Point {
  x: number;
  y: number;
}

export interface SkyNode extends SimulationNodeDatum {
  id: string;
  group: string;
  /** Raio da área ocupada pela estrela (para a colisão). */
  radius: number;
  /** Fixada pelo usuário (arrastada e salva). */
  pinned: boolean;
  /** Nó que representa uma constelação recolhida. */
  isGroup?: boolean;
  count?: number;
}

export interface SkyLink extends SimulationLinkDatum<SkyNode> {
  id: string;
  sameGroup: boolean;
}

export type SkySimulation = Simulation<SkyNode, SkyLink>;

export function constellationOf(node: GraphNode): string {
  return node.categories[0] ?? NO_CATEGORY;
}

function sortGroups(names: Iterable<string>): string[] {
  return [...new Set(names)].sort((a, b) => (a === NO_CATEGORY ? 1 : b === NO_CATEGORY ? -1 : a.localeCompare(b)));
}

/** Centro de cada constelação: um anel ao redor da origem. */
export function constellationAnchors(groups: string[]): Map<string, Point> {
  const names = sortGroups(groups);
  const ring = names.length > 1 ? 130 + names.length * 42 : 0;
  return new Map(
    names.map((name, i) => {
      const angle = (i / names.length) * Math.PI * 2 - Math.PI / 2;
      return [name, { x: Math.cos(angle) * ring, y: Math.sin(angle) * ring }];
    }),
  );
}

/** Posição inicial: espiral áurea ao redor do centro da constelação. */
function seed(anchor: Point, index: number): Point {
  const r = 60 * Math.sqrt(index + 0.5);
  const t = index * 2.39996;
  return { x: anchor.x + Math.cos(t) * r, y: anchor.y + Math.sin(t) * r };
}

export function nodeRadius(count: number): number {
  return (starSize(magnitude(count)) * 1.6) / 2 + 7;
}

interface BuildOptions {
  nodes: GraphNode[];
  edges: GraphEdge[];
  counts: Map<string, number>;
  collapsed?: Set<string>;
}

/** Monta nós e molas da simulação. Constelações recolhidas viram um único nó. */
export function buildSky({ nodes, edges, counts, collapsed = new Set() }: BuildOptions) {
  const anchors = constellationAnchors(nodes.map(constellationOf));
  const perGroup = new Map<string, number>();
  const sky: SkyNode[] = [];
  const groupCounts = new Map<string, number>();
  const redirect = new Map<string, string>();

  for (const node of nodes) {
    const group = constellationOf(node);
    if (collapsed.has(group)) {
      redirect.set(node.id, GROUP_PREFIX + group);
      groupCounts.set(group, (groupCounts.get(group) ?? 0) + 1);
      continue;
    }
    const index = perGroup.get(group) ?? 0;
    perGroup.set(group, index + 1);
    const pinned = node.x !== null && node.y !== null;
    const start = pinned ? { x: node.x!, y: node.y! } : seed(anchors.get(group)!, index);
    sky.push({
      id: node.id,
      group,
      radius: nodeRadius(counts.get(node.id) ?? 0),
      pinned,
      x: start.x,
      y: start.y,
      fx: pinned ? start.x : undefined,
      fy: pinned ? start.y : undefined,
    });
  }
  for (const [group, count] of groupCounts) {
    const anchor = anchors.get(group)!;
    sky.push({ id: GROUP_PREFIX + group, group, radius: 46, pinned: false, isGroup: true, count, x: anchor.x, y: anchor.y });
  }

  const byId = new Map(sky.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const links: SkyLink[] = [];
  for (const edge of edges) {
    const source = redirect.get(edge.source) ?? edge.source;
    const target = redirect.get(edge.target) ?? edge.target;
    if (source === target || !byId.has(source) || !byId.has(target)) continue;
    const key = source < target ? `${source}|${target}` : `${target}|${source}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ id: edge.id, source, target, sameGroup: byId.get(source)!.group === byId.get(target)!.group });
  }
  return { nodes: sky, links, anchors };
}

/** Cria a simulação parada (o chamador decide se roda ao vivo ou de uma vez). */
export function createSimulation(nodes: SkyNode[], links: SkyLink[], anchors: Map<string, Point>): SkySimulation {
  const anchorOf = (n: SkyNode) => anchors.get(n.group) ?? { x: 0, y: 0 };
  return forceSimulation<SkyNode, SkyLink>(nodes)
    .force(
      "link",
      forceLink<SkyNode, SkyLink>(links)
        .id((n) => n.id)
        .distance((l) => (l.sameGroup ? 75 : 150))
        .strength((l) => (l.sameGroup ? 0.45 : 0.06)),
    )
    .force("charge", forceManyBody<SkyNode>().strength(-230).distanceMax(560))
    .force("collide", forceCollide<SkyNode>((n) => n.radius + 24).strength(0.85))
    .force("x", forceX<SkyNode>((n) => anchorOf(n).x).strength(0.075))
    .force("y", forceY<SkyNode>((n) => anchorOf(n).y).strength(0.075))
    .alphaDecay(0.03)
    .velocityDecay(0.34)
    .stop();
}

export const SETTLE_TICKS = 260;

/** Posições finais do céu, calculadas de uma vez (usado na faixa do painel). */
export function settleSky(nodes: GraphNode[], edges: GraphEdge[], counts: Map<string, number>): Map<string, Point> {
  const { nodes: sky, links, anchors } = buildSky({ nodes, edges, counts });
  createSimulation(sky, links, anchors).tick(SETTLE_TICKS);
  return new Map(sky.map((n) => [n.id, { x: n.x ?? 0, y: n.y ?? 0 }]));
}
