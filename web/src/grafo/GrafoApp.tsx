import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Focus,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Tag,
  BookOpen,
} from 'lucide-react';
import FilterPanel from './FilterPanel';
import GraphCanvas, { type GraphCanvasHandle } from './GraphCanvas';
import MarkdownNote from './MarkdownNote';
import { ForceSim } from './forceLayout';
import {
  buildIndex,
  buildNoteHash,
  normalize,
  readNotaFromHash,
  searchNodes,
  type GraphIndex,
} from './graphUtils';
import {
  DEFAULT_NOTE_ID,
  GROUP_ORDER,
  type GrafoData,
  type GroupKey,
} from './types';

const QUICK_STARTS = [
  { label: '00_Inicio', term: '00_Inicio' },
  { label: 'Eje 01', term: 'Eje 01' },
  { label: 'Barrio Casanovas', term: 'Barrio · Barrio Casanovas' },
  { label: 'Fondo de Obras Públicas', term: 'Fondo de Obras Públicas' },
  { label: 'Desvío del F.O.P.', term: 'Hallazgo · Desvío del F.O.P.' },
];

const SURFACE = 'bg-[#0e141e] [transform:translateZ(0)] [backface-visibility:hidden]';

function isDesktop() {
  return typeof window !== 'undefined' && window.innerWidth >= 1024;
}

export default function GrafoApp() {
  const [data, setData] = useState<GrafoData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('./data/grafo_conocimiento.json')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<GrafoData>;
      })
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <div className="h-[calc(100dvh-3.25rem)] flex items-center justify-center px-6 text-center text-[15px] text-slate-300">
        No se pudo cargar el grafo de conocimiento ({error}). Recargá la página para reintentar.
      </div>
    );
  }
  if (!data) {
    return (
      <div className="h-[calc(100dvh-3.25rem)] flex items-center justify-center text-[15px] text-slate-300 font-mono-num">
        Cargando grafo de conocimiento…
      </div>
    );
  }
  return <GrafoView data={data} />;
}

