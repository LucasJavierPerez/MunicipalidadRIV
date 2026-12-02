import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import { AlertTriangle, Loader2, LocateFixed, Minus, Plus, Crosshair, X } from 'lucide-react';
import type { CategoriaRelevamiento, GranularidadMapa, MapaLensId, PerfilUrbano, ReporteTerritorial } from '../types/mapa';
import {
  CATEGORIAS,
  GEO_BASE,
  GEO_FILES,
  LENS_BY_ID,
  OVERLAYS,
  REDES,
  RIO_CUARTO_CENTER,
  RIO_CUARTO_MAX_BOUNDS,
  RIO_CUARTO_ZOOM,
  SURFACE_COLORS,
  PERFIL_COLORS,
  PERFILES,
  categoriaColorExpression,
  fillColorExpression,
  microMetricFor,
  perfilColorExpression,
  type MetricDef,
  type OverlayId,
} from './lenses';
import { BASEMAPS, BASEMAP_BY_ID, type BasemapId } from './basemaps';
import {
  fetchGeoJSON,
  fetchJSON,
  geometryBBox,
  type BBox,
  type MicroCollection,
  type MicroFeature,
  type RedesBounds,
  type VecinalCollection,
  type VecinalFeature,
} from './geoUtils';
import { reportesToGeoJSON, useRelevamiento } from './relevamientoStore';
import { esc, fmtNum } from './format';
import LensDock from './LensDock';
import VecinalInspector, { type CitySummary } from './VecinalInspector';
import Legend from './Legend';
import { ReporteDetalle, ReporteModal } from './ReporteModal';

/* ------------------------------------------------------------------ data */

interface GeoData {
  vecinales: VecinalCollection;
  microsectores: MicroCollection;
  callesTierra: FeatureCollection;
  callesPav: FeatureCollection;
  salud: FeatureCollection;
  cobertura: FeatureCollection;
  escuelas: FeatureCollection;
  seguridad: FeatureCollection;
  verdes: FeatureCollection;
  agua: FeatureCollection;
  redesBounds: RedesBounds;
}

/**
 * The official file contains 9 separate polygons that share id "vec-99" and name "S/D" (sin dato).
 * MapLibre feature-state and React keys need unique ids, so we suffix the duplicates in memory.
 */
function normalizeVecinales(fc: VecinalCollection): void {
  const seen = new Map<string, number>();
  for (const f of fc.features) {
    const p = f.properties;
    const n = (seen.get(p.id) ?? 0) + 1;
    seen.set(p.id, n);
    if (n > 1) p.id = `${p.id}-${n}`;
  }
  let sd = 0;
  for (const f of fc.features) {
    if (f.properties.nombre.trim().toUpperCase() === 'S/D') f.properties.nombre = `Sin denominación oficial (sector ${++sd})`;
  }
}

/** Short label for map symbols: drops the judicial-unit / delegation suffix of long official names. */
function normalizeSeguridad(fc: FeatureCollection): void {
  for (const f of fc.features) {
    const n = String(f.properties?.nombre ?? '');
    if (f.properties) f.properties.etiqueta = n.split(' / ')[0].split(' — ')[0];
  }
}

async function loadAll(): Promise<GeoData> {
  const f = GEO_FILES;
  const [vecinales, microsectores, callesTierra, callesPav, salud, cobertura, escuelas, seguridad, verdes, agua, redesBounds] = await Promise.all([
    fetchGeoJSON<VecinalCollection>(`${GEO_BASE}${f.vecinales}`),
    fetchGeoJSON<MicroCollection>(`${GEO_BASE}${f.microsectores}`),
    fetchGeoJSON(`${GEO_BASE}${f.callesTierra}`),
    fetchGeoJSON(`${GEO_BASE}${f.callesPav}`),
    fetchGeoJSON(`${GEO_BASE}${f.salud}`),
    fetchGeoJSON(`${GEO_BASE}${f.cobertura}`),
    fetchGeoJSON(`${GEO_BASE}${f.escuelas}`),
    fetchGeoJSON(`${GEO_BASE}${f.seguridad}`),
    fetchGeoJSON(`${GEO_BASE}${f.verdes}`),
    fetchGeoJSON(`${GEO_BASE}${f.agua}`),
    fetchJSON<RedesBounds>(`${GEO_BASE}${f.redesBounds}`),
  ]);
  normalizeVecinales(vecinales);
  normalizeSeguridad(seguridad);
  return { vecinales, microsectores, callesTierra, callesPav, salud, cobertura, escuelas, seguridad, verdes, agua, redesBounds };
}

/* ------------------------------------------------------- map layer setup */

const ex = (x: unknown) => x as ExpressionSpecification;
const GLYPHS = 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf';
const FONT = ['Noto Sans Regular'];

/** MapLibre layer ids that belong to each independent overlay toggle. */
const LAYER_GROUPS: Record<OverlayId, string[]> = {
  calles_tierra: ['calles-tierra-casing', 'calles-tierra'],
  calles_principales: ['calles-pav-minor', 'calles-pav-major'],
  salud: ['salud-circle', 'salud-label'],
  cobertura: ['cobertura-fill', 'cobertura-line'],
  escuelas: ['escuelas-circle'],
  seguridad: ['seguridad-circle', 'seguridad-label'],
  verdes: ['verdes-fill', 'verdes-line'],
  agua: ['agua-line'],
  red_agua: ['red_agua-raster'],
  red_cloacas: ['red_cloacas-raster'],
  red_gas: ['red_gas-raster'],
  red_luminarias: ['red_luminarias-raster'],
  relevamiento: ['relevamiento-halo', 'relevamiento-circles'],
};

const NONE_ID = '__none__';
/** `highway` values of the official street layers that count as avenues in the paved network. */
const MAJOR_HIGHWAYS = ['Avenida', 'Boulevard', 'Diagonal', 'trunk', 'motorway', 'secondary'];

function buildStyle(): StyleSpecification {
  const sources: StyleSpecification['sources'] = {};
  const layers: LayerSpecification[] = [];
  BASEMAPS.forEach((b, i) => {
    sources[`base-${b.id}`] = { type: 'raster', tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.attribution };
    layers.push({
      id: `base-${b.id}`,
      type: 'raster',
      source: `base-${b.id}`,
      layout: { visibility: i === 0 ? 'visible' : 'none' },
    });
  });
  return { version: 8, glyphs: GLYPHS, sources, layers };
}

function vecinalLabelPoints(v: VecinalCollection): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: v.features.map((f) => ({
      type: 'Feature',
      properties: { nombre: f.properties.nombre },
      geometry: { type: 'Point', coordinates: f.properties.centroid },
    })),
  };
}

