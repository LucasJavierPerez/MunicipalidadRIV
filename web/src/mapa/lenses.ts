import type { ExpressionSpecification } from 'maplibre-gl';
import type { CategoriaRelevamiento, MapaLensId, MicrosectorProps, PerfilUrbano, SeveridadRelevamiento, VecinalProps } from '../types/mapa';
import { fmtNum } from './format';

/* ------------------------------------------------------------ constants */

/** Supuesto de costo de pavimentación por cuadra (ARS). Conecta el mapa con el módulo de Presupuesto. */
export const COSTO_CUADRA_PESOS = 85_000_000;
/** Agua + cloacas por cuadra cuando faltan ambas redes (ARS). Se reparte 50/50 entre ambas al itemizar. */
export const COSTO_AGUA_CLOACAS_CUADRA_PESOS = 26_000_000;
/** Alumbrado LED por cuadra (ARS). */
export const COSTO_LED_CUADRA_PESOS = 5_500_000;
/** Presupuesto bruto vigente 2026 (simulador_base.presupuesto_bruto_vigente en presupuesto_web.json). */
export const PRESUPUESTO_VIGENTE_PESOS = 236_828_802_935.78;

export const RIO_CUARTO_CENTER: [number, number] = [-64.3499, -33.1232];
export const RIO_CUARTO_ZOOM = 12.5;
export const RIO_CUARTO_MAX_BOUNDS: [[number, number], [number, number]] = [
  [-64.62, -33.28],
  [-64.08, -32.97],
];

export const GEO_BASE = './data/mapa/';
export const GEO_FILES = {
  vecinales: 'vecinales_indicadores.geojson',
  callesTierra: 'calles_sin_pavimentar.geojson',
  callesPav: 'calles_pavimentadas_y_principales.geojson',
  salud: 'salud_y_dispensarios.geojson',
  cobertura: 'dispensarios_cobertura.geojson',
  escuelas: 'escuelas.geojson',
  seguridad: 'seguridad_comisarias_bomberos.geojson',
  verdes: 'espacios_verdes.geojson',
  agua: 'cursos_agua.geojson',
  redesBounds: 'redes_bounds.json',
  microsectores: 'microsectores.geojson',
} as const;

/** Official utility network rasters (SIG Municipal / EMOS). Georeferenced with redes_bounds.json. */
export type RedId = 'red_agua' | 'red_cloacas' | 'red_gas' | 'red_luminarias';

export interface RedDef {
  id: RedId;
  label: string;
  /** Short name used in pills and bars. */
  corto: string;
  file: string;
  color: string;
  /** Property name in calles_sin_pavimentar.geojson (boolean flag per block). */
  flag: 'agua' | 'cloacas' | 'gas' | 'luz';
  /** Property name in vecinales_indicadores.geojson (coverage %). */
  prop: 'pct_agua' | 'pct_cloacas' | 'pct_gas' | 'pct_luminarias';
}

export const REDES: RedDef[] = [
  { id: 'red_agua', label: 'Agua potable (EMOS)', corto: 'Agua', file: 'red_agua.png', color: '#22d3ee', flag: 'agua', prop: 'pct_agua' },
  { id: 'red_cloacas', label: 'Cloacas (EMOS)', corto: 'Cloacas', file: 'red_cloacas.png', color: '#a78bfa', flag: 'cloacas', prop: 'pct_cloacas' },
  { id: 'red_gas', label: 'Gas natural', corto: 'Gas', file: 'red_gas.png', color: '#facc15', flag: 'gas', prop: 'pct_gas' },
  { id: 'red_luminarias', label: 'Alumbrado público (luminarias)', corto: 'Luz', file: 'red_luminarias.png', color: '#fb923c', flag: 'luz', prop: 'pct_luminarias' },
];

export const REDES_IDS: RedId[] = REDES.map((r) => r.id);

/** Colors of the two kinds of unpaved block (SIG Municipal). */
export const SURFACE_COLORS = {
  tierra_sin_cordon: '#f97316',
  cordon_cuneta: '#eab308',
  pavimento: '#94a3b8',
} as const;

/* ------------------------------------------------------------- overlays */

export type OverlayId =
  | 'calles_tierra'
  | 'calles_principales'
  | 'salud'
  | 'cobertura'
  | 'escuelas'
  | 'seguridad'
  | 'verdes'
  | 'agua'
  | RedId
  | 'relevamiento';

export interface OverlayDef {
  id: OverlayId;
  label: string;
  color: string;
  shape: 'line' | 'dot' | 'area';
  /** Overlays in the 'redes' group are rendered under "Redes Oficiales (SIG Municipal)" in the dock. */
  group?: 'redes';
}

