import { Database } from 'lucide-react';
import type { CategoriaRelevamiento, MapaLensId } from '../types/mapa';
import { CATEGORIAS, LENS_BY_ID, NO_DATA_COLOR, formatMetric, type MetricDef } from './lenses';
import { fmtNum } from './format';

interface Props {
  lens: MapaLensId;
  metric: MetricDef | null;
  counts: Record<CategoriaRelevamiento, number>;
  style?: React.CSSProperties;
}

function gradient(m: MetricDef): string {
  const lo = m.stops[0][0];
  const hi = m.stops[m.stops.length - 1][0];
  return `linear-gradient(to right, ${m.stops.map(([v, c]) => `${c} ${(((v - lo) / (hi - lo)) * 100).toFixed(1)}%`).join(', ')})`;
}

export default function Legend({ lens, metric, counts, style }: Props) {
  const def = LENS_BY_ID[lens];
  const lo = metric?.stops[0][0] ?? 0;
  const hi = metric?.stops[metric.stops.length - 1][0] ?? 0;
  const mid = (lo + hi) / 2;

  return (
    <div
      className="absolute z-20 bottom-3 w-[216px] rounded-xl bg-[#0d1219]/90 backdrop-blur-md border border-slate-700/70 shadow-xl shadow-black/40 px-3 py-2.5 pointer-events-none"
      style={style}
      aria-label="Leyenda"
    >
      <div className="text-[11px] font-semibold text-slate-100 leading-snug">{metric ? metric.label : def.nombre}</div>

      {metric ? (
        <>
          <div className="mt-2 h-2.5 rounded-sm border border-white/10" style={{ background: gradient(metric) }} />
          <div className="mt-1 flex justify-between text-[10px] font-mono-num text-slate-400">
            <span>{formatMetric(metric, lo)}</span>
            <span>{formatMetric(metric, mid)}</span>
            <span>
              {metric.topeLegend ? '≥ ' : ''}
              {formatMetric(metric, hi)}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
            <span>{metric.sentido === 'mayor_peor' ? 'Más oscuro/rojo = mayor brecha' : 'Más claro = más verde'}</span>
          </div>
          {metric.prop === 'pct_tierra_relevado' && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-400">
              <span className="w-3 h-2.5 rounded-sm" style={{ background: NO_DATA_COLOR }} /> Sin dato (red vial no relevada)
            </div>
          )}
        </>
      ) : (
        <div className="mt-1.5 space-y-1">
          {CATEGORIAS.map((c) => (
            <div key={c.id} className="flex items-center gap-2 text-[10.5px] text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full ring-1 ring-white/70" style={{ background: c.color }} />
              <span className="flex-1 truncate">{c.label}</span>
              <span className="font-mono-num text-slate-500">{fmtNum(counts[c.id])}</span>
            </div>
          ))}
          <div className="text-[10px] text-slate-500 pt-0.5">Tamaño del punto = severidad</div>
        </div>
      )}

      <div className="mt-2 pt-2 border-t border-slate-800 flex items-center gap-1.5 text-[10px] text-slate-500">
        <Database className="w-3 h-3" /> Fuente: <span className="font-mono-num text-slate-300">{def.fuente}</span>
      </div>
    </div>
  );
}
