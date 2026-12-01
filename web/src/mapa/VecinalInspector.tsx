import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  GraduationCap,
  HeartPulse,
  Landmark,
  MapPinPlus,
  Route,
  Search,
  ShieldAlert,
  Trees,
  Compass,
  X,
} from 'lucide-react';
import type { ReporteTerritorial } from '../types/mapa';
import { CATEGORIA_BY_ID, COSTO_CUADRA_PESOS, LENS_BY_ID, PRESUPUESTO_VIGENTE_PESOS, metricColor } from './lenses';
import type { VecinalFeature } from './geoUtils';
import { fmtFecha, fmtKm, fmtNum, fmtPesosM, norm } from './format';

export interface CitySummary {
  salud: number;
  dispensarios: number;
  escuelas: number;
  verdes: number;
  seguridad: number;
  policia: number;
  bomberos: number;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vecinales: VecinalFeature[];
  summary: CitySummary | null;
  reportes: ReporteTerritorial[];
  selectedId: string | null;
  onSelect: (id: string | null, fly: boolean) => void;
  onAddHere: (v: VecinalFeature) => void;
  onSelectReporte: (r: ReporteTerritorial) => void;
}

type SortId = 'brecha' | 'tierra' | 'comisaria' | 'dispensario' | 'verde' | 'az';

interface SortDef {
  id: SortId;
  label: string;
  get: (v: VecinalFeature) => number | string;
  dir: 'asc' | 'desc';
  fmt: (v: VecinalFeature) => string;
  color: (v: VecinalFeature) => string;
}

const BRECHA_METRIC = LENS_BY_ID.brecha_integral.metricas[0];

const SORTS: SortDef[] = [
  {
    id: 'brecha',
    label: 'Mayor brecha',
    get: (v) => v.properties.indice_brecha,
    dir: 'desc',
    fmt: (v) => `${fmtNum(v.properties.indice_brecha, 1)} pts`,
    color: (v) => metricColor(BRECHA_METRIC, v.properties.indice_brecha),
  },
  {
    id: 'tierra',
    label: 'Más km de tierra',
    get: (v) => v.properties.calles_km_tierra_ripio,
    dir: 'desc',
    fmt: (v) => fmtKm(v.properties.calles_km_tierra_ripio, 1),
    color: () => '#f59e0b',
  },
  {
    id: 'comisaria',
    label: 'Más lejos de comisaría',
    get: (v) => v.properties.dist_comisaria_km ?? 0,
    dir: 'desc',
    fmt: (v) => fmtKm(v.properties.dist_comisaria_km),
    color: () => '#818cf8',
  },
  {
    id: 'dispensario',
    label: 'Más lejos de dispensario',
    get: (v) => v.properties.dist_dispensario_km ?? 0,
    dir: 'desc',
    fmt: (v) => fmtKm(v.properties.dist_dispensario_km),
    color: () => '#2dd4bf',
  },
  {
    id: 'verde',
    label: 'Menos espacio verde',
    get: (v) => v.properties.espacios_verdes_pct,
    dir: 'asc',
    fmt: (v) => `${fmtNum(v.properties.espacios_verdes_pct, 1)} %`,
    color: () => '#34d399',
  },
  {
    id: 'az',
    label: 'A-Z',
    get: (v) => v.properties.nombre,
    dir: 'asc',
    fmt: (v) => `${fmtNum(v.properties.indice_brecha, 1)} pts`,
    color: (v) => metricColor(BRECHA_METRIC, v.properties.indice_brecha),
  },
];

/* ---------------------------------------------------------------- shared */

function Kpi({ label, value, sub, tone = 'text-slate-100' }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-lg bg-[#0b0f14]/80 border border-slate-800 px-2.5 py-2 min-w-0">
      <div className="text-[9.5px] uppercase tracking-wider text-slate-500 truncate">{label}</div>
      <div className={`font-mono-num text-base font-semibold leading-tight mt-0.5 ${tone}`}>{value}</div>
      {sub && <div className="text-[10px] text-slate-500 leading-snug mt-0.5">{sub}</div>}
    </div>
  );
}

