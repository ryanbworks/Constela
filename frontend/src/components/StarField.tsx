import { useEffect, useRef } from "react";

/**
 * Céu profundo: campo de estrelas em canvas com três camadas de profundidade.
 *
 * - Paralaxe: camadas distantes se movem menos que as próximas — com o mouse,
 *   com a inclinação do celular (Android) e com o pan/zoom do mapa (`getViewport`).
 * - Cintilação, estrelas cadentes ocasionais e entrada em "velocidade da luz" (`warp`).
 * - Semente fixa: o céu de fundo é sempre o mesmo, como um céu de verdade.
 * - Para quando a aba ou o elemento não está visível; com "reduzir movimento" o céu fica parado.
 */

interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

interface StarFieldProps {
  className?: string;
  /** Viewport externo (ex.: o mapa) que move o céu em profundidade. */
  getViewport?: () => Viewport;
  meteors?: "often" | "rare" | false;
  warp?: boolean;
  /** Paralaxe com mouse e inclinação do aparelho. */
  interactive?: boolean;
  /** Estrelas por 10.000 px². */
  density?: number;
}

interface Star {
  x: number;
  y: number;
  layer: 0 | 1 | 2;
  r: number;
  a: number;
  phase: number;
  speed: number;
  tint: 0 | 1 | 2;
}

interface Meteor {
  x: number;
  y: number;
  dx: number;
  dy: number;
  born: number;
  life: number;
  length: number;
}

