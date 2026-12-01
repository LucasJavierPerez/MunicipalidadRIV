export type BasemapId = 'oscuro' | 'claro' | 'satelite';

export interface BasemapDef {
  id: BasemapId;
  label: string;
  short: string;
  tiles: string[];
  attribution: string;
  maxzoom: number;
  /** Paint tweaks so overlays stay legible on each basemap. */
  theme: {
    vecinalLine: string;
    vecinalLineOpacity: number;
    callesPav: string;
    labelColor: string;
    labelHalo: string;
  };
}

/**
 * NOTE: the CARTO raster endpoints (a.basemaps.cartocdn.com/dark_all|light_all) now answer every tile with an
 * "API KEY REQUIRED" watermark, so Oscuro/Claro use Esri's key-free Dark/Light Gray Canvas instead (same look).
 * Esri's gray canvases stop at z16; MapLibre over-zooms beyond that.
 */
export const BASEMAPS: BasemapDef[] = [
  {
    id: 'oscuro',
    label: 'Oscuro Técnico',
    short: 'Oscuro',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Esri, HERE, Garmin, © OpenStreetMap contributors',
    maxzoom: 16,
    theme: { vecinalLine: '#94a3b8', vecinalLineOpacity: 0.7, callesPav: '#64748b', labelColor: '#e2e8f0', labelHalo: '#0b0f14' },
  },
  {
    id: 'claro',
    label: 'Claro Cartográfico',
    short: 'Claro',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Esri, HERE, Garmin, © OpenStreetMap contributors',
    maxzoom: 16,
    theme: { vecinalLine: '#334155', vecinalLineOpacity: 0.75, callesPav: '#94a3b8', labelColor: '#0f172a', labelHalo: '#f8fafc' },
  },
  {
    id: 'satelite',
    label: 'Satélite',
    short: 'Satélite',
    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics',
    maxzoom: 19,
    theme: { vecinalLine: '#f8fafc', vecinalLineOpacity: 0.85, callesPav: '#e2e8f0', labelColor: '#ffffff', labelHalo: '#0b0f14' },
  },
];

export const BASEMAP_BY_ID = Object.fromEntries(BASEMAPS.map((b) => [b.id, b])) as Record<BasemapId, BasemapDef>;
