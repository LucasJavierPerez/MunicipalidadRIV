export interface VecinalProps {
  id: string;
  codvec: number;
  nombre: string;
  centroid: [number, number];
  area_km2: number;
  zonificacion: string;
  calles_km_total: number;
  calles_km_pavimentado: number;
  calles_km_cordon_cuneta: number;
  calles_km_tierra_ripio: number;
  calles_km_sin_dato: number;
  pct_pavimentado: number;
  pct_tierra_relevado: number | null;
  pct_tierra_total: number;
  cuadras_total: number;
  cuadras_tierra_relevadas: number;
  pct_agua: number;
  pct_cloacas: number;
  pct_gas: number;
  pct_luminarias: number;
  deficit_servicios_pct: number;
  espacios_verdes_cant: number;
  espacios_verdes_ha: number;
  espacios_verdes_pct: number;
  escuelas_cant: number;
  salud_cant: number;
  dispensarios_cant: number;
  en_cobertura_dispensario: boolean;
  dispensario_cercano: string | null;
  dist_dispensario_km: number | null;
  comisarias_cant: number;
  dist_comisaria_km: number | null;
  indice_brecha: number;
}

export type PerfilUrbano =
  | 'Consolidado'
  | 'En Consolidación'
  | 'Déficit Vial'
  | 'Déficit Gas / Luz'
  | 'Déficit Sanitario'
  | 'Déficit Integral';

export interface MicrosectorProps {
  id: string;
  vecinal_id: string;
  vecinal_nombre: string;
  sector_label: string;
  nombre: string;
  perfil: PerfilUrbano;
  zonificacion: string;
  centroid: [number, number];
  manzanas_cant: number;
  area_ha: number;
  cuadras_est: number;
  cuadras_sin_pav: number;
  cuadras_sin_cloacas: number;
  cuadras_sin_agua: number;
  cuadras_sin_luz: number;
  pct_pavimentado: number;
  pct_cordon_cuneta: number;
  pct_tierra_total: number;
  pct_agua: number;
  pct_cloacas: number;
  pct_gas: number;
  pct_luminarias: number;
  deficit_servicios_pct: number;
  dist_dispensario_km: number;
  dist_comisaria_km: number;
  indice_brecha: number;
}

export type GranularidadMapa = 'vecinales' | 'microsectores';

export type CategoriaRelevamiento =
  | 'delincuencia'
  | 'calle_deteriorada'
  | 'falta_agua_cloacas'
  | 'falta_gas_alumbrado'
  | 'basural_higiene'
  | 'otro';

export type SeveridadRelevamiento = 'alta' | 'media' | 'baja';

export interface ReporteTerritorial {
  id: string;
  titulo: string;
  categoria: CategoriaRelevamiento;
  severidad: SeveridadRelevamiento;
  descripcion: string;
  vecinalId?: string;
  vecinalNombre?: string;
  lat: number;
  lng: number;
  fecha: string;
  fuente: string;
}

export type MapaLensId =
  | 'brecha_integral'
  | 'servicios_basicos'
  | 'estado_vial'
  | 'servicios_salud'
  | 'seguridad_cobertura'
  | 'espacios_verdes'
  | 'relevamiento_propio';
