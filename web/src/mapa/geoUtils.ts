import type { Feature, FeatureCollection, Geometry, LineString, MultiPolygon, Point, Polygon, Position } from 'geojson';
import type { MicrosectorProps, VecinalProps } from '../types/mapa';

export type VecinalFeature = Feature<Polygon | MultiPolygon, VecinalProps>;
export type VecinalCollection = FeatureCollection<Polygon | MultiPolygon, VecinalProps>;

export type MicroFeature = Feature<Polygon | MultiPolygon, MicrosectorProps>;
export type MicroCollection = FeatureCollection<Polygon | MultiPolygon, MicrosectorProps>;

/* ---------------------------------------------------------------- bounds */

export type BBox = [number, number, number, number]; // west, south, east, north

function walkPositions(coords: unknown, cb: (p: Position) => void): void {
  if (!Array.isArray(coords)) return;
  if (typeof coords[0] === 'number') {
    cb(coords as Position);
    return;
  }
  for (const c of coords) walkPositions(c, cb);
}

export function geometryBBox(geom: Geometry): BBox {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  if (geom.type === 'GeometryCollection') {
    for (const g of geom.geometries) {
      const b = geometryBBox(g);
      w = Math.min(w, b[0]);
      s = Math.min(s, b[1]);
      e = Math.max(e, b[2]);
      n = Math.max(n, b[3]);
    }
  } else {
    walkPositions(geom.coordinates, ([x, y]) => {
      if (x < w) w = x;
      if (x > e) e = x;
      if (y < s) s = y;
      if (y > n) n = y;
    });
  }
  return [w, s, e, n];
}

export function collectionBBox(features: Feature[]): BBox {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const f of features) {
    const b = geometryBBox(f.geometry);
    w = Math.min(w, b[0]);
    s = Math.min(s, b[1]);
    e = Math.max(e, b[2]);
    n = Math.max(n, b[3]);
  }
  return [w, s, e, n];
}

/* ------------------------------------------------------ point in polygon */

/** Ray casting against one ring. */
function inRing(x: number, y: number, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Polygon = [outer, ...holes]. */
function inPolygon(x: number, y: number, poly: Position[][]): boolean {
  if (!poly.length || !inRing(x, y, poly[0])) return false;
  for (let k = 1; k < poly.length; k++) if (inRing(x, y, poly[k])) return false;
  return true;
}

export function pointInGeometry(lng: number, lat: number, geom: Polygon | MultiPolygon): boolean {
  if (geom.type === 'Polygon') return inPolygon(lng, lat, geom.coordinates);
  return geom.coordinates.some((p) => inPolygon(lng, lat, p));
}

/** Finds the vecinal whose polygon contains the point (bbox pre-filter for speed). */
export function findVecinalAt(
  lng: number,
  lat: number,
  vecinales: VecinalFeature[],
  bboxes?: Map<string, BBox>,
): VecinalFeature | null {
  for (const f of vecinales) {
    const b = bboxes?.get(f.properties.id) ?? geometryBBox(f.geometry);
    if (lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) continue;
    if (pointInGeometry(lng, lat, f.geometry)) return f;
  }
  return null;
}

/* ------------------------------------------------------------ misc */

export function isPointFeature(f: Feature): f is Feature<Point> {
  return f.geometry?.type === 'Point';
}

export function isLineFeature(f: Feature): f is Feature<LineString> {
  return f.geometry?.type === 'LineString';
}

export function emptyCollection(): FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

export async function fetchGeoJSON<T extends FeatureCollection>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo cargar ${url} (${res.status})`);
  return (await res.json()) as T;
}

/** Corner coordinates for MapLibre `image` sources: [NW, NE, SE, SW] in WGS84 [lng, lat]. */
export type ImageCoordinates = [[number, number], [number, number], [number, number], [number, number]];

export interface RedesBounds {
  zoom: number;
  width: number;
  height: number;
  west: number;
  east: number;
  north: number;
  south: number;
  coordinates: ImageCoordinates;
}

export async function fetchJSON<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo cargar ${url} (${res.status})`);
  return (await res.json()) as T;
}
