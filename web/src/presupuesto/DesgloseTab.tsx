import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown, ChevronRight, Info, Search, X } from 'lucide-react';
import type { PresupuestoData } from '../types/presupuesto';
import { fmtM, fmtMSigned, fmtNum, fmtPct, fmtPctSigned, normalizeText, prettyName } from './formatters';
import { Callout, Card, Pill, ProgressBar, type Tone } from './ui';

type Area = PresupuestoData['areas'][number];
type Subarea = Area['subareas'][number];
type Programa = Subarea['programas'][number];

type SortKey = 'modificado' | 'ejecutado' | 'pct' | 'variacion';

const SORT_OPTIONS: Array<{ key: SortKey; label: string }> = [
  { key: 'modificado', label: 'Modificado' },
  { key: 'ejecutado', label: 'Ejecutado 3T' },
  { key: 'pct', label: '% Ejecución' },
  { key: 'variacion', label: 'Variación vs Original' },
];

const GRID = 'minmax(250px,1fr) 100px 100px 112px 100px 150px';
const MIN_W = 900;

/* ---------------------------- filtering ---------------------------- */

function filterArea(area: Area, q: string): Area | null {
  if (!q) return area;
  const hit = (s: string) => normalizeText(s).includes(q);
  if (hit(area.name) || hit(area.code)) return area;

  const subareas: Subarea[] = [];
  for (const sa of area.subareas) {
    if (hit(sa.name) || hit(sa.code)) {
      subareas.push(sa);
      continue;
    }
    const programas: Programa[] = [];
    for (const p of sa.programas) {
      if (hit(p.name) || hit(p.code)) {
        programas.push(p);
        continue;
      }
      const partidas = p.top_partidas.filter((x) => hit(x.name) || hit(x.code));
      if (partidas.length > 0) programas.push({ ...p, top_partidas: partidas });
    }
    if (programas.length > 0) subareas.push({ ...sa, programas });
  }
  return subareas.length > 0 ? { ...area, subareas } : null;
}

const pctEjec = (ej: number, mod: number) => (mod > 0 ? (ej / mod) * 100 : 0);

function toneForPct(p: number): Tone {
  if (p >= 70) return 'emerald';
  if (p >= 50) return 'sky';
  if (p >= 30) return 'amber';
  return 'rose';
}

/* ------------------------------ cells ------------------------------ */

function DeltaCell({ original, modificado }: { original: number; modificado: number }) {
  const delta = modificado - original;
  const tone =
    Math.abs(delta) < 500_000 ? 'text-slate-500' : delta > 0 ? 'text-amber-400' : 'text-sky-400';
  return (
    <div className={`text-right font-mono-num ${tone}`}>
      <div>{fmtMSigned(delta)}</div>
      {original > 0 ? (
        <div className="text-[10px] opacity-80">{fmtPctSigned((delta / original) * 100)}</div>
      ) : (
        <div className="text-[10px] opacity-80">nuevo</div>
      )}
    </div>
  );
}

function EjecCell({ ejecutado, modificado }: { ejecutado: number; modificado: number }) {
  const p = pctEjec(ejecutado, modificado);
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1">
        <ProgressBar pct={p} tone={toneForPct(p)} />
      </div>
      <span className="font-mono-num text-xs text-slate-200 w-12 text-right">{fmtPct(p)}</span>
    </div>
  );
}

function NumCell({ v, dim }: { v: number; dim?: boolean }) {
  return (
    <div className={`text-right font-mono-num text-xs ${dim ? 'text-slate-400' : 'text-slate-200'}`}>{fmtM(v)}</div>
  );
}

function RowShell({
  children,
  depth,
  onClick,
  open,
  expandable,
  className = '',
}: {
  children: ReactNode;
  depth: 0 | 1 | 2;
  onClick?: () => void;
  open?: boolean;
  expandable?: boolean;
  className?: string;
}) {
  const bg = depth === 0 ? 'bg-[#10161f]' : depth === 1 ? 'bg-[#0d131b]' : 'bg-[#0b1017]';
  return (
    <div
      role={expandable ? 'button' : undefined}
      tabIndex={expandable ? 0 : undefined}
      aria-expanded={expandable ? open : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (expandable && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick?.();
        }
      }}
      className={`grid items-center gap-3 px-3 sm:px-4 py-2.5 border-t border-slate-800/80 ${bg} ${
        expandable ? 'cursor-pointer hover:bg-slate-800/40 focus-visible:outline focus-visible:outline-1 focus-visible:outline-sky-400/60' : ''
      } ${className}`}
      style={{ gridTemplateColumns: GRID }}
    >
      {children}
    </div>
  );
}

