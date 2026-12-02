/**
 * Zero-based program budgeting engine (Module 1 · "Programas y Personal").
 *
 * Pure, deterministic and auditable: every figure is derived from
 * `programas_operativos` (2026 budget, "modificado" = vigente) plus the
 * per-action coefficients declared in ACCIONES. No React, no I/O.
 *
 * Core idea: staff cannot be cut in a vacuum. Closing / merging a program saves
 * its operating cost AND its linked temporary staff, while permanent staff is
 * NOT deleted: it moves to a reassignable pool. Only the share of that pool the
 * user explicitly declares as "aprovechamiento" (attrition / substitution of
 * temp contracts) counts as cash savings. Cutting essential services lowers the
 * operational capacity gauge.
 */

import type { PresupuestoData } from '../types/presupuesto';
import { fmtM, fmtNum, fmtPct, normalizeText } from './formatters';

export type Programa = PresupuestoData['programas_operativos'][number];
export type Criticidad = Programa['criticidad'];

/* ------------------------------ actions ------------------------------ */

export type AccionPrograma = 'mantener' | 'eficiencia' | 'fusionar' | 'cerrar';

export const ACCIONES_ORDEN: AccionPrograma[] = ['mantener', 'eficiencia', 'fusionar', 'cerrar'];

export interface AccionParams {
  label: string;
  descripcion: string;
  /** Share (0-1) of `operativo_mod` saved. */
  cutOperativo: number;
  /** Share (0-1) of `personal_temporario_mod` saved. */
  cutTemporario: number;
  /** Share (0-1) of `personal_permanente_mod` moved to the reassignable pool. */
  permanenteAlPool: number;
  /** Residual operational capacity (0-1). */
  capacidad: number;
}

export const ACCIONES: Record<AccionPrograma, AccionParams> = {
  mantener: {
    label: 'Mantener',
    descripcion: 'Sin cambios: 100% de capacidad operativa.',
    cutOperativo: 0,
    cutTemporario: 0,
    permanenteAlPool: 0,
    capacidad: 1,
  },
  eficiencia: {
    label: 'Eficiencia',
    descripcion: '-20% operativo (compras y contratos), -15% temporarios (horas extra / desgaste). Servicio preservado (95%).',
    cutOperativo: 0.2,
    cutTemporario: 0.15,
    permanenteAlPool: 0,
    capacidad: 0.95,
  },
  fusionar: {
    label: 'Fusionar',
    descripcion:
      '-75% operativo, -100% temporarios. La planta permanente pasa al Pool Reasignable. Queda 35% de capacidad.',
    cutOperativo: 0.75,
    cutTemporario: 1,
    permanenteAlPool: 1,
    capacidad: 0.35,
  },
  cerrar: {
    label: 'Cerrar',
    descripcion:
      '-100% operativo y temporarios. La planta permanente pasa al Pool Reasignable. 0% de capacidad.',
    cutOperativo: 1,
    cutTemporario: 1,
    permanenteAlPool: 1,
    capacidad: 0,
  },
};

export const APROVECHAMIENTO_MIN = 0;
export const APROVECHAMIENTO_MAX = 60;

/** Financial / treasury obligations: never cuttable. */
export const isLocked = (p: Programa): boolean => p.criticidad === 'financiero';
export const LOCK_LABEL = 'Obligación financiera / tesoro — no recortable';

/** Programs whose cut breaks a citizen-facing service. */
export const isServicioCritico = (p: Programa): boolean => p.criticidad === 'esencial' || p.criticidad === 'operativo';

/** Functions considered essential for the workforce-realism indicator and alerts. */
export const FUNCIONES_ESENCIALES = [
  'Salud',
  'Obras y Servicios Urbanos',
  'Seguridad y Tránsito',
  'Agua y Cloacas (EMOS)',
] as const;
export const FUNCIONES_PERSONAL_ESENCIAL = ['Salud', 'Obras y Servicios Urbanos', 'Seguridad y Tránsito'] as const;

export const FUNCION_DEUDA = 'Deuda y Tesoro';

export const CRITICIDAD_LABEL: Record<Criticidad, string> = {
  discrecional: 'Discrecional',
  gestion: 'Gestión',
  operativo: 'Operativo',
  esencial: 'Esencial',
  financiero: 'Financiero',
};
export const CRITICIDAD_ORDEN: Criticidad[] = ['discrecional', 'gestion', 'operativo', 'esencial', 'financiero'];

