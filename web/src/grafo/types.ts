export type GroupKey =
  | 'inicio'
  | '01_Fuentes'
  | '02_Presupuesto'
  | '03_Territorio'
  | '04_Plan_de_Gobierno'
  | '05_Perfiles_y_Hallazgos';

export interface GrafoNode {
  id: string;
  label: string;
  fullTitle: string;
  group: GroupKey;
  tipo: string;
  path: string;
  meta?: Record<string, string>;
  content: string;
  outLinks: string[];
  degree: number;
}

export interface GrafoEdge {
  source: string;
  target: string;
}

export interface GrafoData {
  metadata: {
    titulo: string;
    total_notas: number;
    total_enlaces: number;
    vault_path: string;
  };
  nodes: GrafoNode[];
  edges: GrafoEdge[];
}

export interface GroupMeta {
  label: string;
  /** Short label used in compact badges. */
  short: string;
  color: string;
}

/** Colors mirror the `.obsidian/graph.json` color groups of the local vault. */
export const GROUP_META: Record<GroupKey, GroupMeta> = {
  '04_Plan_de_Gobierno': { label: 'Plan de Gobierno', short: 'Plan', color: '#f59e0b' },
  '05_Perfiles_y_Hallazgos': { label: 'Hallazgos y Perfiles', short: 'Hallazgo', color: '#f43f5e' },
  '02_Presupuesto': { label: 'Presupuesto y Tributos', short: 'Presupuesto', color: '#38bdf8' },
  '01_Fuentes': { label: 'Fuentes Oficiales', short: 'Fuente', color: '#a78bfa' },
  '03_Territorio': { label: '63 Barrios / Vecinales', short: 'Barrio', color: '#10b981' },
  inicio: { label: 'Índice', short: 'Índice', color: '#f8fafc' },
};

/** Display order of the category chips. */
export const GROUP_ORDER: GroupKey[] = [
  '04_Plan_de_Gobierno',
  '05_Perfiles_y_Hallazgos',
  '02_Presupuesto',
  '01_Fuentes',
  '03_Territorio',
  'inicio',
];

export const DEFAULT_NOTE_ID = '00_Inicio';

export function groupColor(group: GroupKey): string {
  return GROUP_META[group]?.color ?? '#94a3b8';
}

/** Appends a 2-digit hex alpha (0-255) to a `#rrggbb` color. */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
  return `${hex}${a.toString(16).padStart(2, '0')}`;
}
