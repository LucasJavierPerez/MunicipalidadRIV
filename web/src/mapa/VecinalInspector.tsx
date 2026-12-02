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
  Droplets,
  X,
} from 'lucide-react';
import type { ReporteTerritorial } from '../types/mapa';
import { CATEGORIA_BY_ID, COSTO_CUADRA_PESOS, LENS_BY_ID, PRESUPUESTO_VIGENTE_PESOS, REDES, SURFACE_COLORS, metricColor } from './lenses';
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
  /** Official unpaved street blocks (calles_sin_pavimentar.geojson). */
  tramosSinPav: number;
  tramosTierra: number;
  tramosCordon: number;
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

type SortId = 'brecha' | 'servicios' | 'tierra' | 'comisaria' | 'dispensario' | 'verde' | 'az';

interface SortDef {
  id: SortId;
  label: string;
  get: (v: VecinalFeature) => number | string;
  dir: 'asc' | 'desc';
  fmt: (v: VecinalFeature) => string;
  color: (v: VecinalFeature) => string;
}

const SERVICIO_NOMBRE: Record<string, string> = {
  red_agua: 'Agua potable',
  red_cloacas: 'Cloacas',
  red_gas: 'Gas natural',
  red_luminarias: 'Alumbrado público',
};

const BRECHA_METRIC = LENS_BY_ID.brecha_integral.metricas[0];
const SERVICIOS_METRIC = LENS_BY_ID.servicios_basicos.metricas[0];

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
    id: 'servicios',
    label: 'Mayor déficit de servicios',
    get: (v) => v.properties.deficit_servicios_pct,
    dir: 'desc',
    fmt: (v) => `${fmtNum(v.properties.deficit_servicios_pct, 1)} %`,
    color: (v) => metricColor(SERVICIOS_METRIC, v.properties.deficit_servicios_pct),
  },
  {
    id: 'tierra',
    label: 'Más km sin pavimentar',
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
    <div className="rounded-lg bg-[#0b0f14]/80 border border-slate-700/80 px-2.5 py-2 min-w-0">
      <div className="text-xs uppercase tracking-wide text-slate-300 leading-tight">{label}</div>
      <div className={`font-mono-num text-base font-semibold leading-tight mt-0.5 ${tone}`}>{value}</div>
      {sub && <div className="text-xs text-slate-300 leading-snug mt-0.5">{sub}</div>}
    </div>
  );
}