function Section({ icon, title, source, children }: { icon: React.ReactNode; title: string; source?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-800 bg-[#0b0f14]/60 p-2.5">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
          <span className="text-sky-400">{icon}</span>
          {title}
        </div>
        {source && <span className="px-1.5 py-px rounded bg-slate-800/90 text-[9.5px] font-mono-num text-slate-400">{source}</span>}
      </div>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

function Row({ k, v, tone }: { k: React.ReactNode; v: React.ReactNode; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[11.5px]">
      <span className="text-slate-400">{k}</span>
      <span className={`font-mono-num text-right ${tone ?? 'text-slate-100'}`}>{v}</span>
    </div>
  );
}

function brechaLabel(v: number): { text: string; tone: string } {
  if (v >= 35) return { text: 'Brecha alta', tone: 'text-red-300' };
  if (v >= 15) return { text: 'Brecha media', tone: 'text-amber-300' };
  return { text: 'Brecha baja', tone: 'text-emerald-300' };
}

/* ------------------------------------------------------------- component */

export default function VecinalInspector(p: Props) {
  const [query, setQuery] = useState('');
  const [sortId, setSortId] = useState<SortId>('brecha');

  const sort = SORTS.find((s) => s.id === sortId)!;
  const selected = useMemo(() => p.vecinales.find((v) => v.properties.id === p.selectedId) ?? null, [p.vecinales, p.selectedId]);

  const kpis = useMemo(() => {
    let kmTierra = 0;
    let cuadras = 0;
    for (const v of p.vecinales) {
      kmTierra += v.properties.calles_km_tierra_ripio;
      cuadras += v.properties.cuadras_tierra_relevadas;
    }
    const costo = cuadras * COSTO_CUADRA_PESOS;
    return { kmTierra, cuadras, costo, pct: (costo / PRESUPUESTO_VIGENTE_PESOS) * 100 };
  }, [p.vecinales]);

  const brechaRank = useMemo(() => {
    const m = new Map<string, number>();
    [...p.vecinales]
      .sort((a, b) => b.properties.indice_brecha - a.properties.indice_brecha)
      .forEach((v, i) => m.set(v.properties.id, i + 1));
    return m;
  }, [p.vecinales]);

  const ranking = useMemo(() => {
    const maxV = Math.max(
      1e-9,
      ...p.vecinales.map((v) => (typeof sort.get(v) === 'number' ? (sort.get(v) as number) : 0)),
    );
    const q = norm(query);
    const list = p.vecinales
      .filter((v) => !q || norm(v.properties.nombre).includes(q) || String(v.properties.codvec).includes(q))
      .map((v) => {
        const raw = sort.get(v);
        const num = typeof raw === 'number' ? raw : v.properties.indice_brecha;
        const frac = sort.id === 'az' ? v.properties.indice_brecha / 60 : sort.dir === 'asc' ? 1 - num / maxV : num / maxV;
        return { v, raw, frac: Math.max(0.02, Math.min(1, frac)) };
      });
    list.sort((a, b) => {
      if (typeof a.raw === 'string' || typeof b.raw === 'string') return String(a.raw).localeCompare(String(b.raw), 'es');
      return sort.dir === 'desc' ? (b.raw as number) - (a.raw as number) : (a.raw as number) - (b.raw as number);
    });
    return list;
  }, [p.vecinales, query, sort]);

  if (!p.open) {
    return (
      <button
        onClick={() => p.onOpenChange(true)}
        className="absolute z-20 top-3 right-3 h-10 px-3 inline-flex items-center gap-2 rounded-lg bg-[#0d1219]/90 backdrop-blur-md border border-slate-700/80 text-xs font-medium text-slate-100 shadow-lg hover:bg-slate-800/90"
        aria-label="Abrir explorador"
      >
        <Compass className="w-4 h-4 text-emerald-400" />
        <span className="hidden sm:inline">{selected ? selected.properties.nombre : 'Explorador'}</span>
      </button>
    );
  }

  const header = (
    <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-800/90 shrink-0">
      {selected ? (
        <button onClick={() => p.onSelect(null, false)} className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 hover:text-white">
          <ArrowLeft className="w-3.5 h-3.5" /> Volver al ranking
        </button>
      ) : (
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-emerald-400" />
          <div>
            <div className="text-[13px] font-semibold text-slate-100 leading-tight">Explorador de Río Cuarto</div>
            <div className="text-[10px] text-slate-500">Indicadores calculados desde las capas cargadas</div>
          </div>
        </div>
      )}
      <button onClick={() => p.onOpenChange(false)} className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800" aria-label="Contraer panel">
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );

  return (
    <aside
      className="absolute z-30 left-3 right-3 bottom-3 max-h-[55%] md:left-auto md:top-3 md:bottom-9 md:max-h-none md:w-[340px] flex flex-col rounded-xl bg-[#0d1219]/90 backdrop-blur-md border border-slate-700/70 shadow-2xl shadow-black/50"
      aria-label="Explorador de Río Cuarto"
    >
      {header}
      <div className="overflow-y-auto min-h-0 flex-1 p-2.5 space-y-3">
        {selected ? (
          <Ficha
            v={selected}
            rank={brechaRank.get(selected.properties.id) ?? 0}
            total={p.vecinales.length}
            reportes={p.reportes.filter((r) => r.vecinalId === selected.properties.id)}
            onAddHere={() => p.onAddHere(selected)}
            onSelectReporte={p.onSelectReporte}
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              <Kpi label="Vecinales oficiales" value={fmtNum(p.vecinales.length)} sub="IDECOR" />
              <Kpi
                label="Tierra relevada"
                value={`${fmtNum(kpis.kmTierra, 1)} km`}
                sub={`${fmtNum(kpis.cuadras)} cuadras urbanas`}
                tone="text-amber-300"
              />
              <Kpi
                label="Salud"
                value={p.summary ? fmtNum(p.summary.salud) : '—'}
                sub={p.summary ? `${fmtNum(p.summary.dispensarios)} dispensarios` : undefined}
                tone="text-teal-300"
              />
              <Kpi label="Escuelas" value={p.summary ? fmtNum(p.summary.escuelas) : '—'} sub="IDECOR" tone="text-blue-300" />
              <Kpi label="Espacios verdes" value={p.summary ? fmtNum(p.summary.verdes) : '—'} sub="polígonos oficiales" tone="text-emerald-300" />
              <Kpi
                label="Comisarías y bomberos"
                value={p.summary ? fmtNum(p.summary.seguridad) : '—'}
                sub={p.summary ? `${p.summary.policia} policía · ${p.summary.bomberos} bomberos` : undefined}
                tone="text-indigo-300"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Kpi label="Reportes propios" value={fmtNum(p.reportes.length)} sub="Relevamiento local" tone="text-rose-300" />
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 px-2.5 py-2 min-w-0">
                <div className="text-[9.5px] uppercase tracking-wider text-amber-200/70">Pavimentar toda la tierra relevada</div>
                <div className="font-mono-num text-base font-semibold text-amber-200 leading-tight mt-0.5">{fmtPesosM(kpis.costo)}</div>
                <div className="text-[10px] text-amber-200/60 mt-0.5">{fmtNum(kpis.pct, 1)} % del presupuesto 2026</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar vecinal (nombre o código)…"
                  className="w-full bg-[#0b0f14] border border-slate-700 rounded-md pl-8 pr-7 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500/70"
                  aria-label="Buscar vecinal"
                />
                {query && (
                  <button onClick={() => setQuery('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-white" aria-label="Limpiar búsqueda">
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <select
                value={sortId}
                onChange={(e) => setSortId(e.target.value as SortId)}
                className="w-full bg-[#0b0f14] border border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500/70"
                aria-label="Ordenar ranking"
              >
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    Ordenar: {s.label}
                  </option>
                ))}
              </select>
            </div>

            <ol className="space-y-px">
              {ranking.map(({ v, frac }, i) => (
                <li key={v.properties.id}>
                  <button
                    onClick={() => p.onSelect(v.properties.id, true)}
                    className="w-full text-left px-2 py-1.5 rounded-md hover:bg-slate-800/70 group"
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="w-5 text-right text-[10px] font-mono-num text-slate-600">{i + 1}</span>
                      <span className="flex-1 min-w-0 text-xs text-slate-200 truncate group-hover:text-white">{v.properties.nombre}</span>
                      <span className="text-[11px] font-mono-num text-slate-300">{sort.fmt(v)}</span>
                    </div>
                    <div className="ml-7 mt-1 h-[3px] rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${frac * 100}%`, background: sort.color(v) }} />
                    </div>
                  </button>
                </li>
              ))}
              {ranking.length === 0 && <li className="text-xs text-slate-500 px-2 py-4 text-center">Ninguna vecinal coincide con “{query}”.</li>}
            </ol>
          </>
        )}
      </div>
    </aside>
  );
}

/* ----------------------------------------------------------------- ficha */

function Ficha({
  v,
  rank,
  total,
  reportes,
  onAddHere,
  onSelectReporte,
}: {
  v: VecinalFeature;
  rank: number;
  total: number;
  reportes: ReporteTerritorial[];
  onAddHere: () => void;
  onSelectReporte: (r: ReporteTerritorial) => void;
}) {
  const x = v.properties;
  const b = brechaLabel(x.indice_brecha);
  const costo = x.cuadras_tierra_relevadas * COSTO_CUADRA_PESOS;
  const pctPres = (costo / PRESUPUESTO_VIGENTE_PESOS) * 100;

  return (
    <>
      <div>
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-50 leading-tight">{x.nombre}</h2>
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono-num text-slate-300 shrink-0">cod. {x.codvec}</span>
        </div>
        <div className="mt-1 text-[11px] text-slate-400 leading-snug">
          <span className="font-mono-num text-slate-300">{fmtNum(x.area_km2, 2)} km²</span> · {x.zonificacion.replace(/\u0096/g, '–')}{' '}
          <span className="text-slate-500">(IDECOR)</span>
        </div>
      </div>

      <div className="rounded-lg border border-slate-800 bg-[#0b0f14]/60 p-2.5">
        <div className="flex items-baseline justify-between">
          <span className="text-[11px] font-semibold text-slate-200">Índice de Brecha Territorial</span>
          <span className={`text-[11px] font-semibold ${b.tone}`}>{b.text}</span>
        </div>
        <div className="flex items-end gap-2 mt-1.5">
          <span className="font-mono-num text-3xl font-semibold text-slate-50 leading-none">{fmtNum(x.indice_brecha, 1)}</span>
          <span className="text-xs text-slate-500 font-mono-num pb-0.5">/ 100 · puesto {rank} de {total}</span>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, x.indice_brecha)}%`, background: metricColor(BRECHA_METRIC, x.indice_brecha) }} />
        </div>
        <p className="mt-2 text-[10.5px] text-slate-500 leading-relaxed">
          Derivado solo de brechas físicas verificables: proporción de calles de tierra (hasta 40 pts), cobertura y distancia a dispensario (25), distancia a
          comisaría (20) y falta de espacio verde (15). No incluye delito, cloacas ni percepción.
        </p>
      </div>

      <Section icon={<Route className="w-3.5 h-3.5" />} title="Red vial" source="OSM">
        <Row k="Km totales" v={fmtKm(x.calles_km_total)} />
        <Row k="Km pavimentados" v={fmtKm(x.calles_km_pavimentado)} />
        <Row k="Km tierra / ripio" v={`${fmtKm(x.calles_km_tierra_ripio)} · ${fmtNum(x.cuadras_tierra_relevadas)} cuadras`} tone="text-amber-300" />
        <Row k="Km sin relevar" v={fmtKm(x.calles_km_sin_dato)} tone="text-slate-400" />
        <Row k="% tierra (relevado)" v={x.pct_tierra_relevado === null ? 'Sin dato' : `${fmtNum(x.pct_tierra_relevado, 1)} %`} />
        <div className="mt-2 rounded-md bg-amber-500/10 border border-amber-500/25 p-2">
          <div className="text-[10px] uppercase tracking-wider text-amber-200/70">Estimación de obra de pavimentación</div>
          <div className="font-mono-num text-lg font-semibold text-amber-200 leading-tight">{fmtPesosM(costo)}</div>
          <div className="text-[10.5px] text-amber-200/70 leading-snug">
            {fmtNum(x.cuadras_tierra_relevadas)} cuadras × {fmtPesosM(COSTO_CUADRA_PESOS)} (supuesto) ={' '}
            <span className="font-mono-num">{fmtNum(pctPres, 2)} %</span> del presupuesto vigente 2026.{' '}
            <button className="underline underline-offset-2 hover:text-amber-100" onClick={() => (window.location.hash = '#/presupuesto')}>
              Ver Presupuesto y Simulador
            </button>
          </div>
        </div>
      </Section>

      <Section icon={<HeartPulse className="w-3.5 h-3.5" />} title="Salud, educación y verde" source="IDECOR">
        <Row k="Cobertura de dispensario" v={x.en_cobertura_dispensario ? 'Sí' : 'No'} tone={x.en_cobertura_dispensario ? 'text-emerald-300' : 'text-red-300'} />
        <Row k="Dispensario más cercano" v={x.dispensario_cercano ?? 'Sin dato'} />
        <Row k="Distancia al dispensario" v={fmtKm(x.dist_dispensario_km)} />
        <Row k="Centros de salud en la vecinal" v={fmtNum(x.salud_cant)} />
        <Row
          k={
            <span className="inline-flex items-center gap-1">
              <GraduationCap className="w-3 h-3" /> Escuelas
            </span>
          }
          v={fmtNum(x.escuelas_cant)}
        />
        <Row
          k={
            <span className="inline-flex items-center gap-1">
              <Trees className="w-3 h-3" /> Espacios verdes
            </span>
          }
          v={`${fmtNum(x.espacios_verdes_cant)} · ${fmtNum(x.espacios_verdes_ha, 2)} ha (${fmtNum(x.espacios_verdes_pct, 1)} %)`}
        />
      </Section>

      <Section icon={<ShieldAlert className="w-3.5 h-3.5" />} title="Seguridad" source="OSM">
        <Row k="Comisarías / bomberos en la vecinal" v={fmtNum(x.comisarias_cant)} />
        <Row k="Distancia a comisaría más cercana" v={fmtKm(x.dist_comisaria_km)} />
      </Section>

      <Section icon={<Landmark className="w-3.5 h-3.5" />} title="Relevamiento propio en esta vecinal" source="Local">
        {reportes.length === 0 ? (
          <p className="text-[11px] text-slate-500 leading-relaxed">Sin reportes cargados en esta vecinal.</p>
        ) : (
          <div className="space-y-0.5">
            {reportes.map((r) => (
              <button
                key={r.id}
                onClick={() => onSelectReporte(r)}
                className="w-full text-left flex items-center gap-2 px-1.5 py-1 rounded-md hover:bg-slate-800/70"
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: CATEGORIA_BY_ID[r.categoria].color }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11.5px] text-slate-200 truncate">{r.titulo}</span>
                  <span className="block text-[10px] text-slate-500">
                    {CATEGORIA_BY_ID[r.categoria].label} · {r.severidad} · {fmtFecha(r.fecha)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
        <button
          onClick={onAddHere}
          className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md text-xs font-semibold bg-sky-500/15 border border-sky-400/40 text-sky-200 hover:bg-sky-500/25 transition-colors"
        >
          <MapPinPlus className="w-3.5 h-3.5" /> + Cargar problema aquí
        </button>
      </Section>
    </>
  );
}