export const OVERLAYS: OverlayDef[] = [
  { id: 'calles_tierra', label: 'Calles sin pavimentar (2.470 tramos)', color: SURFACE_COLORS.tierra_sin_cordon, shape: 'line' },
  { id: 'calles_principales', label: 'Calles pavimentadas (3.400 tramos)', color: '#94a3b8', shape: 'line' },
  { id: 'salud', label: 'Dispensarios y centros de salud', color: '#2dd4bf', shape: 'dot' },
  { id: 'cobertura', label: 'Cobertura de dispensarios', color: '#2dd4bf', shape: 'area' },
  { id: 'escuelas', label: 'Escuelas', color: '#60a5fa', shape: 'dot' },
  { id: 'seguridad', label: 'Comisarías y bomberos', color: '#818cf8', shape: 'dot' },
  { id: 'verdes', label: 'Espacios verdes', color: '#34d399', shape: 'area' },
  { id: 'agua', label: 'Río Cuarto y cursos de agua', color: '#38bdf8', shape: 'line' },
  { id: 'relevamiento', label: 'Relevamiento propio', color: '#f87171', shape: 'dot' },
  ...REDES.map((r): OverlayDef => ({ id: r.id, label: r.label, color: r.color, shape: 'line', group: 'redes' })),
];

/* ---------------------------------------------------------------- lenses */

export type ColorStop = [number, string];

export interface MetricDef {
  id: string;
  label: string;
  prop: keyof VecinalProps;
  stops: ColorStop[];
  unidad: string;
  decimales: number;
  /** "mayor_peor": value up = bigger gap. "mayor_mejor": value up = better. */
  sentido: 'mayor_peor' | 'mayor_mejor';
  /** Last stop is a cap: values above it share the final color. */
  topeLegend?: boolean;
  /** Reading hint shown under the legend gradient. */
  leyenda?: string;
}

export interface LensDef {
  id: MapaLensId;
  nombre: string;
  descripcion: string;
  fuente: string;
  overlays: OverlayId[];
  metricas: MetricDef[];
}

export const NO_DATA_COLOR = '#475569';

/** Low coverage = red, full coverage = teal. */
const COVERAGE_RAMP: ColorStop[] = [
  [0, '#b91c1c'],
  [40, '#ea580c'],
  [70, '#eab308'],
  [90, '#65a30d'],
  [100, '#0d9488'],
];

const RAMP_GAP = (max: number): ColorStop[] => [
  [0, '#0d9488'],
  [max * 0.25, '#65a30d'],
  [max * 0.5, '#eab308'],
  [max * 0.75, '#ea580c'],
  [max, '#b91c1c'],
];