export type AccionesMap = Record<string, AccionPrograma>;

/** Effective action of a program (locked programs are always `mantener`). */
export function accionDe(acciones: AccionesMap, p: Programa): AccionPrograma {
  return isLocked(p) ? 'mantener' : (acciones[p.code] ?? 'mantener');
}

/* ------------------------------ per-program effect ------------------------------ */

export interface EfectoPrograma {
  ahorroOperativo: number;
  ahorroTemporario: number;
  /** operativo + temporario (cash savings that do not depend on the global slider). */
  ahorroDirecto: number;
  permanenteAlPool: number;
  /** 0-1 */
  capacidad: number;
}

export function efectoPrograma(p: Programa, accion: AccionPrograma): EfectoPrograma {
  const a = ACCIONES[accion];
  const ahorroOperativo = p.operativo_mod * a.cutOperativo;
  const ahorroTemporario = p.personal_temporario_mod * a.cutTemporario;
  return {
    ahorroOperativo,
    ahorroTemporario,
    ahorroDirecto: ahorroOperativo + ahorroTemporario,
    permanenteAlPool: p.personal_permanente_mod * a.permanenteAlPool,
    capacidad: a.capacidad,
  };
}

/* ------------------------------ scenario ------------------------------ */

export interface CostosObra {
  pavimento: number;
  cloacasAgua: number;
}

export const COSTOS_OBRA_DEFAULT: CostosObra = { pavimento: 85_000_000, cloacasAgua: 26_000_000 };

export function costosObraDesdeData(data: PresupuestoData): CostosObra {
  const find = (id: string, fallback: number) =>
    data.simulador_base.costos_unitarios_obra.find((c) => c.id === id)?.costo_ars ?? fallback;
  return {
    pavimento: find('pavimento', COSTOS_OBRA_DEFAULT.pavimento),
    cloacasAgua: find('cloacas_agua', COSTOS_OBRA_DEFAULT.cloacasAgua),
  };
}

export type EstadoCapacidad = 'operativa' | 'tensa' | 'comprometida';

export const CAPACIDAD_OPERATIVA_MIN = 85;
export const CAPACIDAD_TENSA_MIN = 60;

export function estadoCapacidad(pct: number): EstadoCapacidad {
  if (pct >= CAPACIDAD_OPERATIVA_MIN - 1e-9) return 'operativa';
  if (pct >= CAPACIDAD_TENSA_MIN - 1e-9) return 'tensa';
  return 'comprometida';
}

export const ESTADO_LABEL: Record<EstadoCapacidad, string> = {
  operativa: 'Operativa',
  tensa: 'Tensa',
  comprometida: 'Comprometida',
};

export interface FuncionCapacidad {
  funcion: string;
  /** Budget-weighted capacity, 0-100. */
  capacidadPct: number;
  estado: EstadoCapacidad;
  presupuesto: number;
  programas: number;
  modificados: number;
}

export interface AlertaServicio {
  tipo: 'programa' | 'funcion';
  funcion: string;
  titulo: string;
  detalle: string;
  /** Only for `programa` alerts. */
  code?: string;
  accion?: AccionPrograma;
}

export interface ResultadoEscenario {
  ahorroOperativo: number;
  ahorroTemporario: number;
  /** Permanent payroll moved to the pool (ARS/year). */
  poolPlanta: number;
  aprovechamientoPct: number;
  ahorroPlanta: number;
  ahorroTotal: number;
  /** Savings that exist regardless of the slider. */
  ahorroDirecto: number;
  presupuestoBase: number;
  presupuestoNuevo: number;
  cuadrasPavimento: number;
  cuadrasAguaCloacas: number;
  /** Current temp payroll in Salud + Obras + Seguridad (baseline for the pool indicator). */
  temporarioEsencialActual: number;
  /** pool / temporarioEsencialActual * 100 (can exceed 100). */
  poolPctTemporarioEsencial: number;
  conteo: Record<AccionPrograma, number>;
  modificados: number;
  funciones: FuncionCapacidad[];
  capacidadGlobalPct: number;
  alertas: AlertaServicio[];
  /** Per-program effects, only for programs whose action is not `mantener`. */
  efectos: Record<string, EfectoPrograma>;
}

