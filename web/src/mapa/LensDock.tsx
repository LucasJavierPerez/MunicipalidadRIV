import { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  Layers,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CategoriaRelevamiento, MapaLensId, ReporteTerritorial } from '../types/mapa';
import {
  CATEGORIAS,
  CATEGORIA_BY_ID,
  FUENTE_EJEMPLO,
  LENSES,
  LENS_BY_ID,
  OVERLAYS,
  type OverlayDef,
  type OverlayId,
} from './lenses';
import {
  downloadText,
  parseImport,
  plantillaEjemplo,
  reportesToCSV,
  reportesToGeoJSON,
  todayISO,
  type RelevamientoApi,
} from './relevamientoStore';
import type { VecinalFeature } from './geoUtils';
import { fmtFecha } from './format';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lens: MapaLensId;
  onLens: (id: MapaLensId) => void;
  metricIdx: number;
  onMetric: (i: number) => void;
  layers: Record<OverlayId, boolean>;
  onToggleLayer: (id: OverlayId) => void;
  catActive: Set<CategoriaRelevamiento>;
  onToggleCat: (id: CategoriaRelevamiento) => void;
  relevamiento: RelevamientoApi;
  vecinales: VecinalFeature[];
  onSelectReporte: (r: ReporteTerritorial) => void;
}

function Swatch({ def }: { def: OverlayDef }) {
  if (def.shape === 'line') return <span className="w-5 h-1 rounded-full shrink-0" style={{ background: def.color }} />;
  if (def.shape === 'dot') return <span className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/70" style={{ background: def.color }} />;
  return <span className="w-3.5 h-3 rounded-[3px] shrink-0 border" style={{ background: def.color + '55', borderColor: def.color }} />;
}

function Toggle({ on }: { on: boolean }) {
  return (
    <span className={`relative inline-block w-9 h-5 rounded-full transition-colors shrink-0 ${on ? 'bg-sky-500' : 'bg-slate-600'}`}>
      <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
    </span>
  );
}

function OverlayRow({ o, on, onToggle }: { o: OverlayDef; on: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      role="switch"
      aria-checked={on}
      className="flex items-center gap-2.5 px-2 py-2 rounded-md hover:bg-slate-800/60 text-left"
    >
      <Swatch def={o} />
      <span className={`flex-1 text-[13px] leading-snug ${on ? 'text-slate-50' : 'text-slate-300'}`}>{o.label}</span>
      <Toggle on={on} />
    </button>
  );
}

const btn =
  'inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-700 text-slate-200 bg-[#0b0f14] hover:bg-slate-800 transition-colors';