const DEPTH = [0.07, 0.18, 0.4];
const POINTER_PARALLAX = [5, 12, 26];
const WARP_MS = 1000;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeStars(count: number): Star[] {
  const rand = mulberry32(0x5eed_ce1);
  return Array.from({ length: count }, () => {
    const roll = rand();
    const layer: Star["layer"] = roll < 0.58 ? 0 : roll < 0.88 ? 1 : 2;
    const tintRoll = rand();
    return {
      x: rand(),
      y: rand(),
      layer,
      r: [0.45, 0.8, 1.25][layer] + rand() * [0.45, 0.55, 0.75][layer],
      a: [0.35, 0.55, 0.85][layer] * (0.6 + rand() * 0.4),
      phase: rand() * Math.PI * 2,
      speed: 0.6 + rand() * 1.8,
      tint: tintRoll < 0.8 ? 0 : tintRoll < 0.92 ? 1 : 2,
    };
  });
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const mod = (v: number, m: number) => ((v % m) + m) % m;

function readColors() {
  const css = getComputedStyle(document.documentElement);
  const light = document.documentElement.getAttribute("data-theme") === "light";
  return {
    tints: [css.getPropertyValue("--star").trim() || "#f1ecdf", css.getPropertyValue("--friend").trim() || "#9db8ff", css.getPropertyValue("--gold").trim() || "#f2c66d"],
    alpha: light ? 0.5 : 1,
  };
}

export function StarField({ className, getViewport, meteors = "rare", warp = false, interactive = false, density = 1 }: StarFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportGetter = useRef(getViewport);
  viewportGetter.current = getViewport;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let colors = readColors();
    let stars: Star[] = [];
    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let lastDraw = 0;
    let visible = true;
    let dirty = true;
    const start = performance.now();
    const meteorsList: Meteor[] = [];
    const meteorGap = meteors === "often" ? [5000, 11000] : [14000, 30000];
    let nextMeteor = start + (meteors ? meteorGap[0] * 0.4 + Math.random() * meteorGap[0] : Infinity);
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    let lastView = { x: NaN, y: NaN, zoom: NaN };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const count = Math.round(Math.min(360, Math.max(40, ((width * height) / 10000) * 2.2 * density)));
      stars = makeStars(count);
      dirty = true;
    };

    const spawnMeteor = (now: number) => {
      const leftToRight = Math.random() < 0.5;
      const angle = (18 + Math.random() * 22) * (Math.PI / 180);
      const speed = 0.75 + Math.random() * 0.45; // px por ms
      meteorsList.push({
        x: width * (leftToRight ? 0.05 + Math.random() * 0.5 : 0.45 + Math.random() * 0.5),
        y: height * Math.random() * 0.4,
        dx: Math.cos(angle) * speed * (leftToRight ? 1 : -1),
        dy: Math.sin(angle) * speed,
        born: now,
        life: 700 + Math.random() * 500,
        length: 90 + Math.random() * 90,
      });
    };

    const draw = (now: number) => {
      const view = viewportGetter.current?.() ?? { x: 0, y: 0, zoom: 1 };
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      const elapsed = now - start;
      const warping = warp && !reduced && elapsed < WARP_MS;
      const wt = warping ? elapsed / WARP_MS : 1;

      for (const s of stars) {
        const depth = DEPTH[s.layer];
        const zoomSpread = 1 + (view.zoom - 1) * depth * 0.9;
        const baseX = s.x * width + view.x * depth + pointer.x * POINTER_PARALLAX[s.layer];
        const baseY = s.y * height + view.y * depth + pointer.y * POINTER_PARALLAX[s.layer];
        const x = mod(cx + (baseX - cx) * zoomSpread, width);
        const y = mod(cy + (baseY - cy) * zoomSpread, height);
        const twinkle = reduced ? 1 : 0.62 + 0.38 * Math.sin((now / 1000) * s.speed + s.phase);
        const alpha = s.a * twinkle * colors.alpha;
        ctx.fillStyle = colors.tints[s.tint];
        ctx.strokeStyle = colors.tints[s.tint];

        if (warping) {
          // Velocidade da luz: as estrelas disparam do centro, deixando rastro.
          const head = 0.04 + 0.96 * easeOutExpo(wt);
          const tail = 0.04 + 0.96 * easeOutExpo(Math.max(0, wt - 0.14));
          ctx.globalAlpha = alpha * (0.35 + 0.65 * wt);
          ctx.lineWidth = s.r * 1.3;
          ctx.beginPath();
          ctx.moveTo(cx + (x - cx) * tail, cy + (y - cy) * tail);
          ctx.lineTo(cx + (x - cx) * head, cy + (y - cy) * head);
          ctx.stroke();
          continue;
        }
        ctx.globalAlpha = alpha;
        if (s.r < 1) ctx.fillRect(x - s.r, y - s.r, s.r * 2, s.r * 2);
        else {
          ctx.beginPath();
          ctx.arc(x, y, s.r, 0, Math.PI * 2);
          ctx.fill();
          if (s.layer === 2 && s.r > 1.6) {
            // Estrelas mais próximas ganham um halo discreto.
            ctx.globalAlpha = alpha * 0.18;
            ctx.beginPath();
            ctx.arc(x, y, s.r * 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Estrelas cadentes.
      if (!reduced && meteors) {
        if (now >= nextMeteor) {
          spawnMeteor(now);
          nextMeteor = now + meteorGap[0] + Math.random() * (meteorGap[1] - meteorGap[0]);
        }
        for (let i = meteorsList.length - 1; i >= 0; i--) {
          const m = meteorsList[i];
          const age = now - m.born;
          if (age > m.life) {
            meteorsList.splice(i, 1);
            continue;
          }
          const life = age / m.life;
          const hx = m.x + m.dx * age;
          const hy = m.y + m.dy * age;
          const len = m.length * Math.min(1, life * 3);
          const norm = Math.hypot(m.dx, m.dy);
          const tx = hx - (m.dx / norm) * len;
          const ty = hy - (m.dy / norm) * len;
          const fade = life < 0.75 ? 1 : 1 - (life - 0.75) / 0.25;
          const gradient = ctx.createLinearGradient(hx, hy, tx, ty);
          gradient.addColorStop(0, colors.tints[0]);
          gradient.addColorStop(1, "transparent");
          ctx.globalAlpha = 0.9 * fade * colors.alpha;
          ctx.strokeStyle = gradient;
          ctx.lineWidth = 1.6;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.fillStyle = colors.tints[0];
          ctx.beginPath();
          ctx.arc(hx, hy, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      lastView = view;
    };

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (!visible || document.hidden) return;
      if (reduced) {
        // Céu parado: só redesenha quando algo muda (tamanho, tema, pan/zoom do mapa).
        const view = viewportGetter.current?.() ?? { x: 0, y: 0, zoom: 1 };
        if (!dirty && view.x === lastView.x && view.y === lastView.y && view.zoom === lastView.zoom) return;
        dirty = false;
        draw(now);
        return;
      }
      if (now - lastDraw < 1000 / 50) return; // ~50 fps bastam para um céu
      lastDraw = now;
      draw(now);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    resize();

    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    intersection.observe(canvas);

    const themeObserver = new MutationObserver(() => {
      colors = readColors();
      dirty = true;
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      pointer.tx = Math.max(-1, Math.min(1, e.gamma / 25));
      pointer.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 25));
    };
    if (interactive && !reduced) {
      window.addEventListener("pointermove", onPointer, { passive: true });
      window.addEventListener("deviceorientation", onTilt, { passive: true });
    }

    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      themeObserver.disconnect();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("deviceorientation", onTilt);
    };
  }, [meteors, warp, interactive, density]);

  return <canvas ref={canvasRef} aria-hidden className={className ?? "absolute inset-0 size-full pointer-events-none"} />;
}