/** Functions shown in the semaphore (everything except Deuda y Tesoro), in a stable order. */
export function funcionesSemaforo(programas: Programa[]): string[] {
  const set = new Set<string>();
  for (const p of programas) if (p.funcion_grupo !== FUNCION_DEUDA) set.add(p.funcion_grupo);
  return [...set].sort((a, b) => a.localeCompare(b, 'es'));
}

export function computeEscenario(
  programas: Programa[],
  acciones: AccionesMap,
  aprovechamientoPct: number,
  costos: CostosObra = COSTOS_OBRA_DEFAULT,
): ResultadoEscenario {
  const aprov = Math.max(APROVECHAMIENTO_MIN, Math.min(APROVECHAMIENTO_MAX, aprovechamientoPct));
  const conteo: Record<AccionPrograma, number> = { mantener: 0, eficiencia: 0, fusionar: 0, cerrar: 0 };
  const efectos: Record<string, EfectoPrograma> = {};
  const alertas: AlertaServicio[] = [];

  let ahorroOperativo = 0;
  let ahorroTemporario = 0;
  let poolPlanta = 0;
  let presupuestoBase = 0;
  let temporarioEsencialActual = 0;

  const porFuncion = new Map<string, { peso: number; cap: number; n: number; mod: number }>();

  for (const p of programas) {
    const accion = accionDe(acciones, p);
    const e = efectoPrograma(p, accion);
    conteo[accion] += 1;
    presupuestoBase += p.modificado;
    if ((FUNCIONES_PERSONAL_ESENCIAL as readonly string[]).includes(p.funcion_grupo)) {
      temporarioEsencialActual += p.personal_temporario_mod;
    }
    if (accion !== 'mantener') {
      efectos[p.code] = e;
      ahorroOperativo += e.ahorroOperativo;
      ahorroTemporario += e.ahorroTemporario;
      poolPlanta += e.permanenteAlPool;
      if (p.criticidad === 'esencial' && (accion === 'fusionar' || accion === 'cerrar')) {
        alertas.push({
          tipo: 'programa',
          funcion: p.funcion_grupo,
          code: p.code,
          accion,
          titulo: `${accion === 'cerrar' ? 'Cierre' : 'Fusión'}: ${p.name}`,
          detalle: p.impacto_cierre,
        });
      }
    }
    if (p.funcion_grupo !== FUNCION_DEUDA) {
      const f = porFuncion.get(p.funcion_grupo) ?? { peso: 0, cap: 0, n: 0, mod: 0 };
      f.peso += p.modificado;
      f.cap += p.modificado * e.capacidad;
      f.n += 1;
      if (accion !== 'mantener') f.mod += 1;
      porFuncion.set(p.funcion_grupo, f);
    }
  }

  const funciones: FuncionCapacidad[] = funcionesSemaforo(programas).map((funcion) => {
    const f = porFuncion.get(funcion) ?? { peso: 0, cap: 0, n: 0, mod: 0 };
    const capacidadPct = f.peso > 0 ? (f.cap / f.peso) * 100 : 100;
    return {
      funcion,
      capacidadPct,
      estado: estadoCapacidad(capacidadPct),
      presupuesto: f.peso,
      programas: f.n,
      modificados: f.mod,
    };
  });

  for (const f of funciones) {
    if ((FUNCIONES_ESENCIALES as readonly string[]).includes(f.funcion) && f.capacidadPct < CAPACIDAD_OPERATIVA_MIN) {
      alertas.push({
        tipo: 'funcion',
        funcion: f.funcion,
        titulo: `${f.funcion}: capacidad ${fmtPct(f.capacidadPct, 0)} (${ESTADO_LABEL[f.estado].toLowerCase()})`,
        detalle: `La función esencial cae por debajo del umbral de ${CAPACIDAD_OPERATIVA_MIN}% con ${f.modificados} de ${f.programas} programas modificados.`,
      });
    }
  }

  const totalPeso = funciones.reduce((a, f) => a + f.presupuesto, 0);
  const capacidadGlobalPct =
    totalPeso > 0 ? funciones.reduce((a, f) => a + f.presupuesto * f.capacidadPct, 0) / totalPeso : 100;

  const ahorroPlanta = poolPlanta * (aprov / 100);
  const ahorroDirecto = ahorroOperativo + ahorroTemporario;
  const ahorroTotal = ahorroDirecto + ahorroPlanta;

  return {
    ahorroOperativo,
    ahorroTemporario,
    poolPlanta,
    aprovechamientoPct: aprov,
    ahorroPlanta,
    ahorroDirecto,
    ahorroTotal,
    presupuestoBase,
    presupuestoNuevo: presupuestoBase - ahorroTotal,
    cuadrasPavimento: costos.pavimento > 0 ? ahorroTotal / costos.pavimento : 0,
    cuadrasAguaCloacas: costos.cloacasAgua > 0 ? ahorroTotal / costos.cloacasAgua : 0,
    temporarioEsencialActual,
    poolPctTemporarioEsencial: temporarioEsencialActual > 0 ? (poolPlanta / temporarioEsencialActual) * 100 : 0,
    conteo,
    modificados: programas.length - conteo.mantener,
    funciones,
    capacidadGlobalPct,
    alertas,
    efectos,
  };
}

