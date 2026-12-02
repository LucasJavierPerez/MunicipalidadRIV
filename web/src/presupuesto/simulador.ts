/**
 * Pure, auditable math for the "Simulador de Autosuficiencia".
 * No React here: everything is derived from `PresupuestoData.simulador_base`
 * and `caif_3t_2026`, so every number in the UI can be reproduced by hand.
 *
 * All amounts are plain ARS (not millions) unless a name says otherwise.
 */
import type { PresupuestoData } from '../types/presupuesto';
import { ANUALIZACION, fmtM, fmtMSigned, fmtNum, fmtPct, fmtPctSigned, fmtUnits } from './formatters';

/** Cuadras oficiales sin pavimentar en las 63 vecinales de Río Cuarto según SIG Municipal + IDECOR (2.470 tramos = 321,3 km ≈ 3.212 cuadras de 100 m). */
export const CUADRAS_TIERRA_MAPA = 3212;

/** Fiscal levers (everything a preset can change). */
export interface FiscalLevers {
  /** pct per spending lever id (negative = cut). */
  gasto: Record<string, number>;
  /** Extra collection on Tributarios Propios, 0..+20. */
  cobrabilidad: number;
  /** Change in Contribución Comercio e Industria, -25..+15. */
  comercio: number;
  /** Stress on Coparticipación, -35..+15. */
  copart: number;
  /** Shield F.O.P. exclusively for real public works. */
  blindarFop: boolean;
  /** Share (0..100) of the net surplus assigned to works; the rest is kept as fiscal reserve. */
  destinoObra: number;
}

export interface ScenarioState extends FiscalLevers {
  /** Relative weights of the works allocation (auto-normalised to 100%). */
  pesos: Record<string, number>;
  /** Editable unit costs in ARS, by `costos_unitarios_obra.id`. */
  costos: Record<string, number>;
}

export type PresetId = 'base' | 'moderado' | 'profundo' | 'stress';

export const PRESETS: Array<{ id: PresetId; nombre: string; descripcion: string }> = [
  { id: 'base', nombre: 'Actual 2026 (Base)', descripcion: 'Sin cambios: así cierra el año con la estructura vigente.' },
  {
    id: 'moderado',
    nombre: 'Plan Autosuficiencia Moderado',
    descripcion: 'Recortes sugeridos en las 8 palancas + F.O.P. blindado + 5% de cobrabilidad.',
  },
  {
    id: 'profundo',
    nombre: 'Reforma Profunda + Alivio Comercial',
    descripcion: 'Recortes 1,5× + Comercio e Industria -15% + 10% de cobrabilidad + F.O.P. blindado.',
  },
  {
    id: 'stress',
    nombre: 'Stress Test: Caída Coparticipación -25%',
    descripcion: 'Recortes sugeridos, sin mejora de ingresos, con coparticipación -25%.',
  },
];

const DEFAULT_WEIGHTS: Record<string, number> = {
  pavimento: 35,
  cordon_cuneta: 20,
  cloacas_agua: 20,
  led_seguridad: 10,
  maquinaria: 15,
};

