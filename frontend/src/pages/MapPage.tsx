import {
  Background,
  BackgroundVariant,
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useInternalNode,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useStoreApi,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import clsx from "clsx";
import { Crosshair, Layers, Maximize2, MessageCircle, Minus, Pin, PinOff, Plus, RotateCcw, Search, SlidersHorizontal, UserRound, X } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAppActions } from "../components/app-context";
import { MagnitudeKey } from "../components/MagnitudeKey";
import { PersonPortal } from "../components/PersonPortal";
import { StarField } from "../components/StarField";
import { ConfirmDialog } from "../components/overlays";
import { Avatar, Button, EmptyState, ErrorState, IconButton, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { magnitude, RELATIONSHIP_COLOR, RELATIONSHIP_LABELS, RELATIONSHIP_TYPES, starSize } from "../lib/format";
import { useGraph, useInvalidateData, useIsDesktop, useMediaQuery, usePeople, usePerson } from "../lib/hooks";
import { buildSky, constellationOf, createSimulation, GROUP_PREFIX, NO_CATEGORY, SETTLE_TICKS, type SkyNode, type SkySimulation } from "../lib/sky";
import type { GraphEdge, GraphNode, PersonSummary, RelationshipType } from "../lib/types";

type Highlight = "normal" | "focus" | "neighbor" | "dim";
type StarData = { name: string; mag: number; state: Highlight; showLabel: boolean; twinkle: number };
type GroupData = { name: string; count: number; dim: boolean };
type LabelData = { name: string };
type MapNode = Node<StarData, "star"> | Node<GroupData, "group"> | Node<LabelData, "label">;
type LineData = { type: RelationshipType; label: string | null; status: string; state: "normal" | "lit" | "dim"; motion: boolean };

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ------------------------------------------------------------------ nós
const hiddenHandle = "!opacity-0 !pointer-events-none !min-w-0 !min-h-0 !w-px !h-px !border-0 !left-1/2 !top-1/2";

const StarNode = memo(function StarNode({ id, data, selected }: NodeProps<Node<StarData, "star">>) {
  const size = starSize(data.mag) * 1.6;
  return (
    <div
      className={clsx("relative transition-opacity duration-300", data.state === "dim" && "opacity-25")}
      style={{ width: size + 14, height: size + 14 }}
      aria-label={`${data.name}, magnitude ${data.mag}`}
    >
      <Handle type="target" position={Position.Top} className={hiddenHandle} isConnectable={false} />
      <Handle type="source" position={Position.Top} className={hiddenHandle} isConnectable={false} />
      <PersonPortal personId={id} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
      <span
        className={clsx(
          "block rounded-full transition-transform duration-300",
          data.mag === 6 ? "border-[1.5px] border-text-3 bg-rail" : "bg-star star-twinkle",
          (selected || data.state === "focus") && "ring-2 ring-gold-fg ring-offset-[3px] ring-offset-[var(--rail)] scale-110",
          data.state === "neighbor" && "scale-105",
        )}
        style={{ width: size, height: size, ["--twinkle-delay" as string]: `${-data.twinkle}s`, ["--twinkle-duration" as string]: `${3.2 + (data.twinkle % 2.6)}s` }}
      />
      </PersonPortal>
      {data.showLabel && (
        <span
          className={clsx(
            "absolute left-full top-1/2 -translate-y-1/2 ml-0.5 whitespace-nowrap leading-none pointer-events-none transition-colors duration-300",
            data.state === "focus" ? "text-text font-semibold text-[14.5px]" : data.state === "neighbor" ? "text-text text-[13px]" : "text-text-2 text-[13px]",
          )}
        >
          {data.name}
        </span>
      )}
    </div>
  );
});

const GroupNode = memo(function GroupNode({ data }: NodeProps<Node<GroupData, "group">>) {
  return (
    <div className={clsx("relative flex items-center gap-2 rounded-full border border-dashed border-text-3 bg-rail/85 px-3 py-1.5 transition-opacity duration-300", data.dim && "opacity-30")}>
      <Handle type="target" position={Position.Top} className={hiddenHandle} isConnectable={false} />
      <Handle type="source" position={Position.Top} className={hiddenHandle} isConnectable={false} />
      <span className="flex -space-x-1" aria-hidden>
        <span className="size-2 rounded-full bg-star" />
        <span className="size-1.5 rounded-full bg-star mt-0.5" />
        <span className="size-2.5 rounded-full bg-star" />
      </span>
      <span className="catalog !text-text-2 whitespace-nowrap">
        {data.name} · {data.count}
      </span>
    </div>
  );
});

const LabelNode = memo(function LabelNode({ data }: NodeProps<Node<LabelData, "label">>) {
  return <span className="catalog whitespace-nowrap pointer-events-none !text-[10.5px] opacity-80">{data.name}</span>;
});

const nodeTypes = { star: StarNode, group: GroupNode, label: LabelNode };

// ---------------------------------------------------------------- arestas
function center(node: ReturnType<typeof useInternalNode>) {
  if (!node) return null;
  const { x, y } = node.internals.positionAbsolute;
  return { x: x + (node.measured.width ?? 0) / 2, y: y + (node.measured.height ?? 0) / 2 };
}

function LineEdge({ id, source, target, data }: EdgeProps<Edge<LineData>>) {
  const a = center(useInternalNode(source));
  const b = center(useInternalNode(target));
  if (!a || !b || !data) return null;
  const path = `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  const color = RELATIONSHIP_COLOR[data.type];
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: color,
          strokeWidth: data.state === "lit" ? 2.4 : 1.3,
          opacity: data.state === "dim" ? 0.12 : data.state === "lit" ? 1 : 0.55,
          strokeDasharray: data.status === "confirmed" ? undefined : "5 5",
          transition: "opacity 300ms, stroke-width 300ms",
        }}
      />
      {/* Pulso de luz percorrendo as conexões da estrela em foco. */}
      {data.state === "lit" && data.motion && (
        <circle r={3} fill={color} opacity={0.9}>
          <animateMotion dur="2.4s" repeatCount="indefinite" path={path} />
        </circle>
      )}
      {data.state === "lit" && data.label && (
        <EdgeLabelRenderer>
          <span
            className="absolute pointer-events-none rounded-[5px] bg-rail/90 px-1.5 py-0.5 text-[11.5px] text-text-2"
            style={{ transform: `translate(-50%, -50%) translate(${(a.x + b.x) / 2}px, ${(a.y + b.y) / 2}px)` }}
          >
            {data.label}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const edgeTypes = { line: LineEdge };

// ---------------------------------------------------------------- página
export function MapPage() {
  const { data: graph, isLoading, error, refetch } = useGraph();
  const { data: people } = usePeople();
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !graph || !people) return <Spinner />;
  if (graph.nodes.length === 0) {
    return (
      <EmptyState title="O mapa do céu está vazio" action={<Link to="/pessoas" className="text-gold-fg hover:underline">Cadastrar pessoas</Link>}>
        Cada pessoa cadastrada vira uma estrela, e cada relacionamento vira uma linha entre elas.
      </EmptyState>
    );
  }
  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-5 lg:-mt-7 -mb-[calc(96px+env(safe-area-inset-bottom))] lg:-mb-10 h-[calc(100dvh-56px-env(safe-area-inset-top)-64px-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-57px)] relative bg-rail">
      <ReactFlowProvider>
        <StarChart nodes={graph.nodes} edges={graph.edges} people={people} />
      </ReactFlowProvider>
    </div>
  );
}

function StarChart({ nodes: graphNodes, edges: graphEdges, people }: { nodes: GraphNode[]; edges: GraphEdge[]; people: PersonSummary[] }) {
  const desktop = useIsDesktop();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const flow = useReactFlow();
  const store = useStoreApi();
  const invalidate = useInvalidateData();
  // O céu profundo acompanha o pan/zoom do mapa em profundidade (paralaxe).
  const getViewport = useCallback(() => {
    const [x, y, zoom] = store.getState().transform;
    return { x, y, zoom };
  }, [store]);
  const [params, setParams] = useSearchParams();
  const focusId = params.get("foco");
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hiddenTypes, setHiddenTypes] = useState<Set<RelationshipType>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [pinned, setPinned] = useState<Set<string>>(() => new Set(graphNodes.filter((n) => n.x !== null).map((n) => n.id)));
  const counts = useMemo(() => new Map(people.map((p) => [p.id, p.memory_count])), [people]);
  const names = useMemo(() => new Map(graphNodes.map((n) => [n.id, n.name])), [graphNodes]);

  const simRef = useRef<SkySimulation | null>(null);
  const skyRef = useRef<Map<string, SkyNode>>(new Map());
  const firstBuild = useRef(true);
  /** Entrada pendente: roda quando o React Flow terminar de medir as estrelas. */
  const pendingIntro = useRef(false);
  const anchorsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const flowRef = useRef(flow);
  flowRef.current = flow;
  const countsRef = useRef(counts);
  countsRef.current = counts;

  useEffect(() => setPinned(new Set(graphNodes.filter((n) => n.x !== null).map((n) => n.id))), [graphNodes]);

  const setFocus = useCallback(
    (id: string | null) => {
      const next = new URLSearchParams(params);
      if (id) next.set("foco", id);
      else next.delete("foco");
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  const constellations = useMemo(() => {
    const map = new Map<string, number>();
    graphNodes.forEach((n) => map.set(constellationOf(n), (map.get(constellationOf(n)) ?? 0) + 1));
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [graphNodes]);

  const visibleEdges = useMemo(() => graphEdges.filter((e) => !hiddenTypes.has(e.type)), [graphEdges, hiddenTypes]);

  // Destaque: a estrela em foco (clique) ou, no computador, a estrela sob o mouse.
  const highlightId = focusId ?? hoverId;
  const neighbors = useMemo(() => {
    const set = new Set<string>();
    if (!highlightId) return set;
    visibleEdges.forEach((e) => {
      if (e.source === highlightId) set.add(e.target);
      if (e.target === highlightId) set.add(e.source);
    });
    return set;
  }, [highlightId, visibleEdges]);

  const many = graphNodes.length > 40;
  const decorate = useCallback(
    (node: MapNode): MapNode => {
      if (node.type === "star") {
        const mag = magnitude(counts.get(node.id) ?? 0);
        const state: Highlight = !highlightId ? "normal" : node.id === highlightId ? "focus" : neighbors.has(node.id) ? "neighbor" : "dim";
        return {
          ...node,
          selected: node.id === focusId,
          data: { name: names.get(node.id) ?? "", mag, state, showLabel: !many || mag <= 3 || state !== "normal", twinkle: (hash(node.id) % 600) / 100 },
        };
      }
      if (node.type === "group") return { ...node, data: { ...node.data, dim: Boolean(highlightId) } };
      return node;
    },
    [counts, names, highlightId, neighbors, focusId, many],
  );
  const decorateRef = useRef(decorate);
  decorateRef.current = decorate;

  const [nodes, setNodes, onNodesChange] = useNodesState<MapNode>([]);

  /** Copia as posições da simulação para o React Flow (a cada quadro enquanto ela se move). */
  const syncPositions = useCallback(() => {
    const sky = skyRef.current;
    const tops = new Map<string, { sum: number; n: number; minY: number }>();
    sky.forEach((s) => {
      if (s.isGroup) return;
      const t = tops.get(s.group) ?? { sum: 0, n: 0, minY: Infinity };
      t.sum += s.x ?? 0;
      t.n += 1;
      t.minY = Math.min(t.minY, (s.y ?? 0) - s.radius);
      tops.set(s.group, t);
    });
    setNodes((current) =>
      current.map((node) => {
        if (node.type === "label") {
          const t = tops.get((node.data as LabelData).name);
          return t ? { ...node, position: { x: t.sum / t.n, y: t.minY - 30 } } : node;
        }
        const s = sky.get(node.id);
        return s ? { ...node, position: { x: s.x ?? 0, y: s.y ?? 0 } } : node;
      }),
    );
  }, [setNodes]);

  // Monta (ou remonta) a simulação quando muda o conjunto de estrelas, molas ou constelações recolhidas.
  useEffect(() => {
    const previous = skyRef.current;
    const counts = countsRef.current;
    const { nodes: sky, links, anchors } = buildSky({ nodes: graphNodes, edges: visibleEdges, counts, collapsed });
    // Continuidade: quem já estava na tela continua de onde estava.
    for (const s of sky) {
      const old = previous.get(s.id);
      if (old && !s.pinned) {
        s.x = old.x;
        s.y = old.y;
      }
    }
    skyRef.current = new Map(sky.map((s) => [s.id, s]));
    const sim = createSimulation(sky, links, anchors);
    simRef.current = sim;

    const groupsShown = [...new Set(sky.filter((s) => !s.isGroup).map((s) => s.group))];
    const showLabels = groupsShown.length > 1 || (groupsShown.length === 1 && groupsShown[0] !== NO_CATEGORY);
    const build = (): MapNode[] => [
      ...(showLabels
        ? groupsShown.map((g): MapNode => ({ id: `label:${g}`, type: "label", position: { x: 0, y: 0 }, data: { name: g }, draggable: false, selectable: false, focusable: false }))
        : []),
      ...sky.map((s): MapNode =>
        s.isGroup
          ? { id: s.id, type: "group", position: { x: s.x ?? 0, y: s.y ?? 0 }, data: { name: s.group, count: s.count ?? 0, dim: false } }
          : decorateRef.current({ id: s.id, type: "star", position: { x: s.x ?? 0, y: s.y ?? 0 }, data: { name: "", mag: 6, state: "normal", showLabel: true, twinkle: 0 } }),
      ),
    ];

    anchorsRef.current = anchors;
    sim.on("tick", syncPositions);
    if (firstBuild.current) {
      firstBuild.current = false;
      // Calcula o céu já acomodado; a câmera é enquadrada nele assim que as estrelas forem medidas.
      sim.tick(SETTLE_TICKS);
      setNodes(build());
      syncPositions();
      pendingIntro.current = true;
    } else {
      setNodes(build());
      syncPositions();
      if (reducedMotion) {
        sim.tick(SETTLE_TICKS);
        syncPositions();
      } else sim.alpha(0.5).restart();
    }
    return () => {
      sim.stop();
    };
    // `desktop` e `reducedMotion` só importam na montagem; não reconstruir o céu por causa deles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graphNodes, visibleEdges, collapsed, setNodes, syncPositions]);

  // Entrada: enquadra o céu acomodado e então as estrelas "desabrocham" do centro de cada constelação.
  const measured = useNodesInitialized();
  useEffect(() => {
    if (!measured || !pendingIntro.current) return;
    pendingIntro.current = false;
    requestAnimationFrame(async () => {
      const flow = flowRef.current;
      const sky = [...skyRef.current.values()];
      await flow.fitView({ padding: 0.25, maxZoom: 1.2 });
      if (!desktop && flow.getZoom() < 0.8) {
        // No celular, um céu grande inteiro fica ilegível: abre perto da estrela mais brilhante.
        const counts = countsRef.current;
        const brightest = sky.filter((s) => !s.isGroup).sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))[0];
        if (brightest) flow.setCenter(brightest.x ?? 0, brightest.y ?? 0, { zoom: 0.85 });
      }
      const focus = new URLSearchParams(window.location.search).get("foco");
      const spot = focus ? skyRef.current.get(focus) : undefined;
      if (spot) flow.setCenter(spot.x ?? 0, spot.y ?? 0, { zoom: 1.2, duration: 600 });
      if (reducedMotion) return;
      for (const s of sky) {
        if (s.pinned) continue;
        const anchor = anchorsRef.current.get(s.group) ?? { x: 0, y: 0 };
        s.x = anchor.x + ((s.x ?? 0) - anchor.x) * 0.3;
        s.y = anchor.y + ((s.y ?? 0) - anchor.y) * 0.3;
        s.vx = 0;
        s.vy = 0;
      }
      simRef.current?.alpha(0.9).restart();
    });
  }, [measured, desktop, reducedMotion]);

  // Atualiza destaques (foco, vizinhos, mouse) sem mexer na física.
  useEffect(() => {
    setNodes((current) => current.map((n) => decorate(n)));
  }, [decorate, setNodes]);

  const edges: Edge<LineData>[] = useMemo(() => {
    const redirect = new Map<string, string>();
    graphNodes.forEach((n) => collapsed.has(constellationOf(n)) && redirect.set(n.id, GROUP_PREFIX + constellationOf(n)));
    const seen = new Set<string>();
    const result: Edge<LineData>[] = [];
    for (const e of visibleEdges) {
      const source = redirect.get(e.source) ?? e.source;
      const target = redirect.get(e.target) ?? e.target;
      if (source === target) continue;
      const key = `${source}|${target}|${e.type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const lit = highlightId !== null && (e.source === highlightId || e.target === highlightId);
      result.push({
        id: e.id,
        source,
        target,
        type: "line",
        selectable: false,
        data: {
          type: e.type,
          label: e.label ?? RELATIONSHIP_LABELS[e.type],
          status: e.status,
          state: !highlightId ? "normal" : lit ? "lit" : "dim",
          motion: !reducedMotion && Boolean(focusId),
        },
      });
    }
    return result;
  }, [visibleEdges, graphNodes, collapsed, highlightId, focusId, reducedMotion]);

  /** Aproxima a câmera da estrela e das vizinhas, com animação. */
  const frame = useCallback(
    (id: string) => {
      const ids = [id];
      visibleEdges.forEach((e) => {
        if (e.source === id) ids.push(e.target);
        if (e.target === id) ids.push(e.source);
      });
      const known = ids.filter((i) => skyRef.current.has(i));
      const padding = desktop
        ? ({ top: "90px", left: "90px", bottom: "90px", right: "380px" } as const)
        : ({ top: "90px", x: "40px", bottom: "250px" } as const);
      if (known.length > 1) flow.fitView({ nodes: known.map((i) => ({ id: i })), duration: 650, padding, maxZoom: 1.4 });
      else {
        const s = skyRef.current.get(id);
        if (s) flow.setCenter(s.x ?? 0, s.y ?? 0, { zoom: Math.max(flow.getZoom(), 1.1), duration: 650 });
      }
    },
    [flow, visibleEdges, desktop],
  );

  const savePositions = useCallback(async (positions: { id: string; x: number | null; y: number | null }[]) => {
    try {
      await api.put("/graph/positions", { positions });
    } catch {
      /* falha silenciosa: a posição volta ao recarregar */
    }
  }, []);

  const unpin = useCallback(
    (id: string) => {
      const s = skyRef.current.get(id);
      if (!s) return;
      s.fx = null;
      s.fy = null;
      s.pinned = false;
      setPinned((p) => {
        const next = new Set(p);
        next.delete(id);
        return next;
      });
      simRef.current?.alpha(0.4).restart();
      savePositions([{ id, x: null, y: null }]);
    },
    [savePositions],
  );

  const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const matches = search.trim() ? graphNodes.filter((n) => normalize([n.name, ...n.nicknames].join(" ")).includes(normalize(search))).slice(0, 6) : [];

  const pick = (id: string) => {
    setFocus(id);
    frame(id);
    setSearch("");
  };

  return (
    <>
      <StarField getViewport={getViewport} meteors="rare" warp />
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        nodeOrigin={[0.5, 0.5]}
        onNodeClick={(_, node) => {
          if (node.type === "group") {
            const name = (node.data as GroupData).name;
            setCollapsed((c) => {
              const next = new Set(c);
              next.delete(name);
              return next;
            });
          } else if (node.type === "star") {
            if (node.id === focusId) setFocus(null);
            else {
              setFocus(node.id);
              frame(node.id);
            }
          }
        }}
        onNodeMouseEnter={(_, node) => {
          if (desktop && node.type === "star") setHoverId(node.id);
        }}
        onNodeMouseLeave={() => setHoverId(null)}
        onPaneClick={() => setFocus(null)}
        // Arrastar: a estrela segue o dedo/mouse e as conexões vêm junto, como molas.
        onNodeDragStart={(_, node) => {
          const s = skyRef.current.get(node.id);
          if (!s) return;
          s.fx = s.x;
          s.fy = s.y;
          if (!reducedMotion) simRef.current?.alphaTarget(0.3).restart();
        }}
        onNodeDrag={(_, node) => {
          const s = skyRef.current.get(node.id);
          if (!s) return;
          s.fx = node.position.x;
          s.fy = node.position.y;
          if (reducedMotion) {
            s.x = node.position.x;
            s.y = node.position.y;
          }
        }}
        onNodeDragStop={(_, node) => {
          simRef.current?.alphaTarget(0);
          const s = skyRef.current.get(node.id);
          if (!s) return;
          if (node.type === "star") {
            // Fica onde o usuário soltou: fixada e salva no servidor.
            s.pinned = true;
            setPinned((p) => new Set(p).add(node.id));
            savePositions([{ id: node.id, x: Math.round(node.position.x * 10) / 10, y: Math.round(node.position.y * 10) / 10 }]);
          } else {
            s.fx = null;
            s.fy = null;
          }
        }}
        nodeDragThreshold={4}
        minZoom={0.15}
        maxZoom={2.5}
        proOptions={{ hideAttribution: true }}
        nodesConnectable={false}
        elementsSelectable
        zoomOnDoubleClick={false}
        aria-label="Mapa do céu: pessoas e relacionamentos"
      >
        <Background variant={BackgroundVariant.Lines} gap={96} lineWidth={1} color="var(--grid)" />
        <Panel position={desktop ? "bottom-left" : "top-right"} className="!m-3">
          <div className="flex flex-col overflow-hidden rounded-ctl border border-line bg-surface/95 shadow-float">
            <IconButton label="Aproximar" className="rounded-none" onClick={() => flow.zoomIn({ duration: 250 })}>
              <Plus className="size-4" aria-hidden />
            </IconButton>
            <IconButton label="Afastar" className="rounded-none border-t border-line-soft" onClick={() => flow.zoomOut({ duration: 250 })}>
              <Minus className="size-4" aria-hidden />
            </IconButton>
            <IconButton label="Ver o céu inteiro" className="rounded-none border-t border-line-soft" onClick={() => flow.fitView({ padding: 0.3, duration: 600 })}>
              <Maximize2 className="size-4" aria-hidden />
            </IconButton>
          </div>
        </Panel>
        {desktop && graphNodes.length > 30 && <MiniMap pannable zoomable nodeColor="var(--text-3)" className="!rounded-ctl !border !border-line" position="bottom-right" />}
      </ReactFlow>

      {/* Barra de ferramentas */}
      <div className="absolute left-3 top-3 right-16 lg:right-auto flex flex-col gap-2 max-w-sm">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-text-3" aria-hidden />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches[0]) pick(matches[0].id);
              }}
              placeholder="Encontrar estrela"
              aria-label="Encontrar pessoa no mapa"
              className="w-full h-10 rounded-ctl border border-line bg-surface/95 pl-9 pr-3 text-base sm:text-[14.5px] placeholder:text-text-3 focus:outline-none focus:border-gold-fg"
            />
            {matches.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full rounded-ctl border border-line bg-surface shadow-float p-1" role="listbox">
                {matches.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="w-full text-left rounded-[8px] px-2.5 py-2 text-[14.5px] hover:bg-surface-2" onClick={() => pick(m.id)}>
                      {m.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <IconButton label={showFilters ? "Esconder filtros" : "Filtros e constelações"} variant={showFilters ? "secondary" : "ghost"} className="bg-surface/95 border border-line" onClick={() => setShowFilters((v) => !v)}>
            <SlidersHorizontal className="size-4" aria-hidden />
          </IconButton>
        </div>

        {showFilters && (
          <div className="rounded-panel border border-line bg-surface/95 backdrop-blur-sm p-3 flex flex-col gap-3 max-h-[60dvh] overflow-y-auto">
            <fieldset>
              <legend className="catalog mb-2">Relações</legend>
              <div className="flex flex-wrap gap-1.5">
                {RELATIONSHIP_TYPES.map((t) => {
                  const on = !hiddenTypes.has(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setHiddenTypes((h) => {
                          const next = new Set(h);
                          if (next.has(t)) next.delete(t);
                          else next.add(t);
                          return next;
                        })
                      }
                      className={clsx("inline-flex items-center gap-1.5 h-8 rounded-full border px-2.5 text-[13px]", on ? "border-line text-text" : "border-line-soft text-text-3 line-through")}
                    >
                      <span className="h-[3px] w-3.5 rounded-full" style={{ background: RELATIONSHIP_COLOR[t] }} aria-hidden />
                      {RELATIONSHIP_LABELS[t]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <fieldset>
              <legend className="catalog mb-2">Constelações</legend>
              <ul className="flex flex-col gap-0.5">
                {constellations.map(([name, count]) => {
                  const isCollapsed = collapsed.has(name);
                  return (
                    <li key={name}>
                      <button
                        type="button"
                        aria-pressed={!isCollapsed}
                        onClick={() =>
                          setCollapsed((c) => {
                            const next = new Set(c);
                            if (next.has(name)) next.delete(name);
                            else next.add(name);
                            return next;
                          })
                        }
                        className="w-full flex items-center gap-2 rounded-[8px] px-2 h-9 text-[14px] hover:bg-surface-2"
                      >
                        <Layers className={clsx("size-4", isCollapsed ? "text-text-3" : "text-text-2")} aria-hidden />
                        <span className="flex-1 text-left">{name}</span>
                        <span className="tabular text-[12px] text-text-3">{count}</span>
                        <span className="text-[12px] text-text-3 w-16 text-right">{isCollapsed ? "recolhida" : "aberta"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            <div className="flex flex-wrap gap-2 border-t border-line-soft pt-3">
              <Button size="sm" variant="ghost" onClick={() => flow.fitView({ padding: 0.3, duration: 600 })} icon={<Crosshair className="size-3.5" aria-hidden />}>
                Ver tudo
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setResetOpen(true)} icon={<RotateCcw className="size-3.5" aria-hidden />}>
                Reorganizar
              </Button>
            </div>
            <MagnitudeKey />
            <p className="text-[12.5px] text-text-3">
              Arraste uma estrela e as conexões vêm junto. Onde você soltar, ela fica fixa. Linha tracejada = relação não confirmada.
            </p>
          </div>
        )}
      </div>

      {focusId && (
        <FocusCard
          personId={focusId}
          pinned={pinned.has(focusId)}
          onUnpin={() => unpin(focusId)}
          onClose={() => setFocus(null)}
          onCenter={() => frame(focusId)}
        />
      )}

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Reorganizar o mapa?"
        description="Todas as estrelas fixadas são soltas e o céu se reorganiza sozinho por constelação."
        confirmLabel="Reorganizar"
        onConfirm={async () => {
          await api.delete("/graph/positions");
          setResetOpen(false);
          skyRef.current.forEach((s) => {
            s.fx = null;
            s.fy = null;
            s.pinned = false;
          });
          setPinned(new Set());
          simRef.current?.alpha(1).restart();
          await invalidate();
          setTimeout(() => flow.fitView({ padding: 0.3, duration: 700 }), 1400);
        }}
      />
    </>
  );
}

/** Painel da estrela em foco: lateral no computador, cartão inferior (não modal) no celular. */
function FocusCard({ personId, pinned, onUnpin, onClose, onCenter }: { personId: string; pinned: boolean; onUnpin: () => void; onClose: () => void; onCenter: () => void }) {
  const { data: person } = usePerson(personId);
  const { openChat } = useAppActions();
  if (!person) return null;
  const likes = person.attributes.filter((a) => a.kind === "like" || a.kind === "interest").slice(0, 5);
  return (
    <section
      aria-label={`Estrela em foco: ${person.name}`}
      className="absolute z-10 inset-x-2 bottom-2 lg:inset-x-auto lg:right-4 lg:top-4 lg:bottom-auto lg:w-[320px] rounded-panel border border-line bg-surface/97 backdrop-blur-sm shadow-float p-4 animate-[rise_260ms_var(--ease-out-expo)]"
    >
      <div className="flex items-start gap-3">
        <Avatar name={person.name} photoUrl={person.photo_url} size={48} memoryCount={person.memory_count} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold truncate">{person.name}</h2>
          <p className="tabular text-[12.5px] text-text-3">
            mag {magnitude(person.memory_count)} · {person.memory_count} memórias · {person.relationship_count} conexões
          </p>
        </div>
        <IconButton label="Fechar" size="sm" onClick={onClose}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      {likes.length > 0 && (
        <p className="mt-3 text-[14px] text-text-2 line-clamp-2">
          <span className="text-text-3">Gosta de </span>
          {likes.map((a) => a.value).join(", ")}
        </p>
      )}
      {person.relationships.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5 max-lg:hidden">
          {person.relationships.slice(0, 6).map((r) => (
            <li key={r.id} className="inline-flex items-center gap-1.5 text-[13px] text-text-2">
              <span className="h-[3px] w-3 rounded-full" style={{ background: RELATIONSHIP_COLOR[r.type] }} aria-hidden />
              {r.person.name}
            </li>
          ))}
        </ul>
      )}
      {pinned && (
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-text-3">
          <Pin className="size-3.5" aria-hidden /> Fixada onde você soltou.
          <button type="button" onClick={onUnpin} className="inline-flex items-center gap-1 text-text-2 underline underline-offset-2 hover:text-text">
            <PinOff className="size-3.5" aria-hidden /> Soltar
          </button>
        </p>
      )}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Link to={`/pessoas/${person.id}`} viewTransition state={{ name: person.name, photo: person.photo_url }} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-ctl bg-gold text-gold-ink text-[14px] font-semibold">
          <UserRound className="size-4" aria-hidden /> Perfil
        </Link>
        <Button size="md" onClick={onCenter} icon={<Crosshair className="size-4" aria-hidden />} className="!text-[14px] !px-2">
          Centralizar
        </Button>
        <Button size="md" onClick={() => openChat({ personId: person.id })} icon={<MessageCircle className="size-4" aria-hidden />} className="!text-[14px] !px-2">
          IA
        </Button>
      </div>
    </section>
  );
}