function addDataLayers(map: maplibregl.Map, d: GeoData, reportes: ReporteTerritorial[]): void {
  const add = (id: string, data: FeatureCollection, extra: object = {}) =>
    map.addSource(id, { type: 'geojson', data, ...extra } as maplibregl.GeoJSONSourceSpecification);

  add('vecinales', d.vecinales, { promoteId: 'id' });
  add('microsectores', d.microsectores, { promoteId: 'id' });
  add('vecinal-labels', vecinalLabelPoints(d.vecinales));
  add('verdes', d.verdes);
  add('cobertura', d.cobertura);
  add('agua', d.agua);
  add('calles-pav', d.callesPav);
  add('calles-tierra', d.callesTierra);
  add('escuelas', d.escuelas);
  add('salud', d.salud);
  add('seguridad', d.seguridad);
  add('relevamiento', reportesToGeoJSON(reportes) as unknown as FeatureCollection);
  // Official utility networks: transparent PNGs georeferenced by their WGS84 corners [NW, NE, SE, SW].
  for (const r of REDES) {
    map.addSource(r.id, { type: 'image', url: `${GEO_BASE}${r.file}`, coordinates: d.redesBounds.coordinates });
  }

  const label = (source: string, id: string): LayerSpecification => ({
    id,
    type: 'symbol',
    source,
    minzoom: 14,
    layout: {
      'text-field': ['get', 'nombre'],
      'text-font': FONT,
      'text-size': 12,
      'text-offset': [0, 0.9],
      'text-anchor': 'top',
      'text-optional': true,
    },
    paint: { 'text-color': '#e2e8f0', 'text-halo-color': '#0b0f14', 'text-halo-width': 1.6 },
  });

  const layers: LayerSpecification[] = [
    // --- vecinales (choropleth)
    {
      id: 'vecinales-fill',
      type: 'fill',
      source: 'vecinales',
      paint: { 'fill-color': '#334155', 'fill-opacity': 0.55 },
    },
    // --- microsectores (choropleth, only visible in 'microsectores' granularity)
    {
      id: 'microsectores-fill',
      type: 'fill',
      source: 'microsectores',
      layout: { visibility: 'none' },
      paint: { 'fill-color': '#334155', 'fill-opacity': 0.58 },
    },
    // --- polygon overlays
    {
      id: 'verdes-fill',
      type: 'fill',
      source: 'verdes',
      layout: { visibility: 'none' },
      paint: { 'fill-color': '#10b981', 'fill-opacity': 0.62 },
    },
    {
      id: 'verdes-line',
      type: 'line',
      source: 'verdes',
      layout: { visibility: 'none' },
      paint: { 'line-color': '#6ee7b7', 'line-width': 0.7, 'line-opacity': 0.9 },
    },
    {
      id: 'cobertura-fill',
      type: 'fill',
      source: 'cobertura',
      layout: { visibility: 'none' },
      paint: { 'fill-color': '#2dd4bf', 'fill-opacity': 0.13 },
    },
    {
      id: 'cobertura-line',
      type: 'line',
      source: 'cobertura',
      layout: { visibility: 'none' },
      paint: { 'line-color': '#2dd4bf', 'line-width': 1.4, 'line-opacity': 0.85, 'line-dasharray': [3, 2] },
    },
    // --- official utility networks (above vecinal fills, below streets, outlines and every point marker)
    ...REDES.map(
      (r): LayerSpecification => ({
        id: `${r.id}-raster`,
        type: 'raster',
        source: r.id,
        layout: { visibility: 'none' },
        paint: { 'raster-opacity': 0.92, 'raster-fade-duration': 0, 'raster-resampling': 'linear' },
      }),
    ),
    // --- microsector outlines (one subtle outline per official block; barrio outlines stay on top)
    {
      id: 'microsectores-line',
      type: 'line',
      source: 'microsectores',
      layout: { visibility: 'none', 'line-join': 'round' },
      paint: {
        'line-color': '#94a3b8',
        'line-opacity': 0.5,
        'line-width': ex(['case', ['boolean', ['feature-state', 'hover'], false], 1.8, 0.6]),
      },
    },
    // --- vecinal outlines
    {
      id: 'vecinales-line',
      type: 'line',
      source: 'vecinales',
      paint: {
        'line-color': '#94a3b8',
        'line-opacity': 0.7,
        'line-width': ex(['case', ['boolean', ['feature-state', 'hover'], false], 2.2, 0.9]),
      },
    },
    // --- water + roads
    {
      id: 'agua-line',
      type: 'line',
      source: 'agua',
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#38bdf8',
        'line-opacity': 0.9,
        'line-width': ex(['match', ['get', 'tipo'], 'river', 3.2, 'canal', 1.8, 1.3]),
      },
    },
    {
      id: 'calles-pav-minor',
      type: 'line',
      source: 'calles-pav',
      filter: ex(['!', ['in', ['get', 'highway'], ['literal', MAJOR_HIGHWAYS]]]) as unknown as FilterSpecification,
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#64748b',
        'line-opacity': 0.6,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 16, 2],
      },
    },
    {
      id: 'calles-pav-major',
      type: 'line',
      source: 'calles-pav',
      filter: ex(['in', ['get', 'highway'], ['literal', MAJOR_HIGHWAYS]]) as unknown as FilterSpecification,
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#64748b',
        'line-opacity': 0.8,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 16, 3],
      },
    },
    {
      id: 'calles-tierra-casing',
      type: 'line',
      source: 'calles-tierra',
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#150a02',
        'line-opacity': 0.75,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 16, 8],
      },
    },
    {
      id: 'calles-tierra',
      type: 'line',
      source: 'calles-tierra',
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ex([
          'match',
          ['get', 'surface'],
          'tierra_sin_cordon',
          SURFACE_COLORS.tierra_sin_cordon,
          'cordon_cuneta',
          SURFACE_COLORS.cordon_cuneta,
          '#fbbf24',
        ]),
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 16, 4.5],
      },
    },
    // --- selection (crisp) + labels
    {
      id: 'vecinales-sel-casing',
      type: 'line',
      source: 'vecinales',
      filter: ['==', ['get', 'id'], NONE_ID],
      paint: { 'line-color': '#0b0f14', 'line-width': 6, 'line-opacity': 0.6 },
    },
    {
      id: 'vecinales-sel',
      type: 'line',
      source: 'vecinales',
      filter: ['==', ['get', 'id'], NONE_ID],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#38bdf8', 'line-width': 3 },
    },
    {
      id: 'microsectores-sel-casing',
      type: 'line',
      source: 'microsectores',
      layout: { visibility: 'none' },
      filter: ['==', ['get', 'id'], NONE_ID],
      paint: { 'line-color': '#0b0f14', 'line-width': 5, 'line-opacity': 0.6 },
    },
    {
      id: 'microsectores-sel',
      type: 'line',
      source: 'microsectores',
      layout: { visibility: 'none', 'line-join': 'round' },
      filter: ['==', ['get', 'id'], NONE_ID],
      paint: { 'line-color': '#38bdf8', 'line-width': 2.5 },
    },
    {
      id: 'vecinal-labels',
      type: 'symbol',
      source: 'vecinal-labels',
      minzoom: 12.8,
      layout: {
        'text-field': ['get', 'nombre'],
        'text-font': FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 12.8, 11, 16, 14],
        'text-max-width': 7,
      },
      paint: { 'text-color': '#e2e8f0', 'text-halo-color': '#0b0f14', 'text-halo-width': 1.5, 'text-opacity': 0.9 },
    },
    // --- points
    {
      id: 'escuelas-circle',
      type: 'circle',
      source: 'escuelas',
      layout: { visibility: 'none' },
      paint: {
        'circle-color': '#60a5fa',
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2.2, 16, 5.5],
        'circle-stroke-color': '#0b0f14',
        'circle-stroke-width': 1,
      },
    },
    {
      id: 'salud-circle',
      type: 'circle',
      source: 'salud',
      layout: { visibility: 'none' },
      paint: {
        'circle-color': ex(['match', ['get', 'tipo'], 'dispensario', '#2dd4bf', '#f472b6']),
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 3.5, 16, 7.5],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1.5,
      },
    },
    label('salud', 'salud-label'),
    {
      id: 'seguridad-circle',
      type: 'circle',
      source: 'seguridad',
      layout: { visibility: 'none' },
      paint: {
        'circle-color': ex(['match', ['get', 'tipo'], 'police', '#818cf8', '#f97316']),
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 6.5, 16, 11],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    },
    {
      id: 'seguridad-label',
      type: 'symbol',
      source: 'seguridad',
      minzoom: 11.5,
      layout: {
        'text-field': ['get', 'etiqueta'],
        'text-font': FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 11.5, 11, 16, 14],
        'text-offset': [0, 1.1],
        'text-anchor': 'top',
        'text-max-width': 9,
        'text-optional': true,
      },
      paint: { 'text-color': '#e2e8f0', 'text-halo-color': '#0b0f14', 'text-halo-width': 1.8 },
    },
    // --- relevamiento
    {
      id: 'relevamiento-halo',
      type: 'circle',
      source: 'relevamiento',
      layout: { visibility: 'none' },
      paint: {
        'circle-color': categoriaColorExpression(),
        'circle-opacity': 0.28,
        'circle-radius': ex(['match', ['get', 'severidad'], 'alta', 17, 'media', 13, 10]),
      },
    },
    {
      id: 'relevamiento-circles',
      type: 'circle',
      source: 'relevamiento',
      layout: { visibility: 'none' },
      paint: {
        'circle-color': categoriaColorExpression(),
        'circle-radius': ex(['match', ['get', 'severidad'], 'alta', 9, 'media', 7.5, 6]),
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1.8,
      },
    },
    {
      id: 'relevamiento-sel',
      type: 'circle',
      source: 'relevamiento',
      filter: ['==', ['get', 'id'], NONE_ID],
      paint: {
        'circle-color': 'rgba(0,0,0,0)',
        'circle-radius': 17,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2.5,
      },
    },
  ];
  layers.forEach((l) => map.addLayer(l));
}

