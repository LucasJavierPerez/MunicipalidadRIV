/**
 * Small deterministic force-directed layout (spring + repulsion + gravity + collision)
 * integrated with a damped velocity-Verlet scheme and d3-style "alpha" cooling.
 *
 * The graph has ~100 nodes, so direct O(n²) pairwise repulsion is cheaper and simpler than a
 * Barnes-Hut tree (a tree only pays off past several thousand nodes). No Math.random: the seeded
 * initial placement makes every load produce the exact same, already-untangled picture.
 */

export interface SimNode {
  id: string;
  index: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  degree: number;
  /** Pinned position while the user drags a node. */
  fx: number | null;
  fy: number | null;
}

export interface SimLink {
  source: SimNode;
  target: SimNode;
  distance: number;
  strength: number;
  /** Fraction of the correction applied to the target (rest goes to the source). */
  bias: number;
}

export interface ForceOptions {
  charge: number;
  linkScale: number;
  gravity: number;
  velocityDecay: number;
  alphaMin: number;
  alphaDecay: number;
}

const DEFAULTS: ForceOptions = {
  charge: -250,
  linkScale: 1.2,
  gravity: 0.09,
  velocityDecay: 0.62,
  alphaMin: 0.004,
  alphaDecay: 1 - Math.pow(0.02, 1 / 180), // reaches alpha ≈ 0.02 after ~180 ticks
};

/** Seeded PRNG (mulberry32) so the layout is reproducible. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_SPEED = 28;
function clampSpeed(v: number): number {
  return v > MAX_SPEED ? MAX_SPEED : v < -MAX_SPEED ? -MAX_SPEED : v;
}

export function nodeRadius(degree: number): number {
  return Math.min(16, 3 + Math.sqrt(Math.max(0, degree)) * 1.3);
}

export class ForceSim {
  readonly nodes: SimNode[];
  readonly links: SimLink[];
  alpha = 1;
  alphaTarget = 0;
  private opts: ForceOptions;

  constructor(
    items: { id: string; degree: number; groupIndex: number }[],
    edges: [number, number][],
    opts: Partial<ForceOptions> = {},
  ) {
    this.opts = { ...DEFAULTS, ...opts };
    const rand = mulberry32(20260);
    const groupCount = Math.max(1, ...items.map((i) => i.groupIndex + 1));
    this.nodes = items.map((it, index) => {
      // Each group starts in its own angular sector; hubs closer to the center.
      const sector = (it.groupIndex / groupCount) * Math.PI * 2;
      const angle = sector + (rand() - 0.5) * (Math.PI * 2 * 0.8) / groupCount;
      const radius = 90 + rand() * 260 - Math.min(80, it.degree * 1.6);
      return {
        id: it.id,
        index,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
        r: nodeRadius(it.degree),
        degree: it.degree,
        fx: null,
        fy: null,
      };
    });
    this.links = edges.map(([s, t]) => {
      const source = this.nodes[s];
      const target = this.nodes[t];
      const ds = Math.max(1, source.degree);
      const dt = Math.max(1, target.degree);
      return {
        source,
        target,
        distance: (46 + Math.min(70, (source.r + target.r) * 1.4)) * this.opts.linkScale,
        strength: 1 / Math.min(ds, dt),
        bias: ds / (ds + dt),
      };
    });
  }

  /** Runs `iterations` ticks synchronously with the normal cooling schedule. */
  warm(iterations = 180): void {
    this.alpha = 1;
    for (let i = 0; i < iterations; i++) this.tick();
    for (const n of this.nodes) {
      n.vx = 0;
      n.vy = 0;
    }
    this.recenter();
    this.alpha = 0; // fully settled: the live loop stays idle until the user interacts
  }

  get active(): boolean {
    return this.alpha > this.opts.alphaMin || this.alphaTarget > 0;
  }

  /** Heats the simulation up so dragged nodes pull their neighbors along. */
  reheat(target = 0.22): void {
    this.alphaTarget = target;
    if (this.alpha < target) this.alpha = target;
  }

  cool(): void {
    this.alphaTarget = 0;
  }

  recenter(): void {
    let cx = 0;
    let cy = 0;
    for (const n of this.nodes) {
      cx += n.x;
      cy += n.y;
    }
    cx /= this.nodes.length || 1;
    cy /= this.nodes.length || 1;
    for (const n of this.nodes) {
      n.x -= cx;
      n.y -= cy;
      if (n.fx != null) n.fx -= cx;
      if (n.fy != null) n.fy -= cy;
    }
  }

  tick(): void {
    const { charge, gravity, velocityDecay, alphaDecay } = this.opts;
    this.alpha += (this.alphaTarget - this.alpha) * alphaDecay;
    const alpha = this.alpha;
    const nodes = this.nodes;
    const n = nodes.length;

    // Springs.
    for (const l of this.links) {
      const s = l.source;
      const t = l.target;
      let dx = t.x + t.vx - s.x - s.vx;
      let dy = t.y + t.vy - s.y - s.vy;
      let d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      const k = ((d - l.distance) / d) * alpha * l.strength;
      dx *= k;
      dy *= k;
      t.vx -= dx * l.bias;
      t.vy -= dy * l.bias;
      s.vx += dx * (1 - l.bias);
      s.vy += dy * (1 - l.bias);
    }

    // Pairwise repulsion (1/d falloff) + soft collision.
    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < n; j++) {
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1e-6) {
          // Deterministic nudge for coincident nodes.
          dx = (i - j) * 0.01;
          dy = (j - i) * 0.013;
          d2 = dx * dx + dy * dy;
        }
        if (d2 > 640000) continue; // ignore beyond 800 units
        const d = Math.sqrt(d2);
        const wa = 1 + a.r * 0.06;
        const wb = 1 + b.r * 0.06;
        const f = (charge * alpha) / (d2 + 900); // softened so near-coincident nodes don't explode
        // dx points a → b and charge < 0, so `f` is negative: a is pushed away from b.
        a.vx += dx * f * wb;
        a.vy += dy * f * wb;
        b.vx -= dx * f * wa;
        b.vy -= dy * f * wa;

        const minD = a.r + b.r + 5;
        if (d < minD) {
          const push = ((minD - d) / d) * 0.5;
          const ox = dx * push;
          const oy = dy * push;
          a.vx -= ox;
          a.vy -= oy;
          b.vx += ox;
          b.vy += oy;
        }
      }
    }

    // Gravity towards the origin keeps disconnected pieces in view.
    for (const nd of nodes) {
      nd.vx -= nd.x * gravity * alpha;
      nd.vy -= nd.y * gravity * alpha;
    }

    // Integrate.
    for (const nd of nodes) {
      if (nd.fx != null) {
        nd.x = nd.fx;
        nd.vx = 0;
      } else {
        nd.vx = clampSpeed(nd.vx * velocityDecay);
        nd.x += nd.vx;
      }
      if (nd.fy != null) {
        nd.y = nd.fy;
        nd.vy = 0;
      } else {
        nd.vy = clampSpeed(nd.vy * velocityDecay);
        nd.y += nd.vy;
      }
    }
  }
}