/* ------------------------------ presets ------------------------------ */

export type PresetId = 'foto' | 'poda' | 'fusion' | 'ciego';

export interface PresetInfo {
  id: PresetId;
  nombre: string;
  corto: string;
  descripcion: string;
  tone: 'slate' | 'emerald' | 'sky' | 'rose';
}

export const PRESETS: PresetInfo[] = [
  {
    id: 'foto',
    nombre: 'Foto Actual',
    corto: 'Foto Actual',
    descripcion: 'Todos los programas en "Mantener". Punto de partida.',
    tone: 'slate',
  },
  {
    id: 'poda',
    nombre: 'Poda Inteligente (Preserva Esenciales)',
    corto: 'Poda Inteligente',
    descripcion:
      'Cierra fundaciones, comunicación y protocolo; fusiona el resto de lo discrecional (Concejo y Defensoría solo eficiencia); eficiencia en Gestión e Higiene Urbana; todo lo esencial y operativo intacto.',
    tone: 'emerald',
  },
  {
    id: 'fusion',
    nombre: 'Fusión Administrativa Profunda',
    corto: 'Fusión Profunda',
    descripcion:
      'Poda Inteligente más fusión de programas de Gestión con ≥75% en personal y eficiencia en programas Operativos. Los servicios esenciales siguen intactos.',
    tone: 'sky',
  },
  {
    id: 'ciego',
    nombre: 'Alerta: Recorte a Ciegas',
    corto: 'Recorte a Ciegas',
    descripcion:
      'Fusión Profunda más cierres y fusiones en los grandes servicios esenciales (Seguridad Vial, Atención Primaria, Espacios Verdes, Higiene, Gestión Tributaria…). El semáforo se pone en rojo.',
    tone: 'rose',
  },
];

const KEYWORDS_CIERRE = [
  'FUNDACION',
  'COMUNICACION',
  'PRENSA',
  'PUBLICIDAD',
  'PROTOCOLO',
  'APOYO INSTITUCIONAL',
  'RELACIONES',
  'CONSEJO ECONOMICO',
].map(normalizeText);

const norm = (s: string) => normalizeText(s);

/** Constitutional bodies: Concejo Deliberante and Defensoría del Pueblo. */
export function esOrganoConstitucional(p: Programa): boolean {
  const txt = norm(`${p.area_name} ${p.name}`);
  return txt.includes('concejo') || txt.includes('defensoria');
}

function matchesCierre(p: Programa): boolean {
  const n = norm(p.name);
  if (n.includes('actividades centrales')) return false;
  return KEYWORDS_CIERRE.some((k) => n.includes(norm(k)));
}

/**
 * "Recorte a ciegas": named examples are closed (Seguridad Vial, Espacios Verdes)
 * and the rest of the large essential programs (>= $1.000 M, EMOS excluded: it runs
 * as its own entity) plus Gestión Tributaria are merged, with no regard for service impact.
 */
const CIEGO_CERRAR = ['04.02.0411.00', '04.02.0413.00', '03.01.0301.00'];
const CIEGO_FUSIONAR_NOMBRADOS = ['12.02.1211.00', '10.01.1001.00', '05.01.0503.00', '05.01.0502.00'];
const CIEGO_ESENCIAL_MIN = 1_000_000_000;
const FUNCION_EMOS = 'Agua y Cloacas (EMOS)';