export const LENSES: LensDef[] = [
  {
    id: 'brecha_integral',
    nombre: 'Brecha Territorial',
    descripcion:
      'Índice 0–100 con pesos: 30 vial, 40 servicios básicos (agua, cloacas, gas, luz), 12 salud, 10 seguridad y 8 espacio verde.',
    fuente: 'SIG Municipal + IDECOR',
    overlays: ['agua'],
    metricas: [
      {
        id: 'brecha',
        label: 'Índice de brecha',
        prop: 'indice_brecha',
        stops: RAMP_GAP(75),
        unidad: 'pts',
        decimales: 1,
        sentido: 'mayor_peor',
      },
    ],
  },
  {
    id: 'servicios_basicos',
    nombre: 'Agua, Cloacas, Gas y Luz',
    descripcion:
      'Déficit promedio de servicios por vecinal (0–100 %) y redes oficiales de agua, cloacas, gas y alumbrado público superpuestas al mapa.',
    fuente: 'SIG Municipal',
    overlays: [...REDES_IDS],
    metricas: [
      {
        id: 'deficit',
        label: 'Déficit de servicios',
        prop: 'deficit_servicios_pct',
        stops: RAMP_GAP(60),
        unidad: '%',
        decimales: 1,
        sentido: 'mayor_peor',
        topeLegend: true,
        leyenda: 'Rojo oscuro = mayor déficit promedio de agua, cloacas, gas y luz',
      },
      ...REDES.map(
        (r): MetricDef => ({
          id: r.id,
          label: `Cobertura de ${r.corto.toLowerCase()}`,
          prop: r.prop,
          stops: COVERAGE_RAMP,
          unidad: '%',
          decimales: 1,
          sentido: 'mayor_mejor',
          leyenda: 'Rojo = poca cobertura · turquesa = cobertura total',
        }),
      ),
    ],
  },
  {
    id: 'estado_vial',
    nombre: 'Calles de Tierra y Pavimento',
    descripcion:
      '2.470 tramos sin pavimentar (1.903 tierra sin cordón, 567 con cordón cuneta) sobre 3.400 tramos pavimentados. Clic en una calle para ver sus servicios.',
    fuente: 'SIG Municipal + IDECOR',
    overlays: ['calles_tierra', 'calles_principales'],
    metricas: [
      {
        id: 'km',
        label: 'Km sin pavimentar',
        prop: 'calles_km_tierra_ripio',
        stops: [
          [0, '#334155'],
          [1, '#fcd34d'],
          [3, '#f59e0b'],
          [6, '#ea580c'],
          [13, '#991b1b'],
        ],
        unidad: 'km',
        decimales: 1,
        sentido: 'mayor_peor',
      },
      {
        id: 'pct',
        label: '% de tierra (relevado)',
        prop: 'pct_tierra_relevado',
        stops: [
          [0, '#334155'],
          [10, '#fcd34d'],
          [30, '#f59e0b'],
          [60, '#ea580c'],
          [100, '#991b1b'],
        ],
        unidad: '%',
        decimales: 0,
        sentido: 'mayor_peor',
      },
    ],
  },
  {
    id: 'servicios_salud',
    nombre: 'Salud y Educación',
    descripcion: 'Distancia al dispensario más cercano, cobertura oficial, centros de salud y escuelas.',
    fuente: 'Oficial IDECOR',
    overlays: ['cobertura', 'salud', 'escuelas'],
    metricas: [
      {
        id: 'dist_disp',
        label: 'Distancia a dispensario',
        prop: 'dist_dispensario_km',
        stops: RAMP_GAP(3.2),
        unidad: 'km',
        decimales: 2,
        sentido: 'mayor_peor',
      },
    ],
  },
  {
    id: 'seguridad_cobertura',
    nombre: 'Seguridad y Comisarías',
    descripcion:
      'Distancia a la comisaría más cercana, las 9 comisarías y dependencias policiales, bomberos y reportes de delincuencia cargados.',
    fuente: 'Policía de Córdoba + OSM',
    overlays: ['seguridad', 'relevamiento'],
    metricas: [
      {
        id: 'dist_com',
        label: 'Distancia a comisaría',
        prop: 'dist_comisaria_km',
        stops: RAMP_GAP(5),
        unidad: 'km',
        decimales: 2,
        sentido: 'mayor_peor',
      },
    ],
  },
  {
    id: 'espacios_verdes',
    nombre: 'Espacios Verdes y Suelo',
    descripcion: 'Porcentaje de superficie de la vecinal ocupado por los 514 espacios verdes oficiales.',
    fuente: 'Oficial IDECOR',
    overlays: ['verdes'],
    metricas: [
      {
        id: 'verde_pct',
        label: '% de espacio verde',
        prop: 'espacios_verdes_pct',
        stops: [
          [0, '#334155'],
          [1, '#14532d'],
          [3, '#16a34a'],
          [8, '#4ade80'],
          [20, '#bbf7d0'],
        ],
        unidad: '%',
        decimales: 1,
        sentido: 'mayor_mejor',
        topeLegend: true,
      },
    ],
  },
  {
    id: 'relevamiento_propio',
    nombre: 'Relevamiento: Delincuencia, Baches y Servicios',
    descripcion: 'Capa editable: cargá problemas con pin sobre el mapa. Empieza vacía, sin datos oficiales inventados.',
    fuente: 'Editable / Local',
    overlays: ['relevamiento'],
    metricas: [],
  },
];

export const LENS_BY_ID: Record<MapaLensId, LensDef> = Object.fromEntries(LENSES.map((l) => [l.id, l])) as Record<
  MapaLensId,
  LensDef
>;

export function formatMetric(m: MetricDef, v: number | null | undefined): string {
  if (v === null || v === undefined) return 'Sin dato';
  return `${fmtNum(v, m.decimales)} ${m.unidad}`;
}

/** MapLibre `fill-color` expression for a metric (null values get NO_DATA_COLOR). */
export function fillColorExpression(m: MetricDef): ExpressionSpecification {
  const interp: unknown[] = ['interpolate', ['linear'], ['to-number', ['get', m.prop]]];
  for (const [v, c] of m.stops) interp.push(v, c);
  return [
    'case',
    ['==', ['get', m.prop], null],
    NO_DATA_COLOR,
    interp,
  ] as unknown as ExpressionSpecification;
}

