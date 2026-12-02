import type { GrafoData, GrafoNode } from './types';

/** Lowercase + strip accents so "Río" matches "rio". */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** Looser key for wikilink resolution: only letters and digits survive. */
function looseKey(s: string): string {
  return normalize(s).replace(/[^a-z0-9]+/g, '');
}

export interface GraphIndex {
  nodes: GrafoNode[];
  byId: Map<string, GrafoNode>;
  /** Unique undirected pairs of node ids (no self loops). */
  pairs: [string, string][];
  neighbors: Map<string, Set<string>>;
  /** Notes that link TO the key note, most connected first. */
  backlinks: Map<string, GrafoNode[]>;
  /** Normalized haystack per node: title + label + content. */
  haystack: Map<string, { title: string; content: string }>;
  resolve: (target: string) => GrafoNode | undefined;
}

export function buildIndex(data: GrafoData): GraphIndex {
  const nodes = data.nodes;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const loose = new Map<string, GrafoNode>();
  for (const n of nodes) {
    loose.set(looseKey(n.id), n);
  }

  const resolve = (target: string): GrafoNode | undefined => {
    const clean = target.trim();
    return byId.get(clean) ?? loose.get(looseKey(clean));
  };

  const neighbors = new Map<string, Set<string>>(nodes.map((n) => [n.id, new Set<string>()]));
  const seen = new Set<string>();
  const pairs: [string, string][] = [];
  const incoming = new Map<string, Set<string>>(nodes.map((n) => [n.id, new Set<string>()]));

  for (const e of data.edges) {
    if (e.source === e.target) continue;
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    incoming.get(e.target)!.add(e.source);
    const key = e.source < e.target ? `${e.source}\u0000${e.target}` : `${e.target}\u0000${e.source}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push([e.source, e.target]);
    neighbors.get(e.source)!.add(e.target);
    neighbors.get(e.target)!.add(e.source);
  }

  const backlinks = new Map<string, GrafoNode[]>();
  for (const [id, srcs] of incoming) {
    backlinks.set(
      id,
      [...srcs]
        .map((s) => byId.get(s)!)
        .sort((a, b) => b.degree - a.degree || a.fullTitle.localeCompare(b.fullTitle, 'es')),
    );
  }

  const haystack = new Map(
    nodes.map((n) => [
      n.id,
      { title: normalize(`${n.fullTitle} ${n.label}`), content: normalize(n.content) },
    ]),
  );

  return { nodes, byId, pairs, neighbors, backlinks, haystack, resolve };
}

export interface SearchHit {
  node: GrafoNode;
  score: number;
  snippet: string | null;
}

/** AND-search over title, label and full markdown content (accent-insensitive). */
export function searchNodes(index: GraphIndex, query: string): SearchHit[] {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const hits: SearchHit[] = [];
  for (const node of index.nodes) {
    const h = index.haystack.get(node.id)!;
    let score = 0;
    let ok = true;
    for (const t of tokens) {
      const inTitle = h.title.includes(t);
      const inContent = h.content.includes(t);
      if (!inTitle && !inContent) {
        ok = false;
        break;
      }
      score += inTitle ? 10 : 1;
    }
    if (!ok) continue;
    let snippet: string | null = null;
    const titleHasAll = tokens.every((t) => h.title.includes(t));
    if (!titleHasAll && h.content.length === node.content.length) {
      const pos = tokens.map((t) => h.content.indexOf(t)).filter((p) => p >= 0)[0] ?? -1;
      if (pos >= 0) {
        const start = Math.max(0, pos - 40);
        const raw = node.content.slice(start, pos + 90).replace(/\s+/g, ' ').replace(/[#>*`|]/g, '').trim();
        snippet = `${start > 0 ? '…' : ''}${raw}…`;
      }
    }
    hits.push({ node, score: score + Math.min(5, node.degree / 20), snippet });
  }
  hits.sort((a, b) => b.score - a.score || b.node.degree - a.node.degree);
  return hits;
}

export function readNotaFromHash(): string | null {
  const q = window.location.hash.split('?')[1];
  if (!q) return null;
  const v = new URLSearchParams(q).get('nota');
  return v && v.trim() ? v : null;
}

export function buildNoteHash(id: string): string {
  return `#/grafo?nota=${encodeURIComponent(id)}`;
}

export function buildShareUrl(id: string): string {
  const { origin, pathname, search } = window.location;
  return `${origin}${pathname}${search}${buildNoteHash(id)}`;
}