function Section({ icon, title, source, children }: { icon: React.ReactNode; title: string; source?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-800 bg-[#0b0f14]/60 p-2.5">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <span className="text-sky-400">{icon}</span>
          {title}
        </div>
        {source && <span className="px-1.5 py-px rounded bg-slate-800/90 text-xs font-mono-num text-slate-300">{source}</span>}
      </div>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

function Row({ k, v, tone }: { k: React.ReactNode; v: React.ReactNode; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[13px]">
      <span className="text-slate-300">{k}</span>
      <span className={`font-mono-num text-right ${tone ?? 'text-slate-100'}`}>{v}</span>
    </div>
  );
}

function CoverageBar({ label, pct, color }: { label: string; pct: number; color: string }) {
  const tone = pct >= 90 ? 'text-emerald-300' : pct >= 60 ? 'text-amber-300' : 'text-red-300';
  return (
    <div>
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="text-slate-200">{label}</span>
        <span className={`font-mono-num font-semibold ${tone}`}>{fmtNum(pct, 1)} %</span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-slate-800 overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.max(1.5, Math.min(100, pct))}%`, background: color }} />
      </div>
    </div>
  );
}

function brechaLabel(v: number): { text: string; tone: string } {
  if (v >= 40) return { text: 'Brecha alta', tone: 'text-red-300' };
  if (v >= 20) return { text: 'Brecha media', tone: 'text-amber-300' };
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
    let w = 0;
    const cob = { pct_agua: 0, pct_cloacas: 0, pct_gas: 0, pct_luminarias: 0 };
    for (const v of p.vecinales) {
      const x = v.properties;
      kmTierra += x.calles_km_tierra_ripio;
      cuadras += x.cuadras_tierra_relevadas;
      w += x.cuadras_total;
      for (const k of Object.keys(cob) as Array<keyof typeof cob>) cob[k] += x[k] * x.cuadras_total;
    }
    // City coverage = average of the vecinal coverage, weighted by number of blocks.
    for (const k of Object.keys(cob) as Array<keyof typeof cob>) cob[k] = w > 0 ? cob[k] / w : 0;
    const costo = cuadras * COSTO_CUADRA_PESOS;
    return { kmTierra, cuadras, costo, cob, pct: (costo / PRESUPUESTO_VIGENTE_PESOS) * 100 };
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
        const frac = sort.id === 'az' ? v.properties.indice_brecha / 80 : sort.dir === 'asc' ? 1 - num / maxV : num / maxV;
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
        className="absolute z-20 top-3 right-3 h-10 px-3 inline-flex items-center gap-2 rounded-lg bg-[#0e141e]/[0.97] border border-slate-700/85 text-[13px] font-medium text-slate-100 shadow-lg hover:bg-slate-800 [transform:translateZ(0)] [backface-visibility:hidden]"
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
        <button onClick={() => p.onSelect(null, false)} className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white">
          <ArrowLeft className="w-3.5 h-3.5" /> Volver al ranking
        </button>
      ) : (
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-emerald-400" />
          <div>
            <div className="text-sm font-semibold text-slate-100 leading-tight">Explorador de Río Cuarto</div>
            <div className="text-xs text-slate-300">Indicadores calculados desde las capas cargadas</div>
          </div>
        </div>
      )}
      <button onClick={() => p.onOpenChange(false)} className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800" aria-label="Contraer panel">
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );

  return (
    <aside
      className="absolute z-30 left-3 right-3 bottom-3 max-h-[55%] md:left-auto md:top-3 md:bottom-9 md:max-h-none md:w-[360px] flex flex-col rounded-xl bg-[#0e141e]/[0.97] border border-slate-700/80 shadow-2xl shadow-black/60 [transform:translateZ(0)] [backface-visibility:hidden]"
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
            <div className="rounded-lg border border-slate-700/80 bg-[#0b0f14]/60 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-100">
                  <span className="text-sky-400">
                    <Droplets className="w-3.5 h-3.5" />
                  </span>
                  Cobertura de servicios en la ciudad
                </div>
                <span className="px-1.5 py-px rounded bg-slate-800/90 text-xs font-mono-num text-slate-300">SIG Municipal</span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                {REDES.map((r) => (
                  <CoverageBar key={r.id} label={r.corto === 'Luz' ? 'Alumbrado' : r.corto} pct={kpis.cob[r.prop]} color={r.color} />
                ))}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">Promedio de las 63 vecinales ponderado por cantidad de cuadras.</p>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Kpi
                label="Calles sin pavimentar"
                value={p.summary ? `${fmtNum(p.summary.tramosSinPav)} tramos` : '—'}
                sub={`${fmtNum(kpis.kmTierra, 1)} km · ${p.summary ? fmtNum(p.summary.tramosTierra) : '—'} tierra + ${p.summary ? fmtNum(p.summary.tramosCordon) : '—'} cordón cuneta`}
                tone="text-orange-300"
              />
              <Kpi
                label="Comisarías y dependencias"
                value={p.summary ? fmtNum(p.summary.policia) : '—'}
                sub={p.summary ? `policiales · ${p.summary.bomberos} bomberos` : undefined}
                tone="text-indigo-300"
              />
              <Kpi
                label="Salud"
                value={p.summary ? fmtNum(p.summary.salud) : '—'}
                sub={p.summary ? `${fmtNum(p.summary.dispensarios)} dispensarios` : undefined}
                tone="text-teal-300"
              />
              <Kpi label="Escuelas" value={p.summary ? fmtNum(p.summary.escuelas) : '—'} sub="IDECOR" tone="text-blue-300" />
              <Kpi label="Espacios verdes" value={p.summary ? fmtNum(p.summary.verdes) : '—'} sub="polígonos oficiales" tone="text-emerald-300" />
              <Kpi label="Vecinales oficiales" value={fmtNum(p.vecinales.length)} sub="IDECOR" />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Kpi label="Reportes propios" value={fmtNum(p.reportes.length)} sub="Relevamiento local" tone="text-rose-300" />
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-2.5 py-2 min-w-0">
                <div className="text-xs uppercase tracking-wide text-amber-200">Pavimentar toda la tierra relevada</div>
                <div className="font-mono-num text-base font-semibold text-amber-200 leading-tight mt-0.5">{fmtPesosM(kpis.costo)}</div>
                <div className="text-xs text-amber-200/90 mt-0.5">{fmtNum(kpis.pct, 1)} % del presupuesto 2026</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-300 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar vecinal (nombre o código)…"
                  className="w-full bg-[#0b0f14] border border-slate-700 rounded-md pl-8 pr-7 py-1.5 text-[13px] text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500/70"
                  aria-label="Buscar vecinal"
                />
                {query && (
                  <button onClick={() => setQuery('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-300 hover:text-white" aria-label="Limpiar búsqueda">
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <select
                value={sortId}
                onChange={(e) => setSortId(e.target.value as SortId)}
                className="w-full bg-[#0b0f14] border border-slate-700 rounded-md px-2 py-1.5 text-[13px] text-slate-200 focus:outline-none focus:border-sky-500/70"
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
                      <span className="w-5 text-right text-xs font-mono-num text-slate-400">{i + 1}</span>
                      <span className="flex-1 min-w-0 text-[13px] text-slate-200 truncate group-hover:text-white">{v.properties.nombre}</span>
                      <span className="text-xs font-mono-num text-slate-300">{sort.fmt(v)}</span>
                    </div>
                    <div className="ml-7 mt-1 h-[3px] rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${frac * 100}%`, background: sort.color(v) }} />
                    </div>
                  </button>
                </li>
              ))}
              {ranking.length === 0 && <li className="text-[13px] text-slate-300 px-2 py-4 text-center">Ninguna vecinal coincide con “{query}”.</li>}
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
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-xs font-mono-num text-slate-300 shrink-0">cod. {x.codvec}</span>
        </div>
        <div className="mt-1 text-xs text-slate-300 leading-snug">
          <span className="font-mono-num text-slate-300">{fmtNum(x.area_km2, 2)} km²</span> · {x.zonificacion.replace(/\u0096/g, '–')}{' '}
          <span className="text-slate-300">(IDECOR)</span>
        </div>
      </div>

      <div className="rounded-lg border border-slate-800 bg-[#0b0f14]/60 p-2.5">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-semibold text-slate-200">Índice de Brecha Territorial</span>
          <span className={`text-xs font-semibold ${b.tone}`}>{b.text}</span>
        </div>
        <div className="flex items-end gap-2 mt-1.5">
          <span className="font-mono-num text-3xl font-semibold text-slate-50 leading-none">{fmtNum(x.indice_brecha, 1)}</span>
          <span className="text-[13px] text-slate-300 font-mono-num pb-0.5">/ 100 · puesto {rank} de {total}</span>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, x.indice_brecha)}%`, background: metricColor(BRECHA_METRIC, x.indice_brecha) }} />
        </div>
        <p className="mt-2 text-xs text-slate-300 leading-relaxed">
          Índice v2 con pesos fijos: <span className="text-slate-100 font-semibold">30 vial</span> (calles sin pavimentar),{' '}
          <span className="text-slate-100 font-semibold">40 servicios básicos</span> (12 agua, 12 cloacas, 8 gas, 8 luz),{' '}
          <span className="text-slate-100 font-semibold">12 salud</span>, <span className="text-slate-100 font-semibold">10 seguridad</span> y{' '}
          <span className="text-slate-100 font-semibold">8 espacio verde</span>. No incluye delito ni percepción.
        </p>
      </div>

      <Section icon={<Droplets className="w-3.5 h-3.5" />} title="Servicios Básicos (SIG Municipal)" source="SIG Municipal">
        <div className="space-y-2.5">
          {REDES.map((r) => (
            <CoverageBar key={r.id} label={SERVICIO_NOMBRE[r.id]} pct={x[r.prop]} color={r.color} />
          ))}
        </div>
        <div className="mt-2.5 flex items-baseline justify-between rounded-md bg-slate-800/60 border border-slate-700/80 px-2.5 py-2">
          <span className="text-[13px] font-semibold text-slate-100">Déficit promedio de servicios</span>
          <span className={`font-mono-num text-base font-semibold ${x.deficit_servicios_pct >= 30 ? 'text-red-300' : x.deficit_servicios_pct >= 15 ? 'text-amber-300' : 'text-emerald-300'}`}>
            {fmtNum(x.deficit_servicios_pct, 1)} %
          </span>
        </div>
      </Section>

      <Section icon={<Route className="w-3.5 h-3.5" />} title="Red vial" source="SIG Municipal + IDECOR">
        <Row k="Km totales" v={fmtKm(x.calles_km_total)} />
        <Row
          k={
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full" style={{ background: SURFACE_COLORS.pavimento }} /> Pavimento
            </span>
          }
          v={`${fmtKm(x.calles_km_pavimentado)} · ${fmtNum(x.pct_pavimentado, 1)} %`}
        />
        <Row
          k={
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full" style={{ background: SURFACE_COLORS.cordon_cuneta }} /> Cordón cuneta
            </span>
          }
          v={fmtKm(x.calles_km_cordon_cuneta)}
          tone="text-yellow-300"
        />
        <Row
          k={
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-1 rounded-full" style={{ background: SURFACE_COLORS.tierra_sin_cordon }} /> Tierra sin cordón
            </span>
          }
          v={fmtKm(Math.max(0, x.calles_km_tierra_ripio - x.calles_km_cordon_cuneta))}
          tone="text-orange-300"
        />
        <Row k="Cuadras sin pavimentar" v={fmtNum(x.cuadras_tierra_relevadas)} tone="text-amber-300" />
        <Row k="Km sin relevar" v={fmtKm(x.calles_km_sin_dato)} tone="text-slate-300" />
        <div className="mt-2 rounded-md bg-amber-500/10 border border-amber-500/30 p-2.5">
          <div className="text-xs uppercase tracking-wide text-amber-200">Estimación de obra de pavimentación</div>
          <div className="font-mono-num text-lg font-semibold text-amber-100 leading-tight">{fmtPesosM(costo)}</div>
          <div className="text-xs text-amber-100/90 leading-relaxed mt-0.5">
            {fmtNum(x.cuadras_tierra_relevadas)} cuadras × {fmtPesosM(COSTO_CUADRA_PESOS)} (supuesto) ={' '}
            <span className="font-mono-num">{fmtNum(pctPres, 2)} %</span> del presupuesto vigente 2026.{' '}
            <button className="underline underline-offset-2 hover:text-white" onClick={() => (window.location.hash = '#/presupuesto')}>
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

      <Section icon={<ShieldAlert className="w-3.5 h-3.5" />} title="Seguridad" source="Policía de Córdoba">
        <Row k="Comisarías y bomberos en la vecinal" v={fmtNum(x.comisarias_cant)} />
        <Row k="Distancia a comisaría más cercana" v={fmtKm(x.dist_comisaria_km)} />
      </Section>

      <Section icon={<Landmark className="w-3.5 h-3.5" />} title="Relevamiento propio en esta vecinal" source="Local">
        {reportes.length === 0 ? (
          <p className="text-xs text-slate-300 leading-relaxed">Sin reportes cargados en esta vecinal.</p>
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
                  <span className="block text-[13px] text-slate-200 truncate">{r.titulo}</span>
                  <span className="block text-xs text-slate-300">
                    {CATEGORIA_BY_ID[r.categoria].label} · {r.severidad} · {fmtFecha(r.fecha)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
        <button
          onClick={onAddHere}
          className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md text-[13px] font-semibold bg-sky-500/15 border border-sky-400/40 text-sky-200 hover:bg-sky-500/25 transition-colors"
        >
          <MapPinPlus className="w-3.5 h-3.5" /> + Cargar problema aquí
        </button>
      </Section>
    </>
  );
}