/* ----------------------------------------------------------------- utils */

function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(q).matches : true));
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

function defaultLayers(lens: MapaLensId): Record<OverlayId, boolean> {
  const on = new Set(LENS_BY_ID[lens].overlays);
  return Object.fromEntries(OVERLAYS.map((o) => [o.id, on.has(o.id)])) as Record<OverlayId, boolean>;
}


const POI_TIPO_LABEL: Record<string, string> = {
  escuela: 'Escuela',
  salud: 'Centro de salud',
  dispensario: 'Dispensario',
  police: 'Comisaría / policía',
  fire_station: 'Bomberos',
};

/** Point markers come first so a nearby street never steals the click from a comisaría, school or report. */
const INTERACTIVE = ['relevamiento-circles', 'seguridad-circle', 'salud-circle', 'escuelas-circle', 'calles-tierra'];

const SURFACE_TIPO: Record<string, { label: string; color: string }> = {
  tierra_sin_cordon: { label: 'Tierra sin cordón', color: SURFACE_COLORS.tierra_sin_cordon },
  cordon_cuneta: { label: 'Cordón cuneta sin pavimento', color: SURFACE_COLORS.cordon_cuneta },
};

const isTrue = (v: unknown) => v === true || v === 'true' || v === 1;

function servicePill(label: string, on: boolean, color: string): string {
  const tone = on ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-100' : 'border-red-400/50 bg-red-500/15 text-red-100';
  return `<span class="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold ${tone}"><span class="inline-block w-2 h-2 rounded-full" style="background:${color}"></span>${esc(label)}: ${on ? 'Sí' : 'Sin red'}</span>`;
}

/** Popup for one official unpaved street block, including which utility networks reach it. */
function unpavedPopupHtml(p: Record<string, unknown>): string {
  const surface = String(p.surface ?? '');
  const tipo = SURFACE_TIPO[surface] ?? { label: 'Sin pavimentar', color: '#fbbf24' };
  const km = typeof p.km === 'number' ? p.km : Number(p.km);
  const pills = REDES.map((r) => servicePill(r.corto, isTrue(p[r.flag]), r.color)).join('');
  return `<div class="text-sm font-semibold text-slate-50 leading-snug">${esc(p.nombre || 'Calle sin nombre')}</div>
    <div class="mt-1.5 text-[13px] text-slate-200 flex items-center gap-1.5"><span class="inline-block w-4 h-1 rounded-full" style="background:${tipo.color}"></span><span class="font-semibold" style="color:${tipo.color}">${esc(tipo.label)}</span></div>
    <div class="mt-0.5 text-[13px] text-slate-200">Largo del tramo: <span class="font-mono-num font-semibold text-slate-50">${Number.isFinite(km) ? fmtNum(km * 1000, 0) + ' m (' + fmtNum(km, 3) + ' km)' : '—'}</span></div>
    <div class="mt-2 text-xs font-semibold uppercase tracking-wide text-slate-300">Servicios en esta cuadra</div>
    <div class="mt-1 flex flex-wrap gap-1">${pills}</div>
    <div class="mt-2 text-xs text-slate-300">Fuente: SIG Municipal de Río Cuarto + IDECOR</div>`;
}

function poiPopupHtml(p: Record<string, unknown>): string {
  const dir = p.direccion ? `<div class="mt-0.5 text-[13px] text-slate-200">${esc(p.direccion)}</div>` : '';
  return `<div class="text-sm font-semibold text-slate-50 leading-snug">${esc(p.nombre)}</div>
    <div class="mt-0.5 text-[13px] text-indigo-200">${esc(POI_TIPO_LABEL[String(p.tipo)] ?? p.tipo)}</div>
    ${dir}
    <div class="mt-1.5 text-xs text-slate-300">Fuente: ${esc(p.fuente ?? 'IDECOR')}</div>`;
}

/** Where the pin-drop flow should zoom and what "Usar el centro" drops. */
interface PinHint {
  nombre: string;
  centroid: [number, number];
  bbox: BBox;
}

type Draft = { initial: Partial<ReporteTerritorial> & { lat: number; lng: number }; editing: boolean };

/* ------------------------------------------------------------- component */