function Chevron({ open, show }: { open: boolean; show: boolean }) {
  if (!show) return <span className="w-4 shrink-0" />;
  return open ? (
    <ChevronDown className="w-4 h-4 text-sky-400 shrink-0" />
  ) : (
    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
  );
}

/* --------------------------- tree levels --------------------------- */

function ProgramaBlock({ p, open, onToggle }: { p: Programa; open: boolean; onToggle: () => void }) {
  const totalPartidas = p.ejecutado || 1;
  return (
    <>
      <RowShell depth={2} expandable open={open} onClick={onToggle}>
        <div className="flex items-center gap-2 min-w-0 pl-10">
          <Chevron open={open} show />
          <span className="font-mono-num text-[10px] text-slate-500 shrink-0">{p.code}</span>
          <span className="text-xs text-slate-300 truncate" title={p.name}>
            {prettyName(p.name)}
          </span>
        </div>
        <NumCell v={p.original} dim />
        <NumCell v={p.modificado} />
        <DeltaCell original={p.original} modificado={p.modificado} />
        <NumCell v={p.ejecutado} />
        <EjecCell ejecutado={p.ejecutado} modificado={p.modificado} />
      </RowShell>

      {open && (
        <div className="border-t border-slate-800/80 bg-[#090d13] px-3 sm:px-4 py-3 pl-12 sm:pl-16 grid gap-4 md:grid-cols-2">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5">Por inciso</div>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-500 text-[10px]">
                  <th className="text-left font-medium pb-1">Inciso</th>
                  <th className="text-right font-medium pb-1">Modificado</th>
                  <th className="text-right font-medium pb-1">Ejecutado</th>
                  <th className="text-right font-medium pb-1">%</th>
                </tr>
              </thead>
              <tbody>
                {p.incisos.map((i) => (
                  <tr key={i.inciso} className="border-t border-slate-800/60">
                    <td className="py-1 pr-2 text-slate-300">
                      <span className="font-mono-num text-slate-500 mr-1">{i.inciso}</span>
                      {prettyName(i.name)}
                    </td>
                    <td className="py-1 text-right font-mono-num text-slate-400">{fmtM(i.modificado)}</td>
                    <td className="py-1 text-right font-mono-num text-slate-200">{fmtM(i.ejecutado)}</td>
                    <td className="py-1 text-right font-mono-num text-slate-400">
                      {fmtPct(pctEjec(i.ejecutado, i.modificado), 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {p.finalidades.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {p.finalidades.map((f) => (
                  <Pill key={f} tone="slate">
                    {prettyName(f)}
                  </Pill>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5">
              Top partidas parciales ejecutadas
            </div>
            {p.top_partidas.length === 0 ? (
              <div className="text-xs text-slate-500">Sin partidas destacadas.</div>
            ) : (
              <ul className="space-y-1.5">
                {p.top_partidas.map((x) => (
                  <li key={x.code + x.name} className="text-xs">
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-300 min-w-0 truncate" title={x.name}>
                        <span className="font-mono-num text-slate-500 mr-1">{x.code}</span>
                        {prettyName(x.name)}
                      </span>
                      <span className="font-mono-num text-slate-200 shrink-0">{fmtM(x.ejecutado, x.ejecutado < 1e7 ? 1 : 0)}</span>
                    </div>
                    <ProgressBar pct={(x.ejecutado / totalPartidas) * 100} tone="sky" height="h-1" />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function SubareaBlock({
  sa,
  isOpen,
  toggle,
  progOpen,
  toggleProg,
}: {
  sa: Subarea;
  isOpen: boolean;
  toggle: () => void;
  progOpen: (id: string) => boolean;
  toggleProg: (id: string) => void;
}) {
  return (
    <>
      <RowShell depth={1} expandable open={isOpen} onClick={toggle}>
        <div className="flex items-center gap-2 min-w-0 pl-5">
          <Chevron open={isOpen} show />
          <span className="font-mono-num text-[10px] text-slate-500 shrink-0">{sa.code}</span>
          <span className="text-xs font-medium text-slate-200 truncate" title={sa.name}>
            {prettyName(sa.name)}
          </span>
          <span className="text-[10px] text-slate-600 shrink-0">{sa.programas.length} prog.</span>
        </div>
        <NumCell v={sa.original} dim />
        <NumCell v={sa.modificado} />
        <DeltaCell original={sa.original} modificado={sa.modificado} />
        <NumCell v={sa.ejecutado} />
        <EjecCell ejecutado={sa.ejecutado} modificado={sa.modificado} />
      </RowShell>
      {isOpen &&
        sa.programas.map((p) => (
          <ProgramaBlock
            key={p.code + p.name}
            p={p}
            open={progOpen(`${sa.code}|${p.code}|${p.name}`)}
            onToggle={() => toggleProg(`${sa.code}|${p.code}|${p.name}`)}
          />
        ))}
    </>
  );
}

/* ------------------------------ main ------------------------------ */

const REORG_CODES = new Set(['06', '07', '08', '09', '10']);

export default function DesgloseTab({ data }: { data: PresupuestoData }) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('modificado');
  const [desc, setDesc] = useState(true);
  const [hideEmosDeuda, setHideEmosDeuda] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});

  const q = normalizeText(query.trim());
  const searching = q.length >= 2;

  const visible = useMemo(() => {
    const keyFn = (a: Area): number => {
      switch (sortKey) {
        case 'modificado':
          return a.modificado;
        case 'ejecutado':
          return a.ejecutado;
        case 'pct':
          return pctEjec(a.ejecutado, a.modificado);
        case 'variacion':
          return a.modificado - a.original;
      }
    };
    const list: Area[] = [];
    for (const a of data.areas) {
      if (hideEmosDeuda && (a.code === '50' || a.code === '90')) continue;
      const f = filterArea(a, searching ? q : '');
      if (f) list.push(f);
    }
    list.sort((x, y) => (desc ? keyFn(y) - keyFn(x) : keyFn(x) - keyFn(y)));
    return list;
  }, [data.areas, q, searching, sortKey, desc, hideEmosDeuda]);

  const totals = useMemo(
    () =>
      visible.reduce(
        (acc, a) => ({
          original: acc.original + a.original,
          modificado: acc.modificado + a.modificado,
          ejecutado: acc.ejecutado + a.ejecutado,
        }),
        { original: 0, modificado: 0, ejecutado: 0 },
      ),
    [visible],
  );

  const reorg = useMemo(() => {
    const by = (codes: string[]) => data.areas.filter((a) => codes.includes(a.code));
    const old = by(['06', '07', '08', '09', '10']);
    const nuevo = by(['12', '13']);
    const sum = (arr: Area[], k: 'original' | 'modificado') => arr.reduce((s, a) => s + a[k], 0);
    return {
      oldOriginal: sum(old, 'original'),
      oldModificado: sum(old, 'modificado'),
      newModificado: sum(nuevo, 'modificado'),
    };
  }, [data.areas]);

  const isOpen = (id: string) => overrides[id] ?? searching;
  const toggle = (id: string) => setOverrides((o) => ({ ...o, [id]: !isOpen(id) }));

  return (
    <div className="space-y-4">
      <Callout tone="sky" icon={<Info className="w-3.5 h-3.5" />}>
        <strong className="text-slate-100">Nota sobre la estructura:</strong> a mitad de 2026 se reorganizó el
        gabinete. Las Áreas <span className="font-mono-num">06–10</span> se consolidaron en{' '}
        <span className="text-slate-100">12 Desarrollo Comunitario</span> y{' '}
        <span className="text-slate-100">13 Desarrollo y Promoción Local</span>, que figuran con original{' '}
        <span className="font-mono-num">$0</span> (estructura creada durante el ejercicio). Por eso la variación individual de
        cada una de esas áreas no es comparable: sumadas, 06–10 pasaron de{' '}
        <span className="font-mono-num text-slate-100">{fmtM(reorg.oldOriginal)}</span> originales a{' '}
        <span className="font-mono-num text-slate-100">{fmtM(reorg.oldModificado)}</span> vigentes, y 12 + 13 suman{' '}
        <span className="font-mono-num text-slate-100">{fmtM(reorg.newModificado)}</span>.
      </Callout>

      {/* Controls */}
      <Card className="p-3 sm:p-4">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
          <label className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar secretaría, subárea, programa o partida (ej. higiene, 03.06.03, fundaciones)…"
              className="w-full rounded-lg border border-slate-800 bg-[#0b0f14] pl-9 pr-9 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-slate-500">Ordenar por</span>
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
              className="rounded-lg border border-slate-800 bg-[#0b0f14] px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-sky-400/60"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setDesc((d) => !d)}
              aria-label={desc ? 'Orden descendente' : 'Orden ascendente'}
              className="rounded-lg border border-slate-800 bg-[#0b0f14] p-2 text-slate-300 hover:text-sky-400 hover:border-sky-400/40"
            >
              {desc ? <ArrowDownWideNarrow className="w-4 h-4" /> : <ArrowUpNarrowWide className="w-4 h-4" />}
            </button>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none ml-1">
              <input
                type="checkbox"
                checked={hideEmosDeuda}
                onChange={(e) => setHideEmosDeuda(e.target.checked)}
                className="accent-sky-400 w-3.5 h-3.5"
              />
              Ocultar EMOS (50) y Deuda (90)
            </label>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-400">
          <span>
            <span className="font-mono-num text-slate-200">{visible.length}</span> de {data.areas.length} áreas
            {searching && <span className="text-sky-400"> · filtradas por “{query.trim()}”</span>}
          </span>
          <span>
            Original <span className="font-mono-num text-slate-200">{fmtM(totals.original)}</span>
          </span>
          <span>
            Modificado <span className="font-mono-num text-slate-200">{fmtM(totals.modificado)}</span>
          </span>
          <span>
            Ejecutado 3T <span className="font-mono-num text-slate-200">{fmtM(totals.ejecutado)}</span> (
            {fmtPct(pctEjec(totals.ejecutado, totals.modificado))})
          </span>
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <div style={{ minWidth: MIN_W }}>
            <div
              className="grid items-center gap-3 px-3 sm:px-4 py-2 bg-[#0b0f14] text-[10px] uppercase tracking-wider text-slate-500 font-medium"
              style={{ gridTemplateColumns: GRID }}
            >
              <div>Área › Subárea › Programa</div>
              <div className="text-right">Original</div>
              <div className="text-right">Modificado</div>
              <div className="text-right">Δ vs Original</div>
              <div className="text-right">Ejecutado 3T</div>
              <div>% Ejecución</div>
            </div>

            {visible.length === 0 && (
              <div className="px-4 py-10 text-center text-sm text-slate-500 border-t border-slate-800/80">
                Ninguna secretaría, subárea, programa o partida coincide con “{query.trim()}”.
              </div>
            )}

            {visible.map((a) => {
              const open = isOpen(`a:${a.code}`);
              const reorgTag =
                a.original === 0 && (a.code === '12' || a.code === '13')
                  ? 'Nueva estructura'
                  : REORG_CODES.has(a.code)
                    ? 'Reasignada'
                    : null;
              return (
                <div key={a.code}>
                  <RowShell depth={0} expandable open={open} onClick={() => toggle(`a:${a.code}`)}>
                    <div className="flex items-center gap-2 min-w-0">
                      <Chevron open={open} show />
                      <span className="font-mono-num text-xs text-sky-400 shrink-0 w-6">{a.code}</span>
                      <span className="text-sm font-semibold text-slate-100 truncate" title={a.name}>
                        {prettyName(a.name)}
                      </span>
                      {reorgTag && (
                        <Pill tone={reorgTag === 'Nueva estructura' ? 'sky' : 'amber'} className="hidden sm:inline-flex">
                          {reorgTag}
                        </Pill>
                      )}
                    </div>
                    <NumCell v={a.original} dim />
                    <NumCell v={a.modificado} />
                    <DeltaCell original={a.original} modificado={a.modificado} />
                    <NumCell v={a.ejecutado} />
                    <EjecCell ejecutado={a.ejecutado} modificado={a.modificado} />
                  </RowShell>

                  {open && (
                    <>
                      <div className="px-3 sm:px-4 pl-9 sm:pl-12 py-2 border-t border-slate-800/80 bg-[#0d131b] flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
                        <span className="text-slate-500 uppercase tracking-wider text-[10px]">Incisos</span>
                        {Object.entries(a.incisos)
                          .filter(([, v]) => v.modificado > 0 || v.ejecutado > 0)
                          .map(([k, v]) => (
                            <span key={k}>
                              <span className="font-mono-num text-slate-500">{k}</span>{' '}
                              <span className="font-mono-num text-slate-200">{fmtM(v.ejecutado)}</span>
                              <span className="text-slate-600"> / {fmtNum(v.modificado / 1e6)}</span>
                            </span>
                          ))}
                        <span className="text-slate-600">ejecutado / modificado (M)</span>
                      </div>
                      {a.subareas.map((sa) => (
                        <SubareaBlock
                          key={sa.code}
                          sa={sa}
                          isOpen={isOpen(`s:${sa.code}`)}
                          toggle={() => toggle(`s:${sa.code}`)}
                          progOpen={(id) => isOpen(`p:${id}`)}
                          toggleProg={(id) => toggle(`p:${id}`)}
                        />
                      ))}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Card>
      <p className="text-[11px] text-slate-500 px-1">
        Los programas muestran sólo sus partidas parciales con mayor ejecución. Δ en ámbar = ampliación; en celeste =
        recorte respecto del presupuesto original (Ord. 307/25).
      </p>
    </div>
  );
}