function GrafoView({ data }: { data: GrafoData }) {
  const index: GraphIndex = useMemo(() => buildIndex(data), [data]);

  // Deterministic layout, pre-warmed synchronously so the first paint is already untangled.
  const sim = useMemo(() => {
    const pos = new Map(index.nodes.map((n, i) => [n.id, i]));
    const items = index.nodes.map((n) => ({
      id: n.id,
      degree: n.degree ?? index.neighbors.get(n.id)?.size ?? 0,
      groupIndex: Math.max(0, GROUP_ORDER.indexOf(n.group)),
    }));
    const edges = index.pairs.map(([a, b]) => [pos.get(a)!, pos.get(b)!] as [number, number]);
    const s = new ForceSim(items, edges);
    s.warm(180);
    return s;
  }, [index]);

  const canvasRef = useRef<GraphCanvasHandle>(null);
  const initialNota = useMemo(() => {
    const raw = readNotaFromHash();
    return raw ? (index.resolve(raw)?.id ?? null) : null;
  }, [index]);

  const [selectedId, setSelectedId] = useState<string | null>(
    () => initialNota ?? (index.byId.has(DEFAULT_NOTE_ID) ? DEFAULT_NOTE_ID : null),
  );
  const [readerOpen, setReaderOpen] = useState<boolean>(() => isDesktop() || initialNota !== null);
  const [leftOpen, setLeftOpen] = useState<boolean>(() => isDesktop());
  const [query, setQuery] = useState('');
  const [activeGroups, setActiveGroups] = useState<Set<GroupKey>>(() => new Set(GROUP_ORDER));
  const [showAllLabels, setShowAllLabels] = useState(false);
  const [egoOnly, setEgoOnly] = useState(false);

  const selectNote = useCallback(
    (id: string, opts: { center?: boolean; writeHash?: boolean } = {}) => {
      const { center = true, writeHash = true } = opts;
      setSelectedId(id);
      setReaderOpen(true);
      if (!isDesktop()) setLeftOpen(false);
      if (writeHash) {
        try {
          window.history.replaceState(null, '', buildNoteHash(id));
        } catch {
          /* hash updates are best-effort */
        }
      }
      if (center) canvasRef.current?.centerOn(id);
    },
    [],
  );

  // Deep links: react to manual hash edits / back-forward within #/grafo.
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  useEffect(() => {
    const onHash = () => {
      const raw = readNotaFromHash();
      const id = raw ? index.resolve(raw)?.id : undefined;
      if (id && id !== selectedRef.current) selectNote(id, { writeHash: false });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [index, selectNote]);

  // Center on a deep-linked note once the canvas has its size.
  useEffect(() => {
    if (initialNota && initialNota !== DEFAULT_NOTE_ID) {
      const raf = requestAnimationFrame(() => canvasRef.current?.centerOn(initialNota, 1.25));
      return () => cancelAnimationFrame(raf);
    }
  }, [initialNota]);

  const neighborsOfSelected = selectedId ? index.neighbors.get(selectedId) : undefined;

  const visibleIds = useMemo(() => {
    const ids = new Set<string>();
    for (const n of index.nodes) {
      if (!activeGroups.has(n.group)) continue;
      if (egoOnly && selectedId && n.id !== selectedId && !neighborsOfSelected?.has(n.id)) continue;
      ids.add(n.id);
    }
    if (egoOnly && selectedId) ids.add(selectedId);
    return ids;
  }, [index, activeGroups, egoOnly, selectedId, neighborsOfSelected]);

  const hits = useMemo(() => searchNodes(index, query), [index, query]);
  const searching = query.trim().length > 0;
  const matchIds = useMemo(
    () => (searching ? new Set(hits.map((h) => h.node.id)) : null),
    [searching, hits],
  );

  const groupCounts = useMemo(() => {
    const c = Object.fromEntries(GROUP_ORDER.map((g) => [g, 0])) as Record<GroupKey, number>;
    for (const n of index.nodes) c[n.group] = (c[n.group] ?? 0) + 1;
    return c;
  }, [index]);

  const suggestedNotes = useMemo(
    () =>
      index.nodes
        .filter((n) => activeGroups.has(n.group))
        .sort((a, b) => b.degree - a.degree)
        .slice(0, 14),
    [index, activeGroups],
  );

  const quickStarts = useMemo(
    () =>
      QUICK_STARTS.map((q) => {
        const t = normalize(q.term);
        const node = index.nodes.find((n) => normalize(n.fullTitle).includes(t));
        return node ? { label: q.label, id: node.id } : null;
      }).filter((q): q is { label: string; id: string } => q !== null),
    [index],
  );

  // Re-frame the camera when the ego-graph toggle (or its subject) changes.
  const firstFit = useRef(true);
  useEffect(() => {
    if (firstFit.current) {
      firstFit.current = false;
      return;
    }
    canvasRef.current?.fit();
  }, [egoOnly, egoOnly ? selectedId : null]);

  const toggleGroup = (g: GroupKey) =>
    setActiveGroups((cur) => {
      const next = new Set(cur);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });

  const note = selectedId ? index.byId.get(selectedId) : undefined;
  const egoCount = egoOnly && selectedId ? visibleIds.size : 0;

  const pillBase =
    'pointer-events-auto inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-[13px] font-medium transition-colors';
  const pillIdle = 'bg-[#0e141e] border-slate-700/80 text-slate-200 hover:text-white hover:border-slate-500';
  const pillOn = 'bg-sky-500/20 border-sky-500/50 text-sky-200';

  return (
    <div className="relative flex h-[calc(100dvh-3.25rem)] overflow-hidden bg-[#0b0f14]">
      {/* Left: search + filters */}
      <aside
        className={`${leftOpen ? 'flex' : 'hidden'} flex-col shrink-0 w-[330px] ${SURFACE} border-r border-slate-700/80 max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-30 max-lg:w-[88%] max-lg:max-w-[370px] max-lg:shadow-2xl max-lg:shadow-black/60`}
        aria-label="Buscar y filtrar notas"
      >
        <div className="flex items-center justify-between px-4 h-12 border-b border-slate-700/80 shrink-0">
          <h2 className="text-[15px] font-semibold text-slate-100">Buscar y filtrar</h2>
          <button
            type="button"
            onClick={() => setLeftOpen(false)}
            aria-label="Ocultar panel de búsqueda"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <FilterPanel
            query={query}
            onQuery={setQuery}
            hits={hits}
            suggestedNotes={suggestedNotes}
            totalNotes={index.nodes.length}
            groupCounts={groupCounts}
            activeGroups={activeGroups}
            onToggleGroup={toggleGroup}
            onShowAllGroups={() => setActiveGroups(new Set(GROUP_ORDER))}
            quickStarts={quickStarts}
            selectedId={selectedId}
            onPick={(id) => selectNote(id)}
          />
        </div>
      </aside>

      {/* Center: canvas */}
      <div className="relative flex-1 min-w-0">
        <GraphCanvas
          ref={canvasRef}
          sim={sim}
          nodesById={index.byId}
          pairs={index.pairs}
          neighbors={index.neighbors}
          selectedId={selectedId}
          visibleIds={visibleIds}
          matchIds={matchIds}
          showAllLabels={showAllLabels}
          onSelect={(id) => selectNote(id, { center: false })}
        />

        <div className="absolute top-3 left-3 right-3 flex flex-wrap items-start gap-2 pointer-events-none">
          {!leftOpen && (
            <button type="button" onClick={() => setLeftOpen(true)} className={`${pillBase} ${pillIdle}`}>
              {searching ? <Search className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
              Buscar y filtrar
            </button>
          )}
          <button
            type="button"
            aria-pressed={showAllLabels}
            onClick={() => setShowAllLabels((v) => !v)}
            className={`${pillBase} ${showAllLabels ? pillOn : pillIdle}`}
          >
            <Tag className="w-4 h-4" />
            {showAllLabels ? 'Todas las etiquetas' : 'Etiquetas principales'}
          </button>
          <button
            type="button"
            aria-pressed={egoOnly}
            disabled={!selectedId}
            onClick={() => setEgoOnly((v) => !v)}
            className={`${pillBase} ${egoOnly ? pillOn : pillIdle} disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Focus className="w-4 h-4" />
            Solo conexiones directas (1 salto)
            {egoOnly && egoCount > 0 && <span className="font-mono-num">· {egoCount}</span>}
          </button>
          {!readerOpen && note && (
            <button
              type="button"
              onClick={() => setReaderOpen(true)}
              className={`${pillBase} ${pillIdle} ml-auto`}
            >
              <BookOpen className="w-4 h-4" />
              Abrir nota
            </button>
          )}
        </div>

        <div className="absolute bottom-3 right-3 flex flex-col gap-1.5">
          {[
            { label: 'Acercar', icon: <Plus className="w-4 h-4" />, run: () => canvasRef.current?.zoomBy(1.4) },
            { label: 'Alejar', icon: <Minus className="w-4 h-4" />, run: () => canvasRef.current?.zoomBy(1 / 1.4) },
            { label: 'Restablecer vista', icon: <Crosshair className="w-4 h-4" />, run: () => canvasRef.current?.fit() },
          ].map((b) => (
            <button
              key={b.label}
              type="button"
              title={b.label}
              aria-label={b.label}
              onClick={b.run}
              className={`w-10 h-10 rounded-lg border flex items-center justify-center ${SURFACE} border-slate-700/80 text-slate-200 hover:text-white hover:border-slate-500 transition-colors`}
            >
              {b.icon}
            </button>
          ))}
        </div>

        <div className="absolute bottom-3 left-3 hidden sm:block max-w-[60%] px-3 py-1.5 rounded-lg bg-[#0e141e] border border-slate-700/80 text-[12px] text-slate-300 pointer-events-none">
          <span className="font-mono-num text-slate-100">{data.metadata.total_notas}</span> notas ·{' '}
          <span className="font-mono-num text-slate-100">{data.metadata.total_enlaces}</span> enlaces · rueda para
          zoom, arrastrá para mover, clic para leer
        </div>
      </div>

      {/* Right: note reader */}
      {note && (
        <aside
          className={`${readerOpen ? 'flex' : 'hidden'} flex-col shrink-0 lg:w-[440px] xl:w-[490px] ${SURFACE} border-l border-slate-700/80 max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:h-[70%] max-lg:z-30 max-lg:rounded-t-2xl max-lg:border-t max-lg:border-l-0 max-lg:shadow-2xl max-lg:shadow-black/60`}
          aria-label={`Nota: ${note.fullTitle}`}
        >
          <MarkdownNote
            node={note}
            backlinks={index.backlinks.get(note.id) ?? []}
            resolve={index.resolve}
            onNavigate={(id) => selectNote(id)}
            onClose={() => setReaderOpen(false)}
          />
        </aside>
      )}
    </div>
  );
}