const HIGIENE_URBANA = '03.01.0302.00';

export function buildPresetAcciones(id: PresetId, programas: Programa[]): AccionesMap {
  const out: AccionesMap = {};
  if (id === 'foto') return out;
  const profunda = id === 'fusion' || id === 'ciego';
  for (const p of programas) {
    if (isLocked(p)) continue;
    let a: AccionPrograma = 'mantener';
    if (p.criticidad === 'discrecional') {
      if (esOrganoConstitucional(p) || p.code === '01.99.0199.00') a = 'eficiencia';
      else if (matchesCierre(p)) a = 'cerrar';
      else a = 'fusionar';
    } else if (p.criticidad === 'gestion') {
      a = profunda && p.pct_personal >= 75 ? 'fusionar' : 'eficiencia';
    } else if (p.criticidad === 'operativo') {
      a = profunda ? 'eficiencia' : 'mantener';
    } else if (p.code === HIGIENE_URBANA) {
      a = 'eficiencia';
    }
    if (id === 'ciego') {
      if (CIEGO_CERRAR.includes(p.code)) a = 'cerrar';
      else if (
        CIEGO_FUSIONAR_NOMBRADOS.includes(p.code) ||
        (p.criticidad === 'esencial' && p.funcion_grupo !== FUNCION_EMOS && p.modificado >= CIEGO_ESENCIAL_MIN)
      ) {
        a = 'fusionar';
      }
    }
    if (a !== 'mantener') out[p.code] = a;
  }
  return out;
}

/** Returns the preset whose actions match exactly the current map, or null. */
export function detectPreset(acciones: AccionesMap, programas: Programa[]): PresetId | null {
  const clean = (m: AccionesMap) =>
    Object.entries(m)
      .filter(([, a]) => a !== 'mantener')
      .map(([c, a]) => `${c}:${a}`)
      .sort()
      .join('|');
  const cur = clean(acciones);
  for (const preset of PRESETS) {
    if (clean(buildPresetAcciones(preset.id, programas)) === cur) return preset.id;
  }
  return null;
}

/* ------------------------------ exporters ------------------------------ */

