import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { ForceSim, type SimNode } from './forceLayout';
import { groupColor, type GrafoNode } from './types';

export interface GraphCanvasHandle {
  zoomBy: (factor: number) => void;
  fit: () => void;
  centerOn: (id: string, zoom?: number) => void;
}

interface Props {
  sim: ForceSim;
  nodesById: Map<string, GrafoNode>;
  pairs: [string, string][];
  neighbors: Map<string, Set<string>>;
  selectedId: string | null;
  /** Ids drawn at all (category filter + ego graph). */
  visibleIds: Set<string>;
  /** Non-null while a text search is active. */
  matchIds: Set<string> | null;
  showAllLabels: boolean;
  onSelect: (id: string) => void;
}

interface View {
  x: number;
  y: number;
  k: number;
}

const MIN_K = 0.15;
const MAX_K = 5;
const BG = '#0b0f14';

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

const GraphCanvas = forwardRef<GraphCanvasHandle, Props>(function GraphCanvas(props, ref) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const viewRef = useRef<View>({ x: 0, y: 0, k: 1 });
  const hoverRef = useRef<string | null>(null);
  const rafRef = useRef(0);
  const animRef = useRef<{ from: View; to: View; t0: number; dur: number } | null>(null);
  const dragRef = useRef<{ node: SimNode } | null>(null);
  const hasFitRef = useRef(false);

  const simNodeById = useRef(new Map<string, SimNode>());
  useEffect(() => {
    simNodeById.current = new Map(props.sim.nodes.map((n) => [n.id, n]));
  }, [props.sim]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { sim, nodesById, pairs, neighbors, selectedId, visibleIds, matchIds, showAllLabels } =
      propsRef.current;
    const { w, h, dpr } = sizeRef.current;
    const { x: vx, y: vy, k } = viewRef.current;
    const simNodes = simNodeById.current;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(vx, vy);
    ctx.scale(k, k);

    const focusId = hoverRef.current ?? selectedId;
    const focusNeighbors = focusId ? neighbors.get(focusId) : undefined;
    const searching = matchIds !== null;

    const nodeAlpha = (id: string): number => {
      let a = 1;
      if (focusId && id !== focusId && !focusNeighbors?.has(id)) a = 0.13;
      if (searching && !matchIds!.has(id)) a = Math.min(a, 0.14);
      return a;
    };

    // Edges: background batch first, highlighted batch on top.
    ctx.lineCap = 'round';
    const dimPath = new Path2D();
    const midPath = new Path2D();
    const hotPath = new Path2D();
    for (const [a, b] of pairs) {
      if (!visibleIds.has(a) || !visibleIds.has(b)) continue;
      const sa = simNodes.get(a);
      const sb = simNodes.get(b);
      if (!sa || !sb) continue;
      let target = dimPath;
      if (focusId) {
        target = a === focusId || b === focusId ? hotPath : dimPath;
      } else if (searching) {
        target = matchIds!.has(a) && matchIds!.has(b) ? midPath : dimPath;
      } else {
        target = midPath;
      }
      target.moveTo(sa.x, sa.y);
      target.lineTo(sb.x, sb.y);
    }
    ctx.lineWidth = 1 / k;
    ctx.strokeStyle = focusId || searching ? 'rgba(148,163,184,0.06)' : 'rgba(148,163,184,0.2)';
    ctx.stroke(dimPath);
    ctx.strokeStyle = 'rgba(148,163,184,0.3)';
    ctx.stroke(midPath);
    if (focusId) {
      ctx.lineWidth = 1.7 / k;
      ctx.strokeStyle = withHex(groupColor(nodesById.get(focusId)!.group), 0.9);
      ctx.stroke(hotPath);
    }

    // Nodes (dimmed first so highlighted nodes paint over them).
    const order = sim.nodes
      .filter((n) => visibleIds.has(n.id))
      .map((n) => ({ n, a: nodeAlpha(n.id) }))
      .sort((p, q) => p.a - q.a);
    for (const { n, a } of order) {
      const node = nodesById.get(n.id)!;
      const color = groupColor(node.group);
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.5 / k;
      ctx.strokeStyle = BG;
      ctx.stroke();
      if (n.id === selectedId || n.id === hoverRef.current) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + 3.5 / k, 0, Math.PI * 2);
        ctx.lineWidth = 2 / k;
        ctx.strokeStyle = n.id === selectedId ? '#ffffff' : 'rgba(255,255,255,0.65)';
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Labels: constant 12px on screen.
    const fontPx = 12 / k;
    ctx.font = `500 ${fontPx}px Inter, -apple-system, 'Segoe UI', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    const hubThreshold = 28;
    for (const { n, a } of order) {
      const isFocusSet = focusId ? n.id === focusId || !!focusNeighbors?.has(n.id) : false;
      const isMatch = searching && matchIds!.has(n.id) && matchIds!.size <= 30;
      const show =
        showAllLabels ||
        n.id === selectedId ||
        n.id === hoverRef.current ||
        isFocusSet ||
        isMatch ||
        n.degree >= hubThreshold ||
        k > 1.9;
      if (!show) continue;
      if (a < 0.2 && !showAllLabels) continue;
      const node = nodesById.get(n.id)!;
      const text = truncate(node.label, n.id === focusId ? 60 : 34);
      const ty = n.y + n.r + 3 / k;
      ctx.globalAlpha = Math.max(a, showAllLabels ? 0.25 : a);
      ctx.lineWidth = 3.2 / k;
      ctx.strokeStyle = BG;
      ctx.strokeText(text, n.x, ty);
      ctx.fillStyle = n.id === focusId || n.id === selectedId ? '#ffffff' : '#e2e8f0';
      ctx.fillText(text, n.x, ty);
    }
    ctx.globalAlpha = 1;
  }, []);

  const frame = useCallback(() => {
    rafRef.current = 0;
    const { sim } = propsRef.current;
    let keep = false;

    if (sim.active) {
      sim.tick();
      if (sim.alphaTarget > 0) sim.tick();
      keep = true;
    }

    const anim = animRef.current;
    if (anim) {
      const t = clamp((performance.now() - anim.t0) / anim.dur, 0, 1);
      const e = 1 - Math.pow(1 - t, 3);
      viewRef.current = {
        x: anim.from.x + (anim.to.x - anim.from.x) * e,
        y: anim.from.y + (anim.to.y - anim.from.y) * e,
        k: anim.from.k + (anim.to.k - anim.from.k) * e,
      };
      if (t >= 1) animRef.current = null;
      else keep = true;
    }

    draw();
    if (keep) rafRef.current = requestAnimationFrame(frame);
  }, [draw]);

  const requestRender = useCallback(() => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(frame);
  }, [frame]);

  const animateTo = useCallback(
    (to: View, dur = 480) => {
      animRef.current = { from: { ...viewRef.current }, to, t0: performance.now(), dur };
      requestRender();
    },
    [requestRender],
  );

  const fitTarget = useCallback((): View | null => {
    const { sim, visibleIds } = propsRef.current;
    const { w, h } = sizeRef.current;
    if (!w || !h) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of sim.nodes) {
      if (!visibleIds.has(n.id)) continue;
      minX = Math.min(minX, n.x - n.r);
      maxX = Math.max(maxX, n.x + n.r);
      minY = Math.min(minY, n.y - n.r - 16);
      maxY = Math.max(maxY, n.y + n.r + 22);
    }
    if (!isFinite(minX)) return { x: w / 2, y: h / 2, k: 1 };
    const bw = Math.max(80, maxX - minX);
    const bh = Math.max(80, maxY - minY);
    const k = clamp(Math.min(w / bw, h / bh) * 0.84, MIN_K, 2.4);
    return { k, x: w / 2 - ((minX + maxX) / 2) * k, y: h / 2 - ((minY + maxY) / 2) * k };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      zoomBy: (factor: number) => {
        const { w, h } = sizeRef.current;
        const cur = animRef.current?.to ?? viewRef.current;
        const k = clamp(cur.k * factor, MIN_K, MAX_K);
        const f = k / cur.k;
        animateTo({ k, x: w / 2 - (w / 2 - cur.x) * f, y: h / 2 - (h / 2 - cur.y) * f }, 220);
      },
      fit: () => {
        const t = fitTarget();
        if (t) animateTo(t, 520);
      },
      centerOn: (id: string, zoom?: number) => {
        const n = simNodeById.current.get(id);
        const { w, h } = sizeRef.current;
        if (!n || !w) return;
        const k = zoom ?? clamp(Math.max(viewRef.current.k, 1.05), MIN_K, MAX_K);
        animateTo({ k, x: w / 2 - n.x * k, y: h / 2 - n.y * k }, 520);
      },
    }),
    [animateTo, fitTarget],
  );

  // Resize handling (Retina DPI aware) + initial fit.
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const apply = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const prev = sizeRef.current;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      sizeRef.current = { w, h, dpr };
      if (!hasFitRef.current) {
        const t = fitTarget();
        if (t) {
          viewRef.current = t;
          hasFitRef.current = true;
        }
      } else if (prev.w && prev.h) {
        // Keep the world point at the center of the viewport stable.
        viewRef.current = {
          ...viewRef.current,
          x: viewRef.current.x + (w - prev.w) / 2,
          y: viewRef.current.y + (h - prev.h) / 2,
        };
        // Keep any running pan/zoom animation aimed at the same world point.
        const a = animRef.current;
        if (a) {
          const dx = (w - prev.w) / 2;
          const dy = (h - prev.h) / 2;
          a.from = { ...a.from, x: a.from.x + dx, y: a.from.y + dy };
          a.to = { ...a.to, x: a.to.x + dx, y: a.to.y + dy };
        }
      }
      requestRender();
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(wrap);
    return () => {
      ro.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, [fitTarget, requestRender]);

  // Repaint whenever the visual inputs change.
  useEffect(() => {
    requestRender();
  }, [
    props.selectedId,
    props.visibleIds,
    props.matchIds,
    props.showAllLabels,
    props.sim,
    requestRender,
  ]);

  // Pointer interaction: pan, node drag, pinch, click, wheel zoom.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pointers = new Map<number, { x: number; y: number }>();
    let panStart: { x: number; y: number; vx: number; vy: number } | null = null;
    let moved = 0;
    let downNodeId: string | null = null;
    let pinch: { dist: number; k: number; mx: number; my: number; vx: number; vy: number } | null =
      null;

    const local = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const toWorld = (sx: number, sy: number) => {
      const v = viewRef.current;
      return { x: (sx - v.x) / v.k, y: (sy - v.y) / v.k };
    };
    const hit = (sx: number, sy: number): SimNode | null => {
      const { sim, visibleIds } = propsRef.current;
      const p = toWorld(sx, sy);
      const k = viewRef.current.k;
      const slop = 5 / k;
      let best: SimNode | null = null;
      let bestD = Infinity;
      for (const n of sim.nodes) {
        if (!visibleIds.has(n.id)) continue;
        const d = Math.hypot(n.x - p.x, n.y - p.y);
        if (d <= n.r + slop && d < bestD) {
          best = n;
          bestD = d;
        }
      }
      return best;
    };

    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      const p = local(e);
      pointers.set(e.pointerId, p);
      animRef.current = null;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = {
          dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          k: viewRef.current.k,
          mx: (a.x + b.x) / 2,
          my: (a.y + b.y) / 2,
          vx: viewRef.current.x,
          vy: viewRef.current.y,
        };
        dragRef.current = null;
        propsRef.current.sim.cool();
        panStart = null;
        return;
      }
      moved = 0;
      const n = hit(p.x, p.y);
      downNodeId = n ? n.id : null;
      if (n) {
        dragRef.current = { node: n };
        const w = toWorld(p.x, p.y);
        n.fx = w.x;
        n.fy = w.y;
      } else {
        panStart = { x: p.x, y: p.y, vx: viewRef.current.x, vy: viewRef.current.y };
      }
    };

    const onMove = (e: PointerEvent) => {
      const p = local(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);

      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const k = clamp(pinch.k * (dist / pinch.dist), MIN_K, MAX_K);
        const f = k / pinch.k;
        viewRef.current = {
          k,
          x: pinch.mx - (pinch.mx - pinch.vx) * f,
          y: pinch.my - (pinch.my - pinch.vy) * f,
        };
        requestRender();
        return;
      }

      const drag = dragRef.current;
      if (drag) {
        const w = toWorld(p.x, p.y);
        const dx = w.x - (drag.node.fx ?? w.x);
        const dy = w.y - (drag.node.fy ?? w.y);
        moved += Math.abs(dx) + Math.abs(dy);
        drag.node.fx = w.x;
        drag.node.fy = w.y;
        if (moved * viewRef.current.k > 4) propsRef.current.sim.reheat();
        requestRender();
        return;
      }
      if (panStart) {
        const dx = p.x - panStart.x;
        const dy = p.y - panStart.y;
        moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
        viewRef.current = { ...viewRef.current, x: panStart.vx + dx, y: panStart.vy + dy };
        requestRender();
        return;
      }
      if (e.pointerType === 'mouse') {
        const n = hit(p.x, p.y);
        const id = n ? n.id : null;
        if (id !== hoverRef.current) {
          hoverRef.current = id;
          canvas.style.cursor = id ? 'pointer' : 'grab';
          requestRender();
        }
      }
    };

    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pinch) {
        if (pointers.size < 2) pinch = null;
        return;
      }
      const drag = dragRef.current;
      if (drag) {
        drag.node.fx = null;
        drag.node.fy = null;
        propsRef.current.sim.cool();
        dragRef.current = null;
        if (moved * viewRef.current.k < 4 && downNodeId) propsRef.current.onSelect(downNodeId);
        requestRender();
      } else if (panStart && moved < 4) {
        // Plain click on empty space: nothing to select (keeps the current note open).
      }
      panStart = null;
      downNodeId = null;
    };

    const onLeave = () => {
      if (hoverRef.current) {
        hoverRef.current = null;
        requestRender();
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      const v = viewRef.current;
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016));
      const k = clamp(v.k * factor, MIN_K, MAX_K);
      const f = k / v.k;
      animRef.current = null;
      viewRef.current = { k, x: p.x - (p.x - v.x) * f, y: p.y - (p.y - v.y) * f };
      requestRender();
    };

    canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [requestRender]);

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden bg-[#0b0f14]">
      <canvas
        ref={canvasRef}
        className="block touch-none select-none"
        role="img"
        aria-label="Grafo interactivo de notas de la base de conocimiento"
      />
    </div>
  );
});

function withHex(hex: string, alpha: number): string {
  const a = Math.round(clamp(alpha, 0, 1) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}

export default GraphCanvas;
