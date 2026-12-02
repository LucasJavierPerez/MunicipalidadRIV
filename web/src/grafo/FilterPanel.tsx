import { Search, X } from 'lucide-react';
import type { SearchHit } from './graphUtils';
import { GROUP_META, GROUP_ORDER, type GrafoNode, type GroupKey } from './types';

interface Props {
  query: string;
  onQuery: (q: string) => void;
  hits: SearchHit[];
  /** Shown when there is no query (most connected notes). */
  suggestedNotes: GrafoNode[];
  totalNotes: number;
  groupCounts: Record<GroupKey, number>;
  activeGroups: Set<GroupKey>;
  onToggleGroup: (g: GroupKey) => void;
  onShowAllGroups: () => void;
  quickStarts: { label: string; id: string }[];
  selectedId: string | null;
  onPick: (id: string) => void;
}

const MAX_RESULTS = 80;

export default function FilterPanel(props: Props) {
  const {
    query,
    onQuery,
    hits,
    suggestedNotes,
    totalNotes,
    groupCounts,
    activeGroups,
    onToggleGroup,
    onShowAllGroups,
    quickStarts,
    selectedId,
    onPick,
  } = props;
  const searching = query.trim().length > 0;
  const allActive = activeGroups.size === GROUP_ORDER.length;
  const visibleHits = hits.filter((h) => activeGroups.has(h.node.group));
  const list: { node: GrafoNode; snippet: string | null }[] = searching
    ? visibleHits.slice(0, MAX_RESULTS).map((h) => ({ node: h.node, snippet: h.snippet }))
    : suggestedNotes.map((node) => ({ node, snippet: null }));

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-4 border-b border-slate-700/80 space-y-3">
        <label className="relative block">
          <span className="sr-only">Buscar en las {totalNotes} notas</span>
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={`Buscar en las ${totalNotes} notas…`}
            className="w-full h-10 rounded-lg bg-[#0b0f14] border border-slate-700/80 focus:border-sky-500/70 outline-none pl-9 pr-9 text-[15px] text-slate-100 placeholder:text-slate-400"
          />
          {searching && (
            <button
              type="button"
              onClick={() => onQuery('')}
              aria-label="Borrar búsqueda"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </label>

        <div>
          <div className="text-xs uppercase tracking-wide text-slate-400 mb-1.5">Para empezar</div>
          <div className="flex flex-wrap gap-1.5">
            {quickStarts.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => onPick(q.id)}
                className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700/80 hover:border-sky-500/60 hover:text-white text-[13px] text-slate-200 transition-colors"
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-4 border-b border-slate-700/80">
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs uppercase tracking-wide text-slate-400">Categorías</div>
          {!allActive && (
            <button
              type="button"
              onClick={onShowAllGroups}
              className="text-[13px] text-sky-300 hover:text-sky-200"
            >
              Mostrar todas
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {GROUP_ORDER.map((g) => {
            const on = activeGroups.has(g);
            const meta = GROUP_META[g];
            return (
              <button
                key={g}
                type="button"
                aria-pressed={on}
                onClick={() => onToggleGroup(g)}
                className={`inline-flex items-center gap-1.5 pl-2 pr-2.5 py-1 rounded-full border text-[13px] transition-colors ${
                  on
                    ? 'bg-slate-800 border-slate-600 text-slate-100'
                    : 'bg-transparent border-slate-700/80 text-slate-400 line-through decoration-slate-500'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: meta.color, opacity: on ? 1 : 0.35 }}
                />
                {meta.label}
                <span className="font-mono-num text-slate-300 no-underline">{groupCounts[g]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="px-4 pt-3 pb-1.5 text-xs uppercase tracking-wide text-slate-400 sticky top-0 bg-[#0e141e] z-10">
          {searching ? (
            <>
              <span className="font-mono-num text-slate-200">{visibleHits.length}</span>{' '}
              {visibleHits.length === 1 ? 'coincidencia' : 'coincidencias'}
              {visibleHits.length > MAX_RESULTS && ` · mostrando ${MAX_RESULTS}`}
            </>
          ) : (
            'Notas más conectadas'
          )}
        </div>

        {searching && list.length === 0 && (
          <p className="px-4 py-6 text-[14px] text-slate-300">
            No hay notas que contengan «{query.trim()}». Probá con otra palabra o revisá las categorías activas.
          </p>
        )}

        <ul className="px-2 pb-4">
          {list.map(({ node, snippet }) => {
            const meta = GROUP_META[node.group];
            const active = node.id === selectedId;
            return (
              <li key={node.id}>
                <button
                  type="button"
                  onClick={() => onPick(node.id)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors ${
                    active
                      ? 'bg-slate-800 border-slate-600'
                      : 'border-transparent hover:bg-slate-800/70'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full mt-[5px] shrink-0"
                      style={{ background: meta.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] leading-snug text-slate-100 break-words">
                        {node.fullTitle}
                      </div>
                      {snippet && (
                        <div className="text-[12px] leading-snug text-slate-300 mt-0.5 line-clamp-2">
                          {snippet}
                        </div>
                      )}
                      <div className="flex items-center gap-2 mt-1">
                        <span
                          className="text-[12px] px-1.5 rounded border"
                          style={{ color: meta.color, borderColor: `${meta.color}55` }}
                        >
                          {meta.short}
                        </span>
                        <span className="text-[12px] text-slate-300 font-mono-num">
                          {node.degree} {node.degree === 1 ? 'conexión' : 'conexiones'}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