function csvCell(v: string | number): string {
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '';
  return /[",\n\r;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export const CSV_HEADERS = [
  'codigo',
  'programa',
  'secretaria',
  'subsecretaria',
  'finalidad',
  'funcion',
  'criticidad',
  'accion',
  'presupuesto_vigente',
  'planta_permanente',
  'personal_temporario',
  'operativo_servicios',
  'capital_obra',
  'deuda_figurativos',
  'pct_personal',
  'ahorro_operativo',
  'ahorro_temporario',
  'planta_al_pool',
  'capacidad_operativa_pct',
] as const;

export function buildCsvMatrix(programas: Programa[], acciones: AccionesMap): string {
  const rows: string[] = [CSV_HEADERS.join(',')];
  for (const p of programas) {
    const accion = accionDe(acciones, p);
    const e = efectoPrograma(p, accion);
    rows.push(
      [
        p.code,
        p.name,
        p.area_name,
        p.subarea_name,
        p.finalidad,
        p.funcion_grupo,
        p.criticidad,
        accion,
        p.modificado,
        p.personal_permanente_mod,
        p.personal_temporario_mod,
        p.operativo_mod,
        p.capital_mod,
        p.deuda_y_figurativos_mod,
        p.pct_personal,
        e.ahorroOperativo,
        e.ahorroTemporario,
        e.permanenteAlPool,
        e.capacidad * 100,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  // BOM so Excel opens UTF-8 (accents) correctly.
  return '﻿' + rows.join('\r\n') + '\r\n';
}

export function buildMarkdownPlan(
  programas: Programa[],
  acciones: AccionesMap,
  r: ResultadoEscenario,
  presetNombre: string | null,
  costos: CostosObra = COSTOS_OBRA_DEFAULT,
): string {
  const L: string[] = [];
  L.push('# Plan de Programas y Personal — Presupuesto 2026 Río Cuarto');
  L.push('');
  L.push(`_Escenario: ${presetNombre ?? 'Personalizado'} · ${r.modificados} de ${programas.length} programas modificados_`);
  L.push('');
  L.push('## Impacto fiscal anual');
  L.push('');
  L.push(`- **Ahorro total anual proyectado: ${fmtM(r.ahorroTotal)}** (${fmtPct((r.ahorroTotal / r.presupuestoBase) * 100, 2)} del presupuesto vigente de ${fmtM(r.presupuestoBase)})`);
  L.push(`  - Gasto operativo / servicios / transferencias: ${fmtM(r.ahorroOperativo)}`);
  L.push(`  - Personal temporario / contratado vinculado: ${fmtM(r.ahorroTemporario)}`);
  L.push(
    `  - Aprovechamiento de planta permanente liberada (${fmtNum(r.aprovechamientoPct, 0)}% del pool): ${fmtM(r.ahorroPlanta)}`,
  );
  L.push(
    `- Obra equivalente: ${fmtNum(r.cuadrasPavimento, 1)} cuadras de pavimento (${fmtM(costos.pavimento, 0)} c/u) o ${fmtNum(r.cuadrasAguaCloacas, 1)} cuadras de agua/cloacas (${fmtM(costos.cloacasAgua, 0)} c/u).`,
  );
  L.push('');
  L.push('## Pool de Planta Permanente Reasignable');
  L.push('');
  L.push(
    `- ${fmtM(r.poolPlanta)} / año de planta permanente liberada de programas fusionados o cerrados (no se despide: se reubica).`,
  );
  L.push(
    `- Equivale al ${fmtPct(r.poolPctTemporarioEsencial, 1)} del personal temporario actual en áreas esenciales (Salud, Obras y Seguridad: ${fmtM(r.temporarioEsencialActual)}).`,
  );
  L.push('');
  L.push('## Capacidad operativa por función');
  L.push('');
  L.push('| Función | Capacidad | Estado | Programas modificados |');
  L.push('|---|---:|---|---:|');
  for (const f of r.funciones) {
    L.push(`| ${f.funcion} | ${fmtPct(f.capacidadPct, 0)} | ${ESTADO_LABEL[f.estado]} | ${f.modificados}/${f.programas} |`);
  }
  L.push('');
  L.push(`Capacidad global ponderada: ${fmtPct(r.capacidadGlobalPct, 0)}.`);
  L.push('');
  if (r.alertas.length > 0) {
    L.push('## Alertas de servicio comprometido');
    L.push('');
    for (const a of r.alertas) L.push(`- **${a.titulo}** — ${a.detalle}`);
    L.push('');
  }
  const mod = programas
    .filter((p) => accionDe(acciones, p) !== 'mantener')
    .sort((a, b) => (r.efectos[b.code]?.ahorroDirecto ?? 0) - (r.efectos[a.code]?.ahorroDirecto ?? 0));
  L.push(`## Programas modificados (${mod.length})`);
  L.push('');
  if (mod.length === 0) {
    L.push('_Ninguno: se mantiene la foto actual._');
  } else {
    L.push('| Código | Programa | Criticidad | Acción | Ahorro directo | Planta al pool | Capacidad |');
    L.push('|---|---|---|---|---:|---:|---:|');
    for (const p of mod) {
      const e = r.efectos[p.code];
      L.push(
        `| ${p.code} | ${p.name.replace(/\|/g, '/')} | ${CRITICIDAD_LABEL[p.criticidad]} | ${ACCIONES[accionDe(acciones, p)].label} | ${fmtM(e.ahorroDirecto, 1)} | ${fmtM(e.permanenteAlPool, 1)} | ${fmtPct(e.capacidad * 100, 0)} |`,
      );
    }
  }
  L.push('');
  L.push('## Metodología');
  L.push('');
  L.push('- Base: presupuesto vigente 2026 por programa (192 programas). El crédito de Capital/Obra y Deuda/Figurativos no se recorta.');
  L.push('- Eficiencia: -20% operativo, -15% temporarios. Fusionar: -75% operativo, -100% temporarios. Cerrar: -100% operativo y temporarios.');
  L.push('- La planta permanente de programas fusionados/cerrados no se elimina: pasa al pool reasignable. Solo el % de aprovechamiento elegido cuenta como ahorro.');
  L.push('- Capacidad por función = promedio ponderado por presupuesto de la capacidad residual de cada programa (Mantener 100%, Eficiencia 95%, Fusionar 35%, Cerrar 0%).');
  return L.join('\n');
}
