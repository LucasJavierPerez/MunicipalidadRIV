import { useCallback, useEffect, useState } from 'react';
import type { Feature, FeatureCollection, Point } from 'geojson';
import type { CategoriaRelevamiento, ReporteTerritorial, SeveridadRelevamiento } from '../types/mapa';
import { CATEGORIAS, FUENTE_EJEMPLO } from './lenses';
import { findVecinalAt, type VecinalFeature } from './geoUtils';

export const STORAGE_KEY = 'rio_cuarto_relevamiento_v1';

const CAT_IDS = new Set<string>(CATEGORIAS.map((c) => c.id));
const SEV_IDS = new Set<string>(['alta', 'media', 'baja']);

export function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `rep-${crypto.randomUUID()}`;
  } catch {
    /* fall through */
  }
  return `rep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function todayISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ------------------------------------------------------------ validation */

/** Coerces unknown input into a ReporteTerritorial, or null if coordinates are unusable. */
export function sanitizeReporte(raw: unknown, fallbackCoords?: [number, number]): ReporteTerritorial | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const lat = Number(r.lat ?? fallbackCoords?.[1]);
  const lng = Number(r.lng ?? fallbackCoords?.[0]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const categoria = CAT_IDS.has(String(r.categoria)) ? (r.categoria as CategoriaRelevamiento) : 'otro';
  const severidad = SEV_IDS.has(String(r.severidad)) ? (r.severidad as SeveridadRelevamiento) : 'media';
  return {
    id: typeof r.id === 'string' && r.id ? r.id : newId(),
    titulo: String(r.titulo ?? '').trim() || 'Sin título',
    categoria,
    severidad,
    descripcion: String(r.descripcion ?? ''),
    vecinalId: typeof r.vecinalId === 'string' && r.vecinalId ? r.vecinalId : undefined,
    vecinalNombre: typeof r.vecinalNombre === 'string' && r.vecinalNombre ? r.vecinalNombre : undefined,
    lat,
    lng,
    fecha: typeof r.fecha === 'string' && r.fecha ? r.fecha.slice(0, 10) : todayISO(),
    fuente: String(r.fuente ?? '').trim() || 'Sin especificar',
  };
}

export function loadReportes(): ReporteTerritorial[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.map((x) => sanitizeReporte(x)).filter((x): x is ReporteTerritorial => x !== null);
  } catch {
    return [];
  }
}

function saveReportes(list: ReporteTerritorial[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable (private mode / quota): keep working in memory */
  }
}

/* -------------------------------------------------------------- template */

/** Six clearly-labelled illustrative points, placed at the centroids of spread-out vecinales. */
export function plantillaEjemplo(vecinales: VecinalFeature[]): ReporteTerritorial[] {
  if (!vecinales.length) return [];
  const defs: { cat: CategoriaRelevamiento; sev: SeveridadRelevamiento; titulo: string; desc: string }[] = [
    { cat: 'delincuencia', sev: 'alta', titulo: 'Ejemplo: zona con robos reiterados', desc: 'Punto de ejemplo. Reemplazalo por un reporte real.' },
    { cat: 'calle_deteriorada', sev: 'media', titulo: 'Ejemplo: bache profundo', desc: 'Punto de ejemplo. Editá o borrá este registro.' },
    { cat: 'falta_agua_cloacas', sev: 'alta', titulo: 'Ejemplo: sin red cloacal', desc: 'Punto de ejemplo para probar el flujo de carga.' },
    { cat: 'falta_gas_alumbrado', sev: 'baja', titulo: 'Ejemplo: luminaria apagada', desc: 'Punto de ejemplo. No es un dato oficial.' },
    { cat: 'basural_higiene', sev: 'media', titulo: 'Ejemplo: basural a cielo abierto', desc: 'Punto de ejemplo. No es un dato oficial.' },
    { cat: 'otro', sev: 'baja', titulo: 'Ejemplo: otro problema', desc: 'Punto de ejemplo. No es un dato oficial.' },
  ];
  const step = Math.max(1, Math.floor(vecinales.length / defs.length));
  return defs.map((d, i) => {
    const v = vecinales[Math.min(vecinales.length - 1, i * step + 1)];
    const [cx, cy] = v.properties.centroid;
    // small deterministic offset so examples never stack exactly on the centroid
    const lng = cx + (i % 2 === 0 ? 0.0012 : -0.0012);
    const lat = cy + (i % 3 === 0 ? 0.0009 : -0.0009);
    const inside = findVecinalAt(lng, lat, [v]) ?? v;
    return {
      id: newId(),
      titulo: d.titulo,
      categoria: d.cat,
      severidad: d.sev,
      descripcion: d.desc,
      vecinalId: inside.properties.id,
      vecinalNombre: inside.properties.nombre,
      lat,
      lng,
      fecha: todayISO(),
      fuente: FUENTE_EJEMPLO,
    };
  });
}

/* ------------------------------------------------------------ import/export */

export function reportesToGeoJSON(list: ReporteTerritorial[]): FeatureCollection<Point, Omit<ReporteTerritorial, 'lat' | 'lng'>> {
  return {
    type: 'FeatureCollection',
    features: list.map((r) => {
      const { lat, lng, ...props } = r;
      return {
        type: 'Feature',
        properties: props,
        geometry: { type: 'Point', coordinates: [lng, lat] },
      } as Feature<Point, Omit<ReporteTerritorial, 'lat' | 'lng'>>;
    }),
  };
}

export interface ImportResult {
  reportes: ReporteTerritorial[];
  descartados: number;
}

/** Accepts a GeoJSON FeatureCollection of Points, or a JSON array of reportes ({lat,lng,...}). */
export function parseImport(text: string, vecinales: VecinalFeature[]): ImportResult {
  const data = JSON.parse(text) as unknown;
  const out: ReporteTerritorial[] = [];
  let descartados = 0;
  const push = (r: ReporteTerritorial | null) => {
    if (!r) {
      descartados++;
      return;
    }
    if (!r.vecinalId) {
      const v = findVecinalAt(r.lng, r.lat, vecinales);
      if (v) {
        r.vecinalId = v.properties.id;
        r.vecinalNombre = v.properties.nombre;
      }
    }
    out.push(r);
  };
  if (Array.isArray(data)) {
    data.forEach((x) => push(sanitizeReporte(x)));
  } else if (data && typeof data === 'object' && (data as FeatureCollection).type === 'FeatureCollection') {
    for (const f of (data as FeatureCollection).features ?? []) {
      if (f?.geometry?.type !== 'Point') {
        descartados++;
        continue;
      }
      const [lng, lat] = (f.geometry as Point).coordinates;
      push(sanitizeReporte({ ...(f.properties ?? {}), lat, lng }));
    }
  } else {
    throw new Error('Formato no reconocido: se espera un GeoJSON FeatureCollection de puntos o un arreglo JSON.');
  }
  return { reportes: out, descartados };
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function reportesToCSV(list: ReporteTerritorial[]): string {
  const cols: (keyof ReporteTerritorial)[] = [
    'id',
    'titulo',
    'categoria',
    'severidad',
    'descripcion',
    'vecinalId',
    'vecinalNombre',
    'lat',
    'lng',
    'fecha',
    'fuente',
  ];
  const lines = [cols.join(',')];
  for (const r of list) lines.push(cols.map((c) => csvCell(r[c])).join(','));
  return '﻿' + lines.join('\r\n');
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------------ hook */

export interface RelevamientoApi {
  reportes: ReporteTerritorial[];
  add: (r: ReporteTerritorial) => void;
  update: (r: ReporteTerritorial) => void;
  remove: (id: string) => void;
  addMany: (rs: ReporteTerritorial[]) => void;
  removeEjemplos: () => void;
  clear: () => void;
}

export function useRelevamiento(): RelevamientoApi {
  const [reportes, setReportes] = useState<ReporteTerritorial[]>(loadReportes);

  useEffect(() => {
    saveReportes(reportes);
  }, [reportes]);

  const add = useCallback((r: ReporteTerritorial) => setReportes((p) => [...p, r]), []);
  const update = useCallback((r: ReporteTerritorial) => setReportes((p) => p.map((x) => (x.id === r.id ? r : x))), []);
  const remove = useCallback((id: string) => setReportes((p) => p.filter((x) => x.id !== id)), []);
  const addMany = useCallback(
    (rs: ReporteTerritorial[]) =>
      setReportes((p) => {
        const ids = new Set(p.map((x) => x.id));
        return [...p, ...rs.map((r) => (ids.has(r.id) ? { ...r, id: newId() } : r))];
      }),
    [],
  );
  const removeEjemplos = useCallback(() => setReportes((p) => p.filter((x) => x.fuente !== FUENTE_EJEMPLO)), []);
  const clear = useCallback(() => setReportes([]), []);

  return { reportes, add, update, remove, addMany, removeEjemplos, clear };
}