export function metricColor(m: MetricDef, v: number | null | undefined): string {
  if (v === null || v === undefined) return NO_DATA_COLOR;
  const s = m.stops;
  if (v <= s[0][0]) return s[0][1];
  if (v >= s[s.length - 1][0]) return s[s.length - 1][1];
  for (let i = 1; i < s.length; i++) {
    if (v <= s[i][0]) return s[i][1];
  }
  return s[s.length - 1][1];
}

/* ----------------------------------------------------------- microsectores */

/** Urban profiles in display order (most to least critical). */
export const PERFILES: PerfilUrbano[] = [
  'Déficit Integral',
  'Déficit Vial',
  'Déficit Sanitario',
  'Déficit Gas / Luz',
  'En Consolidación',
  'Consolidado',
];

export const PERFIL_COLORS: Record<PerfilUrbano, string> = {
  'Déficit Integral': '#ef4444',
  'Déficit Sanitario': '#f97316',
  'Déficit Vial': '#f59e0b',
  'Déficit Gas / Luz': '#eab308',
  'En Consolidación': '#38bdf8',
  Consolidado: '#10b981',
};

/** MapLibre `fill-color` expression keyed by the `perfil` property of a microsector. */
export function perfilColorExpression(): ExpressionSpecification {
  const e: unknown[] = ['match', ['get', 'perfil']];
  for (const p of PERFILES) e.push(p, PERFIL_COLORS[p]);
  e.push(NO_DATA_COLOR);
  return e as unknown as ExpressionSpecification;
}

/** Metric properties that also exist on every microsector feature. */
const MICRO_PROPS: ReadonlySet<string> = new Set<keyof MicrosectorProps & keyof VecinalProps>([
  'indice_brecha',
  'deficit_servicios_pct',
  'pct_agua',
  'pct_cloacas',
  'pct_gas',
  'pct_luminarias',
  'pct_tierra_total',
  'dist_dispensario_km',
  'dist_comisaria_km',
]);

/**
 * Equivalent of a vecinal metric at microsector level. Road metrics (km / % of relevada tierra) map to
 * `pct_tierra_total`. Returns null when the lens has no microsector counterpart (e.g. green space),
 * so the caller can fall back to coloring by urban profile.
 */
export function microMetricFor(m: MetricDef): MetricDef | null {
  if (MICRO_PROPS.has(m.prop)) return m;
  if (m.prop === 'pct_tierra_relevado' || m.prop === 'calles_km_tierra_ripio') {
    return {
      id: 'micro_tierra',
      label: '% sin pavimentar',
      prop: 'pct_tierra_total',
      stops: [
        [0, '#334155'],
        [10, '#fcd34d'],
        [30, '#f59e0b'],
        [60, '#ea580c'],
        [100, '#991b1b'],
      ],
      unidad: '%',
      decimales: 1,
      sentido: 'mayor_peor',
    };
  }
  return null;
}

/* ------------------------------------------------------------ categories */

export interface CategoriaDef {
  id: CategoriaRelevamiento;
  label: string;
  color: string;
}

export const CATEGORIAS: CategoriaDef[] = [
  { id: 'delincuencia', label: 'Delincuencia', color: '#ef4444' },
  { id: 'calle_deteriorada', label: 'Calle deteriorada / baches', color: '#f59e0b' },
  { id: 'falta_agua_cloacas', label: 'Falta de agua / cloacas', color: '#38bdf8' },
  { id: 'falta_gas_alumbrado', label: 'Falta de gas / alumbrado', color: '#a78bfa' },
  { id: 'basural_higiene', label: 'Basural / higiene', color: '#a3e635' },
  { id: 'otro', label: 'Otro', color: '#cbd5e1' },
];

export const CATEGORIA_BY_ID = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c])) as Record<
  CategoriaRelevamiento,
  CategoriaDef
>;

export const SEVERIDADES: { id: SeveridadRelevamiento; label: string }[] = [
  { id: 'alta', label: 'Alta' },
  { id: 'media', label: 'Media' },
  { id: 'baja', label: 'Baja' },
];

export const FUENTES_SUGERIDAS = ['Relevamiento vecinal', 'Nota periodística', 'Inspección propia', 'Denuncia / reclamo formal'];

export const FUENTE_EJEMPLO = 'Ejemplo ilustrativo (editable)';

/** MapLibre `circle-color` expression keyed by report category. */
export function categoriaColorExpression(): ExpressionSpecification {
  const e: unknown[] = ['match', ['get', 'categoria']];
  for (const c of CATEGORIAS) e.push(c.id, c.color);
  e.push('#cbd5e1');
  return e as unknown as ExpressionSpecification;
}
