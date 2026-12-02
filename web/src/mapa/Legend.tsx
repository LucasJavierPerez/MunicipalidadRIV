import { Database } from 'lucide-react';
import type { CategoriaRelevamiento, GranularidadMapa, MapaLensId, PerfilUrbano } from '../types/mapa';
import { CATEGORIAS, LENS_BY_ID, NO_DATA_COLOR, PERFILES, PERFIL_COLORS, REDES, SURFACE_COLORS, formatMetric, type MetricDef, type OverlayId } from './lenses';
import { fmtNum } from './format';

interface Props {
  lens: MapaLensId;
  metric: MetricDef | null;
  counts: Record<CategoriaRelevamiento, number>;
  layers: Record<OverlayId, boolean>;
  style?: React.CSSProperties;
  granularity?: GranularidadMapa;
  /** Lens metric translated to microsector level (null when the lens has no microsector counterpart). */
  microMetric?: MetricDef | null;
  /** Microsectores are colored by urban profile (user toggle or lens fallback). */
  microByPerfil?: boolean;
  /** True when the profile coloring is forced because the active lens has no microsector metric. */
  microFallback?: boolean;
  perfilCounts?: Record<PerfilUrbano, number>;
  perfilFilter?: PerfilUrbano | null;
}

function gradient(m: MetricDef): string {
  const lo = m.stops[0][0];
  const hi = m.stops[m.stops.length - 1][0];
  return `linear-gradient(to right, ${m.stops.map(([v, c]) => `${c} ${(((v - lo) / (hi - lo)) * 100).toFixed(1)}%`).join(', ')})`;
}

function LineKey({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2 text-xs text-slate-200">
      <span className="w-5 h-1 rounded-full shrink-0" style={{ background: color }} />
      <span className="flex-1">{label}</span>
    </div>
  );
}

export default function Legend({
  lens,
  metric: lensMetric,
  counts,
  layers,
  style,
  granularity = 'vecinales',
  microMetric = null,
  microByPerfil = false,
  microFallback = false,
  perfilCounts,
  perfilFilter = null,
}: Props) {
  const def = LENS_BY_ID[lens];
  const micro = granularity === 'microsectores';
  // Profile palette replaces the ramp only when the lens actually paints a choropleth.
  const perfilMode = micro && lensMetric !== null && microByPerfil;
  const metric = micro ? (perfilMode ? null : microMetric) : lensMetric;
  const lo = metric?.stops[0][0] ?? 0;
  const hi = metric?.stops[metric.stops.length - 1][0] ?? 0;
  const mid = (lo + hi) / 2;
  const redesOn = REDES.filter((r) => layers[r.id]);

  return (
    <div
      className="absolute z-20 bottom-3 w-[250px] max-h-[55%] overflow-y-auto rounded-xl bg-[#0e141e]/[0.97] border border-slate-700/85 shadow-xl shadow-black/50 px-3.5 py-3 pointer-events-none [transform:translateZ(0)] [backface-visibility:hidden]"
      style={style}
      aria-label="Leyenda"
    >
      <div className="text-[13px] font-semibold text-slate-50 leading-snug">
        {perfilMode ? 'Perfil Urbano del microsector' : metric ? metric.label : def.nombre}
      </div>

      {perfilMode ? (
        <div className="mt-2 space-y-1">
          {PERFILES.map((p) => {
            const dim = perfilFilter !== null && perfilFilter !== p;
            return (
              <div key={p} className={`flex items-center gap-2 text-xs text-slate-200 ${dim ? 'opacity-40' : ''}`}>
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: PERFIL_COLORS[p] }} />
                <span className="flex-1 truncate">{p}</span>
                {perfilCounts && <span className="font-mono-num text-slate-300">{fmtNum(perfilCounts[p])}</span>}
              </div>
            );
          })}
          {microFallback && (
            <div className="pt-1 text-xs text-amber-200 leading-snug">
              «{def.nombre}» no existe a nivel microsector: se colorea por Perfil Urbano.
            </div>
          )}
        </div>
      ) : metric ? (
        <>
          <div className="mt-2 h-3 rounded-sm border border-white/10" style={{ background: gradient(metric) }} />
          <div className="mt-1 flex justify-between text-xs font-mono-num text-slate-200">
            <span>{formatMetric(metric, lo)}</span>
            <span>{formatMetric(metric, mid)}</span>
            <span>
              {metric.topeLegend ? '≥ ' : ''}
              {formatMetric(metric, hi)}
            </span>
          </div>
          <div className="mt-1.5 text-xs text-slate-300 leading-snug">
            {metric.leyenda ?? (metric.sentido === 'mayor_peor' ? 'Más oscuro/rojo = mayor brecha' : 'Más claro = más verde')}
          </div>
          {metric.prop === 'pct_tierra_relevado' && (
            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-300">
              <span className="w-3 h-2.5 rounded-sm" style={{ background: NO_DATA_COLOR }} /> Sin dato (red vial no relevada)
            </div>
          )}
        </>
      ) : (
        <div className="mt-1.5 space-y-1">
          {CATEGORIAS.map((c) => (
            <div key={c.id} className="flex items-center gap-2 text-xs text-slate-200">
              <span className="w-2.5 h-2.5 rounded-full ring-1 ring-white/70" style={{ background: c.color }} />
              <span className="flex-1 truncate">{c.label}</span>
              <span className="font-mono-num text-slate-300">{fmtNum(counts[c.id])}</span>
            </div>
          ))}
          <div className="text-xs text-slate-300 pt-0.5">Tamaño del punto = severidad</div>
        </div>
      )}

      {lens === 'estado_vial' && (
        <div className="mt-2.5 pt-2 border-t border-slate-700/70 space-y-1">
          <LineKey color={SURFACE_COLORS.tierra_sin_cordon} label="Tierra sin cordón (1.903 tramos)" />
          <LineKey color={SURFACE_COLORS.cordon_cuneta} label="Cordón cuneta sin pavimento (567)" />
          <LineKey color={SURFACE_COLORS.pavimento} label="Pavimentada (3.400 tramos)" />
        </div>
      )}

      {redesOn.length > 0 && (
        <div className="mt-2.5 pt-2 border-t border-slate-700/70 space-y-1">
          <div className="text-xs font-semibold text-slate-100">Redes oficiales activas</div>
          {redesOn.map((r) => (
            <LineKey key={r.id} color={r.color} label={r.label} />
          ))}
        </div>
      )}

      {lens === 'seguridad_cobertura' && (
        <div className="mt-2.5 pt-2 border-t border-slate-700/70 space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-200">
            <span className="w-2.5 h-2.5 rounded-full ring-1 ring-white/80 bg-indigo-400" /> Comisaría / dependencia policial (9)
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-200">
            <span className="w-2.5 h-2.5 rounded-full ring-1 ring-white/80 bg-orange-500" /> Bomberos voluntarios (2)
          </div>
        </div>
      )}

      {micro && (
        <div className="mt-2.5 pt-2 border-t border-slate-700/70 text-xs text-slate-300 leading-snug">
          185 microsectores (3.188 manzanas oficiales IDECOR)
        </div>
      )}

      <div className="mt-2.5 pt-2 border-t border-slate-700/70 flex items-center gap-1.5 text-xs text-slate-300">
        <Database className="w-3.5 h-3.5 shrink-0" /> Fuente: <span className="font-mono-num text-slate-100">{def.fuente}</span>
      </div>
    </div>
  );
}