export function pluralUnidad(unidad: string, n: number): string {
  const one = Math.abs(n - 1) < 0.005;
  if (unidad === 'cuadra') return one ? 'cuadra' : 'cuadras';
  if (unidad === 'unidad') return one ? 'unidad' : 'unidades';
  return unidad;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function buildPresetLevers(data: PresupuestoData, id: PresetId): FiscalLevers {
  const levers = data.simulador_base.palancas_gasto;
  const gasto: Record<string, number> = {};
  for (const p of levers) {
    let pct = p.default_pct;
    if (id === 'moderado' || id === 'stress') pct = p.sugerido_autosuficiencia_pct;
    if (id === 'profundo') pct = clamp(Math.round(p.sugerido_autosuficiencia_pct * 1.5), p.min_pct, p.max_pct);
    if (id === 'base') pct = 0;
    gasto[p.id] = pct;
  }
  switch (id) {
    case 'moderado':
      return { gasto, cobrabilidad: 5, comercio: 0, copart: 0, blindarFop: true, destinoObra: 100 };
    case 'profundo':
      return { gasto, cobrabilidad: 10, comercio: -15, copart: 0, blindarFop: true, destinoObra: 100 };
    case 'stress':
      return { gasto, cobrabilidad: 0, comercio: 0, copart: -25, blindarFop: false, destinoObra: 100 };
    default:
      return { gasto, cobrabilidad: 0, comercio: 0, copart: 0, blindarFop: false, destinoObra: 100 };
  }
}

export function buildInitialState(data: PresupuestoData): ScenarioState {
  const pesos: Record<string, number> = {};
  const costos: Record<string, number> = {};
  for (const c of data.simulador_base.costos_unitarios_obra) {
    pesos[c.id] = DEFAULT_WEIGHTS[c.id] ?? 20;
    costos[c.id] = c.costo_ars;
  }
  return { ...buildPresetLevers(data, 'base'), pesos, costos };
}

export function leversKey(l: FiscalLevers): string {
  const g = Object.keys(l.gasto)
    .sort()
    .map((k) => `${k}:${l.gasto[k]}`)
    .join('|');
  return `${g}#${l.cobrabilidad}#${l.comercio}#${l.copart}#${l.blindarFop ? 1 : 0}#${l.destinoObra}`;
}

export function detectPreset(data: PresupuestoData, s: FiscalLevers): PresetId | null {
  const k = leversKey(s);
  for (const p of PRESETS) {
    if (leversKey(buildPresetLevers(data, p.id)) === k) return p.id;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Fiscal engine                                                       */
/* ------------------------------------------------------------------ */

export interface GastoItem {
  id: string;
  nombre: string;
  pct: number;
  base: number;
  /** Annual delta in ARS: negative = savings, positive = extra spending. */
  delta: number;
}

export interface ScenarioResult {
  gastoItems: GastoItem[];
  /** Positive = ahorro liberado (sum of cuts net of increases). */
  ahorroCorriente: number;

  deltaComercio: number;
  deltaCobrabilidad: number;
  deltaCopart: number;
  deltaIngresosPropios: number;
  deltaIngresosTotal: number;

  obraBase: number;
  /** Savings + revenue change, before closing the baseline cash gap. */
  excedenteBruto: number;
  /** Baseline annual cash gap that today is covered with Letras / floating debt. */
  brechaCajaBase: number;
  /** excedenteBruto - brechaCajaBase (may be negative). */
  excedenteNeto: number;
  /** Net surplus actually available (>= 0). */
  excedentePositivo: number;
  /** Extra amount reserved first for the F.O.P. shield (0 if off). */
  prioridadFop: number;
  obraExtra: number;
  reservaFiscal: number;
  obraNueva: number;
  multiplicador: number;

  /** Annual fiscal result before Letras: baseline (-gap) and simulated. */
  resultadoBase: number;
  resultadoSim: number;
  letrasEliminadas: boolean;
  /** Extra savings/revenue still needed to stop relying on Letras (0 if achieved). */
  faltanteLetras: number;
  letrasColocadas9m: number;

  fop: number;
  /** Part of the F.O.P. not reaching works today. */
  fopDesviado: number;
  fopCumple: boolean;
  fopFaltante: number;
  blindarFop: boolean;

  gastoCorrienteBase: number;
  gastoCorrienteSim: number;
  autonomiaBase: number;
  autonomiaSim: number;
}

export function computeScenario(data: PresupuestoData, s: FiscalLevers): ScenarioResult {
  const sb = data.simulador_base;
  const caif = data.caif_3t_2026;

  const gastoItems: GastoItem[] = sb.palancas_gasto.map((p) => {
    const pct = s.gasto[p.id] ?? 0;
    return { id: p.id, nombre: p.nombre, pct, base: p.base_anual, delta: (p.base_anual * pct) / 100 };
  });
  const ahorroCorriente = -gastoItems.reduce((a, g) => a + g.delta, 0);

  // Revenue: comercio first, then cobrabilidad on the already-adjusted tributarios propios.
  const deltaComercio = (sb.comercio_industria_vig * s.comercio) / 100;
  const deltaCobrabilidad = ((sb.ingresos_propios_tributarios_vig + deltaComercio) * s.cobrabilidad) / 100;
  const deltaCopart = (sb.coparticipacion_vig * s.copart) / 100;
  const deltaIngresosPropios = deltaComercio + deltaCobrabilidad;
  const deltaIngresosTotal = deltaIngresosPropios + deltaCopart;

  const obraBase = sb.bienes_capital_ejecutado_anualizado;
  const brechaCajaBase = Math.max(0, (caif.colocacion_deuda - caif.resultado_final_con_financiamiento) * ANUALIZACION);

  const excedenteBruto = ahorroCorriente + deltaIngresosTotal;
  const excedenteNeto = excedenteBruto - brechaCajaBase;
  const excedentePositivo = Math.max(0, excedenteNeto);

  const fop = sb.fop_vigente;
  const fopDesviado = Math.max(0, fop - obraBase);

  const obraPorDestino = (excedentePositivo * s.destinoObra) / 100;
  // Shield = first claim on the surplus: works must reach F.O.P. before any reserve is kept.
  const prioridadFop = s.blindarFop ? Math.min(excedentePositivo, fopDesviado) : 0;
  const obraExtra = Math.max(obraPorDestino, prioridadFop);
  const reservaFiscal = excedentePositivo - obraExtra;
  const obraNueva = obraBase + obraExtra;

  const resultadoBase = -brechaCajaBase;
  const resultadoSim = Math.min(0, excedenteNeto) + reservaFiscal;

  const gastoCorrienteBase = caif.gastos_corrientes * ANUALIZACION;
  const gastoCorrienteSim = gastoCorrienteBase - ahorroCorriente;

  const propiosBase = data.recursos_resumen.filter((r) => r.origen === 'propio').reduce((a, r) => a + r.vigente, 0);
  const gastoNetoBase = sb.presupuesto_neto_vigente;
  const autonomiaBase = (propiosBase / gastoNetoBase) * 100;
  const gastoNetoSim = gastoNetoBase - ahorroCorriente + obraExtra;
  const autonomiaSim = ((propiosBase + deltaIngresosPropios) / gastoNetoSim) * 100;

  return {
    gastoItems,
    ahorroCorriente,
    deltaComercio,
    deltaCobrabilidad,
    deltaCopart,
    deltaIngresosPropios,
    deltaIngresosTotal,
    obraBase,
    excedenteBruto,
    brechaCajaBase,
    excedenteNeto,
    excedentePositivo,
    prioridadFop,
    obraExtra,
    reservaFiscal,
    obraNueva,
    multiplicador: obraNueva / obraBase,
    resultadoBase,
    resultadoSim,
    letrasEliminadas: excedenteNeto >= 0,
    faltanteLetras: Math.max(0, -excedenteNeto),
    letrasColocadas9m: caif.colocacion_deuda,
    fop,
    fopDesviado,
    fopCumple: obraNueva >= fop,
    fopFaltante: Math.max(0, fop - obraNueva),
    blindarFop: s.blindarFop,
    gastoCorrienteBase,
    gastoCorrienteSim,
    autonomiaBase,
    autonomiaSim,
  };
}

/* ------------------------------------------------------------------ */
/* Works translator                                                    */
/* ------------------------------------------------------------------ */

export interface TranslatorItem {
  id: string;
  nombre: string;
  unidad: string;
  nota: string;
  costo: number;
  /** 0..100, normalised. */
  share: number;
  monto: number;
  unidades: number;
}

export function computeTranslator(data: PresupuestoData, s: ScenarioState, fund: number): TranslatorItem[] {
  const items = data.simulador_base.costos_unitarios_obra;
  const totalW = items.reduce((a, c) => a + Math.max(0, s.pesos[c.id] ?? 0), 0);
  return items.map((c) => {
    const w = Math.max(0, s.pesos[c.id] ?? 0);
    const share = totalW > 0 ? (w / totalW) * 100 : 0;
    const costo = s.costos[c.id] ?? c.costo_ars;
    const monto = (fund * share) / 100;
    return {
      id: c.id,
      nombre: c.nombre,
      unidad: c.unidad,
      nota: c.nota,
      costo,
      share,
      monto,
      unidades: costo > 0 ? monto / costo : 0,
    };
  });
}

export function tierraBenchmark(items: TranslatorItem[]) {
  const pav = items.find((i) => i.id === 'pavimento');
  const cuadras = pav?.unidades ?? 0;
  return {
    cuadras,
    pctCubierto: (cuadras / CUADRAS_TIERRA_MAPA) * 100,
    aniosParaCubrir: cuadras > 0 ? CUADRAS_TIERRA_MAPA / cuadras : Infinity,
  };
}

/* ------------------------------------------------------------------ */
/* Exports                                                             */
/* ------------------------------------------------------------------ */

export function buildMarkdownSummary(
  data: PresupuestoData,
  s: ScenarioState,
  r: ScenarioResult,
  t: TranslatorItem[],
  presetName: string | null,
): string {
  const bench = tierraBenchmark(t);
  const L: string[] = [];
  L.push(`# Proyecto de Gobierno — Autosuficiencia para Obras (Río Cuarto)`);
  L.push('');
  L.push(`**Escenario:** ${presetName ?? 'Personalizado'} · Base: Presupuesto vigente ${data.metadata.ejercicio}, ejecución al ${data.metadata.corte_ejecucion}`);
  L.push('');
  L.push(`## Resultado anual proyectado`);
  L.push(`- **Nuevo Fondo Anual de Obra Pública:** ${fmtM(r.obraNueva)} (${fmtNum(r.multiplicador, 1)}× vs ${fmtM(r.obraBase)} actuales)`);
  L.push(`- **Ahorro corriente liberado:** ${fmtMSigned(r.ahorroCorriente)}/año`);
  L.push(`- **Variación de ingresos:** ${fmtMSigned(r.deltaIngresosTotal)}/año`);
  L.push(`- **Resultado fiscal proyectado (antes de Letras):** ${fmtMSigned(r.resultadoSim)} (hoy ${fmtMSigned(r.resultadoBase)})`);
  L.push(`- **Autonomía real (propios / gasto neto):** ${fmtPct(r.autonomiaSim)} (hoy ${fmtPct(r.autonomiaBase)})`);
  L.push(
    `- **Dependencia de Letras del Tesoro:** ${
      r.letrasEliminadas ? 'eliminada' : `persiste (faltan ${fmtM(r.faltanteLetras)}/año)`
    } — hoy ${fmtM(r.letrasColocadas9m)} colocados en 9 meses`,
  );
  L.push(
    `- **Blindaje F.O.P. (${fmtM(r.fop)}):** ${
      r.blindarFop ? (r.fopCumple ? 'CUMPLE' : `NO CUMPLE (faltan ${fmtM(r.fopFaltante)})`) : 'no activado'
    }`,
  );
  L.push('');
  L.push(`## Palancas de gasto`);
  for (const g of r.gastoItems) {
    if (g.pct !== 0) L.push(`- ${g.nombre}: ${fmtPctSigned(g.pct, 0)} → ${fmtMSigned(g.delta)}/año`);
  }
  if (r.gastoItems.every((g) => g.pct === 0)) L.push(`- Sin cambios`);
  L.push('');
  L.push(`## Palancas de ingresos`);
  L.push(`- Cobrabilidad: ${fmtPctSigned(s.cobrabilidad, 0)} sobre tributarios propios → ${fmtMSigned(r.deltaCobrabilidad)}`);
  L.push(`- Comercio e Industria: ${fmtPctSigned(s.comercio, 0)} → ${fmtMSigned(r.deltaComercio)}`);
  L.push(`- Coparticipación: ${fmtPctSigned(s.copart, 0)} → ${fmtMSigned(r.deltaCopart)}`);
  L.push('');
  L.push(`## Cuenta (auditable)`);
  L.push(`1. Obra real anualizada hoy: ${fmtM(r.obraBase)}`);
  L.push(`2. + Ahorro corriente: ${fmtMSigned(r.ahorroCorriente)}`);
  L.push(`3. + Variación de ingresos: ${fmtMSigned(r.deltaIngresosTotal)}`);
  L.push(`4. − Brecha de caja actual (Letras + déficit final, anualizado): ${fmtM(r.brechaCajaBase)}`);
  L.push(`5. = Excedente neto: ${fmtMSigned(r.excedenteNeto)}`);
  L.push(`6. Obra adicional (${fmtNum(s.destinoObra, 0)}% del excedente${r.blindarFop ? ' + prioridad F.O.P.' : ''}): ${fmtM(r.obraExtra)}`);
  L.push(`7. **Nuevo fondo de obra = ${fmtM(r.obraNueva)}**`);
  L.push('');
  L.push(`## Traducción a obras reales`);
  for (const i of t) {
    L.push(`- ${i.nombre}: ${fmtNum(i.share, 0)}% (${fmtM(i.monto)}) a ${fmtM(i.costo, 1)}/${i.unidad} → **${fmtUnits(i.unidades)} ${pluralUnidad(i.unidad, i.unidades)}**`);
  }
  L.push(
    `- Equivale a pavimentar el ${fmtPct(bench.pctCubierto)} de las ~${CUADRAS_TIERRA_MAPA} cuadras de tierra relevadas en el Mapa de Río Cuarto` +
      (Number.isFinite(bench.aniosParaCubrir) ? ` (${fmtNum(bench.aniosParaCubrir, 1)} años a este ritmo)` : ''),
  );
  L.push('');
  L.push(`_Fuente: ${data.metadata.ordenanza}; Informe Trimestral 3T 2026. Montos anualizados ×4/3 cuando no hay techo anual propio._`);
  return L.join('\n');
}

export function buildScenarioJson(
  data: PresupuestoData,
  s: ScenarioState,
  r: ScenarioResult,
  t: TranslatorItem[],
  presetName: string | null,
): string {
  const payload = {
    generado: new Date().toISOString(),
    municipio: data.metadata.municipio,
    ejercicio: data.metadata.ejercicio,
    corte_ejecucion: data.metadata.corte_ejecucion,
    escenario: presetName ?? 'Personalizado',
    parametros: {
      palancas_gasto_pct: s.gasto,
      cobrabilidad_pct: s.cobrabilidad,
      comercio_industria_pct: s.comercio,
      coparticipacion_pct: s.copart,
      blindar_fop: s.blindarFop,
      destino_excedente_a_obra_pct: s.destinoObra,
      reparto_obra_pesos: s.pesos,
      costos_unitarios_ars: s.costos,
    },
    resultados_ars_anuales: {
      obra_real_anualizada_base: r.obraBase,
      ahorro_corriente_liberado: r.ahorroCorriente,
      variacion_ingresos: {
        comercio: r.deltaComercio,
        cobrabilidad: r.deltaCobrabilidad,
        coparticipacion: r.deltaCopart,
        total: r.deltaIngresosTotal,
      },
      brecha_caja_base: r.brechaCajaBase,
      excedente_neto: r.excedenteNeto,
      obra_adicional: r.obraExtra,
      reserva_fiscal: r.reservaFiscal,
      nuevo_fondo_obra_publica: r.obraNueva,
      multiplicador_vs_actual: r.multiplicador,
      resultado_fiscal_proyectado: r.resultadoSim,
      resultado_fiscal_base: r.resultadoBase,
      autonomia_real_pct: r.autonomiaSim,
      autonomia_real_base_pct: r.autonomiaBase,
      letras_eliminadas: r.letrasEliminadas,
      fop_blindado: r.blindarFop,
      fop_cumple: r.fopCumple,
    },
    traduccion_obras: t.map((i) => ({
      id: i.id,
      nombre: i.nombre,
      unidad: i.unidad,
      porcentaje: Number(i.share.toFixed(2)),
      monto_ars: Math.round(i.monto),
      costo_unitario_ars: i.costo,
      unidades: Number(i.unidades.toFixed(2)),
    })),
    benchmark_mapa: {
      cuadras_tierra_relevadas: CUADRAS_TIERRA_MAPA,
      pct_cubierto_con_pavimento: Number(tierraBenchmark(t).pctCubierto.toFixed(2)),
    },
    nota_metodologica: data.simulador_base.nota_metodologica,
  };
  return JSON.stringify(payload, null, 2);
}