export default function MapaApp() {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const isWide = useMediaQuery('(min-width: 1280px)');

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const lastTipHtmlRef = useRef<string>('');
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const hoverRef = useRef<{ source: string; id: string } | null>(null);
  const selectedPrevRef = useRef<string | null>(null);
  const selectedMicroPrevRef = useRef<string | null>(null);

  const [data, setData] = useState<GeoData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [mapReady, setMapReady] = useState(false);
  const [layersReady, setLayersReady] = useState(false);

  const [lens, setLens] = useState<MapaLensId>('brecha_integral');
  const [metricIdx, setMetricIdx] = useState(0);
  const [layers, setLayers] = useState<Record<OverlayId, boolean>>(() => defaultLayers('brecha_integral'));
  const [basemap, setBasemap] = useState<BasemapId>('oscuro');
  const [is3D, setIs3D] = useState(false);
  const [dockOpen, setDockOpen] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  const [inspectorOpen, setInspectorOpen] = useState(() => window.matchMedia('(min-width: 1280px)').matches);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [granularity, setGranularity] = useState<GranularidadMapa>('vecinales');
  const [selectedMicroId, setSelectedMicroId] = useState<string | null>(null);
  const [perfilFilter, setPerfilFilter] = useState<PerfilUrbano | null>(null);
  const [microColorPerfil, setMicroColorPerfil] = useState(false);
  const [catActive, setCatActive] = useState<Set<CategoriaRelevamiento>>(() => new Set(CATEGORIAS.map((c) => c.id)));
  const [pinMode, setPinMode] = useState(false);
  const [pinHint, setPinHint] = useState<PinHint | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [detalleId, setDetalleId] = useState<string | null>(null);

  const relevamiento = useRelevamiento();
  const { reportes } = relevamiento;

  /* ---- derived data */
  const vecinales: VecinalFeature[] = useMemo(() => data?.vecinales.features ?? [], [data]);
  const bboxes = useMemo(() => {
    const m = new Map<string, BBox>();
    for (const f of vecinales) m.set(f.properties.id, geometryBBox(f.geometry));
    return m;
  }, [vecinales]);

  const microsectores: MicroFeature[] = useMemo(() => data?.microsectores.features ?? [], [data]);
  const microBboxes = useMemo(() => {
    const m = new Map<string, BBox>();
    for (const f of microsectores) m.set(f.properties.id, geometryBBox(f.geometry));
    return m;
  }, [microsectores]);
  const perfilCounts = useMemo(() => {
    const c = Object.fromEntries(PERFILES.map((p) => [p, 0])) as Record<PerfilUrbano, number>;
    for (const f of microsectores) c[f.properties.perfil]++;
    return c;
  }, [microsectores]);

  const summary: CitySummary | null = useMemo(() => {
    if (!data) return null;
    const cnt = (fc: FeatureCollection, tipo: string) => fc.features.filter((f) => f.properties?.tipo === tipo).length;
    return {
      salud: data.salud.features.length,
      dispensarios: cnt(data.salud, 'dispensario'),
      escuelas: data.escuelas.features.length,
      verdes: data.verdes.features.length,
      seguridad: data.seguridad.features.length,
      policia: cnt(data.seguridad, 'police'),
      bomberos: cnt(data.seguridad, 'fire_station'),
      tramosSinPav: data.callesTierra.features.length,
      tramosTierra: data.callesTierra.features.filter((f) => f.properties?.surface === 'tierra_sin_cordon').length,
      tramosCordon: data.callesTierra.features.filter((f) => f.properties?.surface === 'cordon_cuneta').length,
    };
  }, [data]);

  const counts = useMemo(() => {
    const c = {} as Record<CategoriaRelevamiento, number>;
    for (const k of CATEGORIAS) c[k.id] = 0;
    for (const r of reportes) c[r.categoria]++;
    return c;
  }, [reportes]);

  const lensDef = LENS_BY_ID[lens];
  const metric = lensDef.metricas[Math.min(metricIdx, lensDef.metricas.length - 1)] ?? null;
  const detalle = reportes.find((r) => r.id === detalleId) ?? null;

  /* Microsector coloring: the lens metric when it exists at that level, else (or on request) the urban profile. */
  const microMetric = useMemo(() => (metric ? microMetricFor(metric) : null), [metric]);
  const microFallback = metric !== null && microMetric === null;
  const microByPerfil = microColorPerfil || microFallback;

  /* ---- latest-value refs for map event handlers */
  const live = useRef({
    pinMode,
    lens,
    metric,
    vecinales,
    reportes,
    isDesktop,
    granularity,
    microMetric: null as MetricDef | null,
    microByPerfil: false,
    perfilFilter: null as PerfilUrbano | null,
    onPin: (_lng: number, _lat: number) => {},
    onSelectVecinal: (_id: string | null) => {},
    onSelectMicro: (_id: string | null) => {},
    onSelectReporte: (_id: string) => {},
  });
  live.current.pinMode = pinMode;
  live.current.lens = lens;
  live.current.metric = metric;
  live.current.vecinales = vecinales;
  live.current.reportes = reportes;
  live.current.isDesktop = isDesktop;
  live.current.granularity = granularity;
  live.current.microMetric = microMetric;
  live.current.microByPerfil = microByPerfil;
  live.current.perfilFilter = perfilFilter;

  /* ---- actions */
  const flyToBBox = useCallback((bb: BBox, maxZoom = 15.5) => {
    const map = mapRef.current;
    const el = containerRef.current;
    if (!map || !el) return;
    const desktop = live.current.isDesktop;
    const h = el.clientHeight;
    map.fitBounds(
      [
        [bb[0], bb[1]],
        [bb[2], bb[3]],
      ],
      {
        padding: desktop
          ? { top: 80, bottom: 60, left: 360, right: 400 }
          : { top: 70, bottom: Math.round(h * 0.55) + 10, left: 24, right: 24 },
        maxZoom,
        duration: 900,
      },
    );
  }, []);

  const flyToVecinal = useCallback(
    (id: string) => {
      const bb = bboxes.get(id);
      if (bb) flyToBBox(bb);
    },
    [bboxes, flyToBBox],
  );

  const selectVecinal = useCallback(
    (id: string | null, fly: boolean) => {
      setSelectedId(id);
      if (id) {
        setInspectorOpen(true);
        if (!live.current.isDesktop) setDockOpen(false);
        if (fly) flyToVecinal(id);
      }
    },
    [flyToVecinal],
  );

  /** Selecting a microsector always switches to microsector granularity (also from a Vecinal Ficha). */
  const selectMicro = useCallback(
    (id: string | null, fly: boolean) => {
      if (id) {
        setGranularity('microsectores');
        setInspectorOpen(true);
        if (!live.current.isDesktop) setDockOpen(false);
        const bb = microBboxes.get(id);
        if (fly && bb) flyToBBox(bb, 16.2);
      }
      setSelectedMicroId(id);
    },
    [microBboxes, flyToBBox],
  );

  const changeGranularity = (g: GranularidadMapa) => {
    setGranularity(g);
    if (g === 'vecinales') setSelectedMicroId(null);
  };

  /** "Desglosar barrio en el mapa": microsector view zoomed to the whole barrio, no sector selected. */
  const drillVecinal = (id: string) => {
    setGranularity('microsectores');
    setSelectedMicroId(null);
    setInspectorOpen(true);
    if (!live.current.isDesktop) setDockOpen(false);
    flyToVecinal(id);
  };

  const backToVecinal = (id: string) => {
    setGranularity('vecinales');
    setSelectedMicroId(null);
    selectVecinal(id, true);
  };

  const selectReporte = useCallback((r: ReporteTerritorial, fly = true) => {
    setDetalleId(r.id);
    if (fly) mapRef.current?.easeTo({ center: [r.lng, r.lat], zoom: Math.max(mapRef.current.getZoom(), 15), duration: 700 });
    if (!live.current.isDesktop) {
      setDockOpen(false);
      setInspectorOpen(false);
    }
  }, []);

  live.current.onPin = (lng, lat) => {
    setPinMode(false);
    setPinHint(null);
    setDraft({ initial: { lat, lng }, editing: false });
  };
  live.current.onSelectVecinal = (id) => selectVecinal(id, false);
  live.current.onSelectMicro = (id) => selectMicro(id, false);
  live.current.onSelectReporte = (id) => {
    const r = live.current.reportes.find((x) => x.id === id);
    if (r) selectReporte(r, false);
  };

  const changeLens = (id: MapaLensId) => {
    setLens(id);
    setMetricIdx(0);
    setLayers(defaultLayers(id));
    popupRef.current?.remove();
  };

  const vecinalHint = (v: VecinalFeature): PinHint => ({
    nombre: v.properties.nombre,
    centroid: v.properties.centroid,
    bbox: bboxes.get(v.properties.id) ?? geometryBBox(v.geometry),
  });
  const microHint = (m: MicroFeature): PinHint => ({
    nombre: m.properties.nombre,
    centroid: m.properties.centroid,
    bbox: microBboxes.get(m.properties.id) ?? geometryBBox(m.geometry),
  });

  const openDock = (o: boolean) => {
    setDockOpen(o);
    if (o && !isDesktop) setInspectorOpen(false);
  };
  const openInspector = (o: boolean) => {
    setInspectorOpen(o);
    if (o && !isDesktop) setDockOpen(false);
  };

  const startPin = (hint: PinHint | null) => {
    setPinHint(hint);
    setPinMode(true);
    setDetalleId(null);
    popupRef.current?.remove();
    if (!isDesktop) {
      setDockOpen(false);
      setInspectorOpen(false);
    }
    if (hint) flyToBBox(hint.bbox);
  };

  /* ---- load GeoJSON */
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    loadAll()
      .then((d) => !cancelled && setData(d))
      .catch((e: unknown) => !cancelled && setLoadError(e instanceof Error ? e.message : 'Error desconocido al cargar las capas.'));
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  /* ---- create map once */
  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildStyle(),
      center: RIO_CUARTO_CENTER,
      zoom: RIO_CUARTO_ZOOM,
      minZoom: 10.5,
      maxZoom: 18.5,
      maxBounds: RIO_CUARTO_MAX_BOUNDS,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
      maxPitch: 60,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.on('load', () => setMapReady(true));
    mapRef.current = map;
    return () => {
      popupRef.current?.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
      setLayersReady(false);
    };
  }, []);

  /* ---- add data sources + layers + interaction once both are ready */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !data || layersReady) return;
    addDataLayers(map, data, live.current.reportes);

    const hideTip = () => {
      if (tooltipRef.current) tooltipRef.current.style.display = 'none';
      lastTipHtmlRef.current = '';
    };
    const setHover = (next: { source: string; id: string } | null) => {
      const cur = hoverRef.current;
      if (cur?.source === next?.source && cur?.id === next?.id) return;
      if (cur) map.setFeatureState(cur, { hover: false });
      if (next) map.setFeatureState(next, { hover: true });
      hoverRef.current = next;
    };
    /** Padded query so the street gaps between blocks of the same sector don't drop the hover. */
    const queryMicro = (pt: maplibregl.Point) => {
      const pad = 4;
      const f = live.current.perfilFilter;
      return map
        .queryRenderedFeatures(
          [
            [pt.x - pad, pt.y - pad],
            [pt.x + pad, pt.y + pad],
          ],
          { layers: ['microsectores-fill'] },
        )
        .find((x) => !f || x.properties.perfil === f);
    };
    const queryAt = (pt: maplibregl.Point) => {
      const pad = 6;
      return map.queryRenderedFeatures(
        [
          [pt.x - pad, pt.y - pad],
          [pt.x + pad, pt.y + pad],
        ],
        { layers: INTERACTIVE },
      );
    };
    const pick = (hits: maplibregl.MapGeoJSONFeature[]) => {
      for (const id of INTERACTIVE) {
        const h = hits.find((x) => x.layer.id === id);
        if (h) return h;
      }
      return undefined;
    };

    map.on('mousemove', (e) => {
      const L = live.current;
      const canvas = map.getCanvas();
      if (L.pinMode) {
        canvas.style.cursor = 'crosshair';
        hideTip();
        setHover(null);
        return;
      }
      const micro = L.granularity === 'microsectores';
      const hit = pick(queryAt(e.point));
      const vec = micro ? undefined : map.queryRenderedFeatures(e.point, { layers: ['vecinales-fill'] })[0];
      const mic = micro ? queryMicro(e.point) : undefined;
      setHover(mic ? { source: 'microsectores', id: String(mic.properties.id) } : vec ? { source: 'vecinales', id: String(vec.properties.id) } : null);
      canvas.style.cursor = hit || vec || mic ? 'pointer' : '';

      let html = '';
      if (hit) {
        const p = hit.properties ?? {};
        if (hit.layer.id === 'relevamiento-circles') html = `<div class="font-semibold">${esc(p.titulo)}</div><div class="text-slate-300">${esc(p.vecinalNombre ?? 'Sin vecinal')} · severidad ${esc(p.severidad)}</div>`;
        else if (hit.layer.id === 'calles-tierra') html = `<div class="font-semibold">${esc(p.nombre || 'Calle sin nombre')}</div><div class="text-slate-300">${esc(SURFACE_TIPO[String(p.surface)]?.label ?? 'Sin pavimentar')} · clic para ver servicios</div>`;
        else html = `<div class="font-semibold">${esc(p.nombre)}</div><div class="text-slate-300">${esc(POI_TIPO_LABEL[p.tipo] ?? p.tipo)}${p.direccion ? ' · ' + esc(p.direccion) : ''}</div>`;
      } else if (mic) {
        const p = mic.properties;
        const mm = L.microByPerfil ? null : L.microMetric;
        const col = PERFIL_COLORS[p.perfil as PerfilUrbano] ?? '#94a3b8';
        let line: string;
        if (mm) {
          const val = p[mm.prop] as number | null;
          line = `${esc(mm.label)}: <span class="font-mono-num text-slate-100">${val === null ? 'Sin dato' : `${fmtNum(val, mm.decimales)} ${esc(mm.unidad)}`}</span>`;
        } else {
          line = `Índice de brecha: <span class="font-mono-num text-slate-100">${fmtNum(Number(p.indice_brecha), 1)} pts</span>`;
        }
        html = `<div class="font-semibold">${esc(p.nombre)}</div>
          <div class="mt-1"><span class="inline-flex items-center rounded-full border px-1.5 py-px text-xs font-semibold" style="color:${col};border-color:${col}88;background:${col}24">${esc(p.perfil)}</span></div>
          <div class="mt-1 text-slate-300">${fmtNum(Number(p.manzanas_cant))} manzanas</div><div class="text-slate-300">${line}</div>`;
      } else if (vec) {
        const v = L.vecinales.find((x) => x.properties.id === vec.properties.id);
        if (v) {
          const m = L.metric;
          const nRep = L.reportes.filter((r) => r.vecinalId === v.properties.id).length;
          let line: string;
          if (m) {
            const val = v.properties[m.prop] as number | null;
            line = `${esc(m.label)}: <span class="font-mono-num text-slate-100">${val === null ? 'Sin dato' : `${fmtNum(val, m.decimales)} ${esc(m.unidad)}`}</span>`;
          } else {
            line = `Reportes propios: <span class="font-mono-num text-slate-100">${nRep}</span>`;
          }
          html = `<div class="font-semibold">${esc(v.properties.nombre)}</div><div class="text-slate-300">${line}</div>`;
        }
      }
      const tip = tooltipRef.current;
      if (!tip) return;
      if (!html) {
        hideTip();
        return;
      }
      if (html !== lastTipHtmlRef.current) {
        tip.innerHTML = html;
        lastTipHtmlRef.current = html;
      }
      tip.style.display = 'block';
      const w = canvas.clientWidth;
      const flipX = e.point.x > w - 240;
      const tx = Math.round(flipX ? e.point.x - 14 : e.point.x + 14);
      const ty = Math.round(e.point.y + 14);
      tip.style.transform = `translate3d(${tx}px, ${ty}px, 0) translateX(${flipX ? '-100%' : '0'})`;
    });

    map.on('mouseout', () => {
      hideTip();
      setHover(null);
    });

    map.on('click', (e) => {
      const L = live.current;
      if (L.pinMode) {
        L.onPin(e.lngLat.lng, e.lngLat.lat);
        return;
      }
      popupRef.current?.remove();
      const hit = pick(queryAt(e.point));
      if (hit) {
        const p = hit.properties ?? {};
        if (hit.layer.id === 'relevamiento-circles') {
          L.onSelectReporte(String(p.id));
          return;
        }
        const html = hit.layer.id === 'calles-tierra' ? unpavedPopupHtml(p) : poiPopupHtml(p);
        popupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: '320px', offset: 10 }).setLngLat(e.lngLat).setHTML(html).addTo(map);
        return;
      }
      if (L.granularity === 'microsectores') {
        const mic = queryMicro(e.point);
        L.onSelectMicro(mic ? String(mic.properties.id) : null);
        return;
      }
      const vec = map.queryRenderedFeatures(e.point, { layers: ['vecinales-fill'] })[0];
      L.onSelectVecinal(vec ? String(vec.properties.id) : null);
    });

    setLayersReady(true);
  }, [mapReady, data, layersReady]);

  /* ---- lens / metric / basemap paint */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layersReady) return;
    const theme = BASEMAP_BY_ID[basemap].theme;
    const state = (sel: number, hov: number, base: number) =>
      ex(['case', ['boolean', ['feature-state', 'selected'], false], sel, ['boolean', ['feature-state', 'hover'], false], hov, base]);
    if (metric) {
      map.setPaintProperty('vecinales-fill', 'fill-color', fillColorExpression(metric));
      map.setPaintProperty('vecinales-fill', 'fill-opacity', state(0.8, 0.76, 0.58));
    } else {
      map.setPaintProperty('vecinales-fill', 'fill-color', '#0f172a');
      map.setPaintProperty('vecinales-fill', 'fill-opacity', state(0.4, 0.34, 0.14));
    }
    const micro = granularity === 'microsectores';
    map.setPaintProperty('vecinales-line', 'line-color', theme.vecinalLine);
    // In microsector mode the barrio outlines stay on top and a bit stronger so barrio limits remain clear.
    map.setPaintProperty(
      'vecinales-line',
      'line-opacity',
      micro ? Math.min(1, theme.vecinalLineOpacity + 0.2) : metric ? theme.vecinalLineOpacity : Math.min(1, theme.vecinalLineOpacity + 0.2),
    );
    map.setPaintProperty('vecinales-line', 'line-width', micro ? 1.8 : ex(['case', ['boolean', ['feature-state', 'hover'], false], 2.2, 0.9]));
    map.setPaintProperty('calles-pav-minor', 'line-color', theme.callesPav);
    map.setPaintProperty('calles-pav-major', 'line-color', theme.callesPav);
    for (const id of ['vecinal-labels', 'salud-label', 'seguridad-label']) {
      map.setPaintProperty(id, 'text-color', theme.labelColor);
      map.setPaintProperty(id, 'text-halo-color', theme.labelHalo);
    }
  }, [layersReady, metric, basemap, granularity]);

  /* ---- microsector choropleth paint (metric ramp, urban profile, or dimmed by profile filter) */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layersReady) return;
    const theme = BASEMAP_BY_ID[basemap].theme;
    const state = (sel: number, hov: number, base: number) =>
      ex(['case', ['boolean', ['feature-state', 'selected'], false], sel, ['boolean', ['feature-state', 'hover'], false], hov, base]);
    const color = microByPerfil ? perfilColorExpression() : microMetric ? fillColorExpression(microMetric) : '#0f172a';
    let fillOpacity: number | ExpressionSpecification = metric === null ? state(0.4, 0.34, 0.14) : state(0.8, 0.76, 0.6);
    let lineOpacity: number | ExpressionSpecification = Math.max(0.35, theme.vecinalLineOpacity * 0.65);
    if (perfilFilter) {
      const off = ['!=', ['get', 'perfil'], perfilFilter];
      fillOpacity = ex(['case', off, 0.05, fillOpacity]);
      lineOpacity = ex(['case', off, 0.1, lineOpacity]);
    }
    map.setPaintProperty('microsectores-fill', 'fill-color', color);
    map.setPaintProperty('microsectores-fill', 'fill-opacity', fillOpacity);
    map.setPaintProperty('microsectores-line', 'line-color', theme.vecinalLine);
    map.setPaintProperty('microsectores-line', 'line-opacity', lineOpacity);
  }, [layersReady, basemap, metric, microMetric, microByPerfil, perfilFilter]);

  /* ---- granularity switch: only layout visibility changes, sources stay loaded */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layersReady) return;
    const micro = granularity === 'microsectores';
    const setVis = (ids: string[], vis: 'visible' | 'none') => ids.forEach((id) => map.setLayoutProperty(id, 'visibility', vis));
    setVis(['vecinales-fill', 'vecinales-sel', 'vecinales-sel-casing'], micro ? 'none' : 'visible');
    setVis(['microsectores-fill', 'microsectores-line', 'microsectores-sel', 'microsectores-sel-casing'], micro ? 'visible' : 'none');
    const cur = hoverRef.current;
    if (cur) map.setFeatureState(cur, { hover: false });
    hoverRef.current = null;
    popupRef.current?.remove();
    if (tooltipRef.current) tooltipRef.current.style.display = 'none';
    lastTipHtmlRef.current = '';
  }, [layersReady, granularity]);

  /* ---- basemap switching: only toggles raster visibility, never touches data layers */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    for (const b of BASEMAPS) map.setLayoutProperty(`base-${b.id}`, 'visibility', b.id === basemap ? 'visible' : 'none');
  }, [mapReady, basemap]);

  /* ---- overlay visibility */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layersReady) return;
    for (const o of OVERLAYS) {
      const vis = layers[o.id] ? 'visible' : 'none';
      for (const id of LAYER_GROUPS[o.id]) map.setLayoutProperty(id, 'visibility', vis);
    }
  }, [layersReady, layers]);

  /* ---- relevamiento data + category filter */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layersReady) return;
    (map.getSource('relevamiento') as maplibregl.GeoJSONSource | undefined)?.setData(
      reportesToGeoJSON(reportes) as unknown as FeatureCollection,
    );
  }, [layersReady, reportes]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layersReady) return;
    const cats = lens === 'seguridad_cobertura' ? ['delincuencia'] : [...catActive];
    const f = ex(['in', ['get', 'categoria'], ['literal', cats]]) as unknown as FilterSpecification;
    map.setFilter('relevamiento-halo', f);
    map.setFilter('relevamiento-circles', f);
  }, [layersReady, lens, catActive]);

  /* ---- selection highlight */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layersReady) return;
    if (selectedPrevRef.current) map.setFeatureState({ source: 'vecinales', id: selectedPrevRef.current }, { selected: false });
    if (selectedId) map.setFeatureState({ source: 'vecinales', id: selectedId }, { selected: true });
    selectedPrevRef.current = selectedId;
    const f = ['==', ['get', 'id'], selectedId ?? NONE_ID] as FilterSpecification;
    map.setFilter('vecinales-sel', f);
    map.setFilter('vecinales-sel-casing', f);
  }, [layersReady, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layersReady) return;
    if (selectedMicroPrevRef.current) map.setFeatureState({ source: 'microsectores', id: selectedMicroPrevRef.current }, { selected: false });
    if (selectedMicroId) map.setFeatureState({ source: 'microsectores', id: selectedMicroId }, { selected: true });
    selectedMicroPrevRef.current = selectedMicroId;
    const f = ['==', ['get', 'id'], selectedMicroId ?? NONE_ID] as FilterSpecification;
    map.setFilter('microsectores-sel', f);
    map.setFilter('microsectores-sel-casing', f);
  }, [layersReady, selectedMicroId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layersReady) return;
    map.setFilter('relevamiento-sel', ['==', ['get', 'id'], detalleId ?? NONE_ID] as FilterSpecification);
  }, [layersReady, detalleId]);

  /* ---- camera tilt */
  useEffect(() => {
    mapRef.current?.easeTo({ pitch: is3D ? 40 : 0, duration: 600 });
  }, [is3D]);

  /* ---- pin mode cursor + Esc */
  useEffect(() => {
    const map = mapRef.current;
    if (map) map.getCanvas().style.cursor = pinMode ? 'crosshair' : '';
    if (pinMode && tooltipRef.current) tooltipRef.current.style.display = 'none';
  }, [pinMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || draft) return;
      if (pinMode) {
        setPinMode(false);
        setPinHint(null);
      } else if (detalleId) setDetalleId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pinMode, detalleId, draft]);

  /* ---- keep canvas sized when layout changes */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => mapRef.current?.resize());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* ---- handlers */
  const toggleLayer = (id: OverlayId) => setLayers((p) => ({ ...p, [id]: !p[id] }));
  const toggleCat = (id: CategoriaRelevamiento) =>
    setCatActive((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const resetView = () => {
    mapRef.current?.easeTo({ center: RIO_CUARTO_CENTER, zoom: RIO_CUARTO_ZOOM, bearing: 0, pitch: is3D ? 40 : 0, duration: 800 });
    setSelectedId(null);
    setSelectedMicroId(null);
  };

  const saveDraft = (r: ReporteTerritorial) => {
    if (draft?.editing) relevamiento.update(r);
    else relevamiento.add(r);
    setDraft(null);
    setLayers((p) => ({ ...p, relevamiento: true }));
    setCatActive((p) => (p.has(r.categoria) ? p : new Set(p).add(r.categoria)));
    setDetalleId(r.id);
    mapRef.current?.easeTo({ center: [r.lng, r.lat], zoom: Math.max(mapRef.current.getZoom(), 14.5), duration: 600 });
  };

  /* ---- layout insets so floating controls never overlap open panels */
  const leftInset = isDesktop && dockOpen ? 344 : 60;
  const rightInset = isDesktop && inspectorOpen ? 384 : 60;
  const cameraRight = isDesktop && inspectorOpen ? 384 : 12;

  const btnCls =
    'w-9 h-9 inline-flex items-center justify-center rounded-lg bg-[#0e141e]/[0.97] border border-slate-700/85 text-slate-200 shadow-lg hover:bg-slate-800 transition-colors [transform:translateZ(0)] [backface-visibility:hidden]';

  return (
    <div className="relative w-full h-[calc(100vh-3.25rem)] overflow-hidden bg-[#0b0f14]">
      {/* inline position: maplibre-gl.css sets .maplibregl-map{position:relative}, which would beat Tailwind's `absolute` */}
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />

      {/* hover tooltip (updated imperatively, GPU-promoted, no backdrop-filter over WebGL) */}
      <div
        ref={tooltipRef}
        className="pointer-events-none absolute left-0 top-0 z-30 hidden max-w-[240px] rounded-lg border border-slate-700/85 bg-[#0e141e]/[0.98] px-2.5 py-1.5 text-[13px] leading-snug text-slate-200 shadow-xl will-change-transform [backface-visibility:hidden]"
      />

      {/* top action bar */}
      <div
        className="pointer-events-none absolute top-3 z-20 flex flex-wrap items-start justify-center gap-2"
        style={{ left: leftInset, right: isDesktop ? rightInset + 52 : rightInset }}
      >
        <button
          onClick={() => (pinMode ? (setPinMode(false), setPinHint(null)) : startPin(null))}
          className={`pointer-events-auto h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border text-[13px] font-semibold shadow-lg transition-colors [transform:translateZ(0)] ${
            pinMode
              ? 'bg-[#2a1215] border-red-400/70 text-red-100 hover:bg-[#3a161b]'
              : 'bg-sky-500 border-sky-300/60 text-slate-950 hover:bg-sky-400'
          }`}
        >
          {pinMode ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">{pinMode ? 'Cancelar registro' : 'Registrar Problema en el Mapa'}</span>
          <span className="sm:hidden">{pinMode ? 'Cancelar' : 'Registrar'}</span>
        </button>

        <div className="pointer-events-auto h-9 inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0e141e]/[0.97] border border-slate-700/85 shadow-lg [transform:translateZ(0)] [backface-visibility:hidden]" role="radiogroup" aria-label="Granularidad del mapa">
          {(
            [
              { id: 'vecinales', label: '63 Vecinales', short: '63 Vec.' },
              { id: 'microsectores', label: '185 Microsectores', short: '185 Micro' },
            ] as const
          ).map((g) => (
            <button
              key={g.id}
              role="radio"
              aria-checked={granularity === g.id}
              onClick={() => changeGranularity(g.id)}
              title={g.id === 'vecinales' ? '63 vecinales oficiales' : '185 microsectores urbanos (3.188 manzanas oficiales IDECOR)'}
              className={`h-8 px-2.5 rounded-md text-xs font-medium transition-colors ${
                granularity === g.id ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {isWide ? g.label : g.short}
            </button>
          ))}
        </div>

        {granularity === 'microsectores' && (
          <button
            onClick={() => setMicroColorPerfil((v) => !v)}
            aria-pressed={microByPerfil}
            disabled={microFallback}
            title={microFallback ? 'Esta lente no existe a nivel microsector: se colorea por Perfil Urbano' : 'Alternar entre la métrica de la lente y el Perfil Urbano'}
            className={`pointer-events-auto h-9 px-3 rounded-lg border text-xs font-semibold shadow-lg transition-colors [transform:translateZ(0)] [backface-visibility:hidden] ${
              microByPerfil
                ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                : 'bg-[#0e141e]/[0.97] border-slate-700/85 text-slate-200 hover:bg-slate-800'
            } ${microFallback ? 'cursor-default' : ''}`}
          >
            {isWide ? 'Color por Perfil Urbano' : 'Perfil'}
          </button>
        )}

        <div className="pointer-events-auto h-9 inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0e141e]/[0.97] border border-slate-700/85 shadow-lg [transform:translateZ(0)] [backface-visibility:hidden]" role="radiogroup" aria-label="Mapa base">
          {BASEMAPS.map((b) => (
            <button
              key={b.id}
              role="radio"
              aria-checked={basemap === b.id}
              onClick={() => setBasemap(b.id)}
              title={b.label}
              className={`h-8 px-2.5 rounded-md text-xs font-medium transition-colors ${
                basemap === b.id ? 'bg-slate-100 text-slate-900' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {isWide ? b.label : b.short}
            </button>
          ))}
        </div>
      </div>

      {/* pin-drop banner */}
      {pinMode && (
        <div
          className="pointer-events-none absolute z-20 flex justify-center"
          style={{ left: leftInset, right: isDesktop ? rightInset + 52 : rightInset, top: 60 }}
        >
          <div className="pointer-events-auto max-w-md rounded-lg border border-sky-400/50 bg-[#0e141e]/[0.98] px-3 py-2 shadow-xl text-[13px] text-slate-200 flex items-center gap-2.5 [transform:translateZ(0)]">
            <Crosshair className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="leading-snug">
              Hacé clic en el mapa para ubicar el problema{pinHint ? <> en <b className="text-white">{pinHint.nombre}</b></> : ''}. <span className="text-slate-300">Esc para cancelar.</span>
            </span>
            {pinHint && (
              <button
                className="shrink-0 px-2 py-1 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-100 text-xs font-medium hover:bg-sky-500/30"
                onClick={() => live.current.onPin(pinHint.centroid[0], pinHint.centroid[1])}
              >
                Usar el centro
              </button>
            )}
          </div>
        </div>
      )}

      {/* camera controls */}
      <div className="absolute z-20 flex flex-col gap-1.5" style={{ right: cameraRight, top: isDesktop ? 12 : 64 }}>
        <button className={btnCls} onClick={() => mapRef.current?.zoomIn({ duration: 300 })} aria-label="Acercar" title="Acercar">
          <Plus className="w-4 h-4" />
        </button>
        <button className={btnCls} onClick={() => mapRef.current?.zoomOut({ duration: 300 })} aria-label="Alejar" title="Alejar">
          <Minus className="w-4 h-4" />
        </button>
        <button
          className={`${btnCls} text-xs font-bold font-mono-num ${is3D ? '!bg-sky-500/25 !border-sky-400/60 !text-sky-100' : ''}`}
          onClick={() => setIs3D((v) => !v)}
          aria-pressed={is3D}
          aria-label="Alternar vista 2D / 3D"
          title={is3D ? 'Volver a vista 2D' : 'Inclinar vista (3D)'}
        >
          {is3D ? '3D' : '2D'}
        </button>
        <button className={btnCls} onClick={resetView} aria-label="Restablecer vista" title="Restablecer vista a Río Cuarto">
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>

      <LensDock
        open={dockOpen}
        onOpenChange={openDock}
        lens={lens}
        onLens={changeLens}
        metricIdx={metricIdx}
        onMetric={setMetricIdx}
        layers={layers}
        onToggleLayer={toggleLayer}
        catActive={catActive}
        onToggleCat={toggleCat}
        relevamiento={relevamiento}
        vecinales={vecinales}
        onSelectReporte={(r) => selectReporte(r, true)}
      />

      <VecinalInspector
        open={inspectorOpen}
        onOpenChange={openInspector}
        vecinales={vecinales}
        summary={summary}
        reportes={reportes}
        selectedId={selectedId}
        onSelect={selectVecinal}
        onAddHere={(v) => startPin(vecinalHint(v))}
        onSelectReporte={(r) => selectReporte(r, true)}
        granularity={granularity}
        microsectores={microsectores}
        selectedMicroId={selectedMicroId}
        onSelectMicro={selectMicro}
        onBackToVecinal={backToVecinal}
        onDrillVecinal={drillVecinal}
        onAddHereMicro={(m) => startPin(microHint(m))}
        perfilFilter={perfilFilter}
        onPerfilFilter={setPerfilFilter}
        perfilCounts={perfilCounts}
      />

      <Legend
        lens={lens}
        metric={metric}
        counts={counts}
        layers={layers}
        style={{ left: isDesktop && dockOpen ? 344 : 12 }}
        granularity={granularity}
        microMetric={microMetric}
        microByPerfil={microByPerfil}
        microFallback={microFallback}
        perfilCounts={perfilCounts}
        perfilFilter={perfilFilter}
      />

      {/* report detail card */}
      {detalle && (
        <div
          className="pointer-events-none absolute z-30 flex justify-center bottom-3 md:bottom-12"
          style={{ left: isDesktop && dockOpen ? 560 : 12, right: isDesktop && inspectorOpen ? 384 : 12 }}
        >
          <div className="pointer-events-auto">
            <ReporteDetalle
              reporte={detalle}
              onClose={() => setDetalleId(null)}
              onEdit={() => setDraft({ initial: detalle, editing: true })}
              onDelete={() => {
                relevamiento.remove(detalle.id);
                setDetalleId(null);
              }}
            />
          </div>
        </div>
      )}

      {draft && (
        <ReporteModal
          initial={draft.initial}
          editing={draft.editing}
          vecinales={vecinales}
          onSave={saveDraft}
          onCancel={() => setDraft(null)}
        />
      )}

      {/* loading / error overlays */}
      {!layersReady && !loadError && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0b0f14]/70 pointer-events-none">
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0d1219] px-3 py-2 text-[13px] text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400" /> Cargando capas territoriales…
          </div>
        </div>
      )}
      {loadError && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#0b0f14]/85 p-4">
          <div className="max-w-sm rounded-xl border border-red-500/40 bg-[#0d1219] p-4 text-center">
            <AlertTriangle className="w-6 h-6 text-red-400 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-100">No se pudieron cargar las capas del mapa</div>
            <p className="mt-1 text-[13px] text-slate-300 break-words">{loadError}</p>
            <button
              onClick={() => setReloadKey((k) => k + 1)}
              className="mt-3 px-3 py-1.5 rounded-md bg-sky-500 text-slate-950 text-[13px] font-semibold hover:bg-sky-400"
            >
              Reintentar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
