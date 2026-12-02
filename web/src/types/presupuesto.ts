export interface PresupuestoData {
  metadata: {
    municipio: string;
    ejercicio: number;
    ordenanza: string;
    corte_ejecucion: string;
    fuentes: string[];
    fuentes_links?: Array<{ titulo: string; url: string }>;
    proyecto_2027_referencia: {
      total_millones: number;
      variacion_nominal_pct: number;
      inversion_social_millones: number;
      obras_municipales_millones: number;
      obras_con_provincia_millones: number;
    };
  };
  totales_gastos: {
    original: number;
    modificado: number;
    definitivo: number;
    ejecutado_3t: number;
    pagado_3t: number;
    saldo_pagar: number;
    administracion_central_original: number;
    emos_original: number;
    ampliaciones_3t: number;
  };
  caif_3t_2026: {
    periodo: string;
    ingresos_corrientes: number;
    gastos_corrientes: number;
    resultado_economico: number;
    recursos_capital: number;
    gastos_capital: number;
    inversion_real_directa: number;
    ingresos_totales: number;
    gastos_totales: number;
    resultado_financiero: number;
    resultado_primario: number;
    fuentes_financieras: number;
    colocacion_deuda: number;
    aplicaciones_financieras: number;
    financiamiento_neto: number;
    resultado_final_con_financiamiento: number;
    cheques_diferidos_vencer: number;
    deuda_flotante_a_pagar: number;
  };
  deuda_y_solvencia: {
    stock_total_ars_millones: number;
    deuda_en_pesos_millones: number;
    deuda_en_pesos_pct: number;
    deuda_en_dolares_usd: number;
    deuda_en_dolares_pct: number;
    meses_ingresos_para_cubrir: number;
    autonomia_fiscal_pct: number;
    apalancamiento_deuda_ingresos_pct: number;
    calificacion_largo_plazo: string;
    calificacion_letras_corto_plazo: string;
    programa_letras_autorizado_millones: number;
    alerta_fix_liquidez: string;
  };
  hallazgos_clave: Array<{
    id: string;
    titulo: string;
    severidad: 'critico' | 'alto' | 'medio';
    dato_principal: string;
    detalle: string;
    fuentes?: Array<{
      documento: string;
      referencia: string;
      url: string;
    }>;
  }>;
  recursos_resumen: Array<{
    code: string;
    name: string;
    origen: 'propio' | 'externo' | 'capital' | 'financiamiento';
    original: number;
    vigente: number;
    recaudado_3t: number;
  }>;
  tributarios_propios_detalle: Array<{
    code: string;
    name: string;
    original: number;
    vigente: number;
    recaudado_3t: number;
  }>;
  incisos_resumen: Array<{
    inciso: string;
    name: string;
    original: number;
    modificado: number;
    ejecutado_3t: number;
    pagado_3t: number;
  }>;
  finalidad_resumen: Array<{
    name: string;
    ejecutado_3t: number;
    pct: number;
    detalle: string;
  }>;
  top_partidas: Array<{
    code: string;
    inciso: string;
    name: string;
    ejecutado_3t: number;
    anualizado_est: number;
  }>;
  programas_operativos: Array<{
    code: string;
    name: string;
    area_code: string;
    area_name: string;
    subarea_name: string;
    finalidad: string;
    funcion_grupo: string;
    criticidad: 'esencial' | 'operativo' | 'gestion' | 'discrecional' | 'financiero';
    impacto_cierre: string;
    original: number;
    modificado: number;
    ejecutado_3t: number;
    personal_mod: number;
    personal_ejec_3t: number;
    personal_permanente_mod: number;
    personal_temporario_mod: number;
    horas_extras_anual_est: number;
    operativo_mod: number;
    capital_mod: number;
    deuda_y_figurativos_mod: number;
    pct_personal: number;
    pct_temporario: number;
    top_partidas: Array<{ code: string; name: string; ejecutado: number }>;
  }>;
  areas: Array<{
    code: string;
    name: string;
    original: number;
    modificado: number;
    ejecutado: number;
    pagado: number;
    saldo_pagar: number;
    incisos: Record<string, { original: number; modificado: number; ejecutado: number }>;
    subareas: Array<{
      code: string;
      name: string;
      original: number;
      modificado: number;
      ejecutado: number;
      programas: Array<{
        code: string;
        name: string;
        original: number;
        modificado: number;
        ejecutado: number;
        pagado: number;
        finalidades: string[];
        incisos: Array<{
          inciso: string;
          name: string;
          original: number;
          modificado: number;
          ejecutado: number;
        }>;
        top_partidas: Array<{
          code: string;
          name: string;
          ejecutado: number;
        }>;
      }>;
    }>;
  }>;
  simulador_base: {
    nota_metodologica: string;
    presupuesto_bruto_vigente: number;
    gastos_figurativos_internos: number;
    presupuesto_neto_vigente: number;
    ingresos_corrientes_vigentes: number;
    ingresos_propios_tributarios_vig: number;
    coparticipacion_vig: number;
    fop_vigente: number;
    comercio_industria_vig: number;
    bienes_capital_vigente: number;
    bienes_capital_ejecutado_anualizado: number;
    servicio_deuda_vigente: number;
    palancas_gasto: Array<{
      id: string;
      nombre: string;
      codigo: string;
      base_anual: number;
      ejecutado_9m: number;
      min_pct: number;
      max_pct: number;
      default_pct: number;
      sugerido_autosuficiencia_pct: number;
      descripcion: string;
    }>;
    costos_unitarios_obra: Array<{
      id: string;
      nombre: string;
      unidad: string;
      costo_ars: number;
      nota: string;
    }>;
  };
}