export default function LensDock(p: Props) {
  const { relevamiento: rel } = p;
  const lens = LENS_BY_ID[p.lens];
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const counts = useMemo(() => {
    const c = {} as Record<CategoriaRelevamiento, number>;
    for (const k of CATEGORIAS) c[k.id] = 0;
    for (const r of rel.reportes) c[r.categoria]++;
    return c;
  }, [rel.reportes]);
  const hayEjemplos = rel.reportes.some((r) => r.fuente === FUENTE_EJEMPLO);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { reportes, descartados } = parseImport(await file.text(), p.vecinales);
      rel.addMany(reportes);
      setMsg({
        ok: reportes.length > 0,
        text: `${reportes.length} reporte(s) importado(s)${descartados ? ` · ${descartados} descartado(s) por datos inválidos` : ''}.`,
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'No se pudo leer el archivo.' });
    }
  };

  if (!p.open) {
    return (
      <button
        onClick={() => p.onOpenChange(true)}
        className="absolute z-20 top-3 left-3 h-10 px-3 inline-flex items-center gap-2 rounded-lg bg-[#0e141e]/[0.97] border border-slate-700/85 text-[13px] font-medium text-slate-100 shadow-lg hover:bg-slate-800 [transform:translateZ(0)] [backface-visibility:hidden]"
        aria-label="Abrir lentes territoriales"
      >
        <Layers className="w-4 h-4 text-sky-400" />
        <span className="hidden sm:inline">Lentes</span>
      </button>
    );
  }

  return (
    <aside
      className="absolute z-30 top-3 left-3 right-3 md:right-auto md:w-[320px] max-h-[calc(100%-1.5rem)] md:max-h-[calc(100%-2.5rem)] flex flex-col rounded-xl bg-[#0e141e]/[0.97] border border-slate-700/80 shadow-2xl shadow-black/60 [transform:translateZ(0)] [backface-visibility:hidden]"
      aria-label="Lentes territoriales"
    >
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-800/90 shrink-0">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-sky-400" />
          <div>
            <div className="text-sm font-semibold text-slate-100 leading-tight">Lentes Territoriales</div>
            <div className="text-xs text-slate-300">Cambiá la mirada sobre las 63 vecinales</div>
          </div>
        </div>
        <button onClick={() => p.onOpenChange(false)} className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800" aria-label="Contraer panel">
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      <div className="overflow-y-auto min-h-0 flex-1 px-2.5 py-2.5 space-y-3.5">
        {/* Lenses */}
        <div className="space-y-1" role="radiogroup" aria-label="Lente activo">
          {LENSES.map((l, i) => {
            const active = l.id === p.lens;
            return (
              <button
                key={l.id}
                role="radio"
                aria-checked={active}
                onClick={() => p.onLens(l.id)}
                className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors ${
                  active ? 'bg-sky-500/15 border-sky-400/45' : 'border-transparent hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-0.5 w-5 h-5 rounded-md text-xs font-mono-num flex items-center justify-center shrink-0 ${
                      active ? 'bg-sky-400 text-slate-950 font-bold' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <div className={`text-[13px] font-semibold leading-snug ${active ? 'text-sky-100' : 'text-slate-200'}`}>{l.nombre}</div>
                    <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-px rounded bg-slate-800/90 text-xs font-mono-num text-slate-300">
                      <Database className="w-2.5 h-2.5" />
                      {l.fuente}
                    </span>
                  </div>
                </div>
                {active && <p className="mt-1.5 ml-[30px] text-xs text-slate-300 leading-relaxed">{l.descripcion}</p>}
              </button>
            );
          })}
        </div>

        {/* Metric variant */}
        {lens.metricas.length > 1 && (
          <div>
            <div className="text-xs uppercase tracking-wider text-slate-300 mb-1 px-0.5">Variable del coropleta</div>
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#0b0f14] border border-slate-800">
              {lens.metricas.map((m, i) => (
                <button
                  key={m.id}
                  onClick={() => p.onMetric(i)}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                    p.metricIdx === i ? 'bg-sky-500/20 text-sky-200' : 'text-slate-300 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Relevamiento panel */}
        {p.lens === 'relevamiento_propio' && (
          <div className="rounded-lg border border-slate-800 bg-[#0b0f14]/70 p-2.5 space-y-2.5">
            <div className="text-xs uppercase tracking-wider text-slate-300">
              Relevamiento propio · <span className="font-mono-num text-slate-300">{rel.reportes.length}</span> reporte(s)
            </div>
            <div className="flex flex-wrap gap-1">
              {CATEGORIAS.map((c) => {
                const on = p.catActive.has(c.id);
                return (
                  <button
                    key={c.id}
                    onClick={() => p.onToggleCat(c.id)}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-xs transition-colors ${
                      on ? 'border-slate-500 bg-slate-800 text-slate-100' : 'border-slate-800 text-slate-300 hover:text-slate-300'
                    }`}
                    aria-pressed={on}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ background: on ? c.color : '#475569' }} />
                    {c.label}
                    <span className="font-mono-num text-slate-300">{counts[c.id]}</span>
                  </button>
                );
              })}
            </div>

            {rel.reportes.length === 0 && (
              <p className="text-xs text-slate-300 leading-relaxed">
                Todavía no hay reportes. Esta capa empieza vacía a propósito: no se inventan datos oficiales de delito ni de servicios. Usá{' '}
                <span className="text-slate-300">“Registrar problema”</span> en el mapa o probá el flujo con la plantilla.
              </p>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {rel.reportes.length === 0 && (
                <button className={btn + ' col-span-2 !border-sky-500/40 !text-sky-200'} onClick={() => rel.addMany(plantillaEjemplo(p.vecinales))}>
                  <Sparkles className="w-3.5 h-3.5" /> Cargar plantilla de ejemplo (6 puntos editables)
                </button>
              )}
              {hayEjemplos && (
                <button className={btn + ' col-span-2'} onClick={rel.removeEjemplos}>
                  <Trash2 className="w-3.5 h-3.5" /> Quitar puntos de ejemplo
                </button>
              )}
              <button className={btn} onClick={() => fileRef.current?.click()}>
                <Upload className="w-3.5 h-3.5" /> Importar
              </button>
              <button
                className={btn}
                disabled={!rel.reportes.length}
                onClick={() => downloadText(`relevamiento_rio_cuarto_${todayISO()}.geojson`, JSON.stringify(reportesToGeoJSON(rel.reportes), null, 2), 'application/geo+json')}
              >
                <FileJson className="w-3.5 h-3.5" /> GeoJSON
              </button>
              <button
                className={btn}
                disabled={!rel.reportes.length}
                onClick={() => downloadText(`relevamiento_rio_cuarto_${todayISO()}.csv`, reportesToCSV(rel.reportes), 'text/csv')}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
              </button>
              {rel.reportes.length > 0 &&
                (confirmClear ? (
                  <button
                    className={btn + ' !border-red-500/60 !text-red-200 !bg-red-500/15'}
                    onClick={() => {
                      rel.clear();
                      setConfirmClear(false);
                    }}
                    onBlur={() => setConfirmClear(false)}
                  >
                    ¿Borrar todo?
                  </button>
                ) : (
                  <button className={btn + ' !text-red-300'} onClick={() => setConfirmClear(true)}>
                    <Trash2 className="w-3.5 h-3.5" /> Vaciar
                  </button>
                ))}
            </div>
            <input ref={fileRef} type="file" accept=".geojson,.json,application/json,application/geo+json" className="hidden" onChange={onFile} />
            {msg && <div className={`text-xs leading-snug ${msg.ok ? 'text-emerald-300' : 'text-red-300'}`}>{msg.text}</div>}

            {rel.reportes.length > 0 && (
              <div className="max-h-44 overflow-y-auto -mx-1 px-1 space-y-0.5">
                {[...rel.reportes]
                  .sort((a, b) => b.fecha.localeCompare(a.fecha))
                  .map((r) => (
                    <button
                      key={r.id}
                      onClick={() => p.onSelectReporte(r)}
                      className="w-full text-left flex items-center gap-2 px-1.5 py-1 rounded-md hover:bg-slate-800/70"
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: CATEGORIA_BY_ID[r.categoria].color }} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] text-slate-200 truncate">{r.titulo}</span>
                        <span className="block text-xs text-slate-300 truncate">
                          {r.vecinalNombre ?? 'Sin vecinal'} · {fmtFecha(r.fecha)}
                        </span>
                      </span>
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* Official utility networks: toggleable on ANY lens */}
        <div className="rounded-lg border border-slate-700/80 bg-[#0b0f14]/60 p-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-200 mb-1 px-0.5">Redes Oficiales (SIG Municipal)</div>
          <div className="grid grid-cols-1 gap-px">
            {OVERLAYS.filter((o) => o.group === 'redes').map((o) => (
              <OverlayRow key={o.id} o={o} on={p.layers[o.id]} onToggle={() => p.onToggleLayer(o.id)} />
            ))}
          </div>
        </div>

        {/* Independent layer toggles */}
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-300 mb-1 px-0.5">Capas independientes</div>
          <div className="grid grid-cols-1 gap-px">
            {OVERLAYS.filter((o) => o.group !== 'redes').map((o) => (
              <OverlayRow key={o.id} o={o} on={p.layers[o.id]} onToggle={() => p.onToggleLayer(o.id)} />
            ))}
          </div>
        </div>
      </div>

      <div className="px-3.5 py-2 border-t border-slate-800/90 text-xs text-slate-300 flex items-center gap-1.5 shrink-0">
        <Download className="w-3 h-3" /> SIG Municipal · IDECOR · OpenStreetMap
      </div>
    </aside>
  );
}
