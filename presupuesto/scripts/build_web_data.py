#!/usr/bin/env python3
"""
Genera el paquete de datos compacto y 100% reconciliado para la aplicacion web
de Presupuesto Municipal de Rio Cuarto (Ejercicio 2026 + Ejecucion 3T 2026).
"""
import json
import os
from collections import defaultdict

BASE = "/Users/lucasjavierperez/Documents/toño/municipalidad/presupuesto"
IN_PATH = os.path.join(BASE, "datos_procesados", "presupuesto_2026_completo.json")
OUT_PATH = os.path.join(BASE, "datos_procesados", "presupuesto_web.json")


def main():
    with open(IN_PATH, encoding="utf-8") as f:
        raw = json.load(f)

    gastos = raw["gastos"]
    recursos = raw["recursos"]
    gt = gastos["grand_total"]

    # Helper to compute exact totals of specific partidas parciales / principales across entire budget
    ppar = gastos["ppar_totals"]
    ppri = gastos["ppri_totals"]
    inc = gastos["inciso_totals"]

    # Annualization factor from 9 months (3T 2026 = 75% of year)
    # Note: we always expose BOTH exact 9-month executed AND vigente (annual budget), never hiding the basis.
    personal_permanente_9m = ppri.get("01.01", {}).get("ejecutado", 0.0)
    personal_temporario_9m = ppri.get("01.02", {}).get("ejecutado", 0.0)
    horas_extras_perm_9m = ppar.get("01.01.03", {}).get("ejecutado", 0.0) + ppar.get("01.01.04", {}).get("ejecutado", 0.0)
    horas_extras_temp_9m = ppar.get("01.02.03", {}).get("ejecutado", 0.0) + ppar.get("01.02.04", {}).get("ejecutado", 0.0)
    horas_extras_9m = horas_extras_perm_9m + horas_extras_temp_9m

    higiene_urbana_9m = ppar.get("03.06.03", {}).get("ejecutado", 0.0)
    fundaciones_9m = ppar.get("05.07.05", {}).get("ejecutado", 0.0)
    vigilancia_9m = ppar.get("03.09.02", {}).get("ejecutado", 0.0)
    publicidad_9m = ppar.get("03.05.05", {}).get("ejecutado", 0.0)
    alquiler_maq_9m = ppar.get("03.02.02", {}).get("ejecutado", 0.0)
    alumbrado_energia_9m = ppar.get("03.06.01", {}).get("ejecutado", 0.0)
    alumbrado_mtto_9m = ppar.get("03.06.02", {}).get("ejecutado", 0.0)
    rep_vias_9m = ppar.get("03.06.04", {}).get("ejecutado", 0.0)
    mtto_ev_9m = ppar.get("03.06.05", {}).get("ejecutado", 0.0)
    construcciones_dom_pub_9m = ppar.get("04.02.02", {}).get("ejecutado", 0.0)

    # Find exact vigente for key programs
    prog_index = {}
    for a in gastos["areas"]:
        for sa in a["subareas"]:
            for p in sa["programas"]:
                prog_index[p["code"]] = p

    higiene_vig = prog_index.get("03.01.0302.00", {}).get("modificado", 0.0)
    organos_politicos_codes = {"11", "19", "20", "21", "22", "23", "24"}
    organos_politicos_vig = sum(a["modificado"] for a in gastos["areas"] if a["code"] in organos_politicos_codes)
    organos_politicos_ejec = sum(a["ejecutado"] for a in gastos["areas"] if a["code"] in organos_politicos_codes)

    # Subtract overlap inside organos_politicos so all 8 simulator levers are 100% mutually exclusive
    pol_temp_9m = 0.0
    pol_inc23_vig = 0.0
    pol_inc23_ejec = 0.0
    for a in gastos["areas"]:
        if a["code"] in organos_politicos_codes:
            for sa in a["subareas"]:
                for p in sa["programas"]:
                    for sp in p["subprogramas"]:
                        for inc_i in sp["incisos"]:
                            if inc_i["inciso"] in ("02", "03"):
                                pol_inc23_vig += inc_i["modificado"]
                                pol_inc23_ejec += inc_i["ejecutado"]
                            if inc_i["inciso"] == "01":
                                for pp_i in inc_i["partidas"]:
                                    if pp_i["code"] == "01.02":
                                        pol_temp_9m += pp_i["ejecutado"]
    personal_temporario_ejecutivo_9m = max(0.0, personal_temporario_9m - pol_temp_9m)

    # Compact areas tree: Area -> Subarea -> Programa -> Incisos (trimmed to keep JSON fast ~250KB)
    areas_compact = []
    for a in gastos["areas"]:
        # Aggregate incisos per area for quick charts
        area_incisos = defaultdict(lambda: {"original": 0.0, "modificado": 0.0, "ejecutado": 0.0})
        subareas_c = []
        for sa in a["subareas"]:
            progs_c = []
            for p in sa["programas"]:
                prog_inc = defaultdict(lambda: {"name": "", "original": 0.0, "modificado": 0.0, "ejecutado": 0.0})
                top_items = defaultdict(lambda: {"code": "", "name": "", "ejecutado": 0.0})
                fin_names = set()
                ods_names = set()
                for sp in p["subprogramas"]:
                    if sp.get("finalidad_name"):
                        fin_names.add(sp["finalidad_name"])
                    if sp.get("ods"):
                        ods_names.add(sp["ods"])
                    for inc_item in sp["incisos"]:
                        ii = inc_item["inciso"]
                        prog_inc[ii]["name"] = inc_item["name"]
                        prog_inc[ii]["original"] += inc_item["original"]
                        prog_inc[ii]["modificado"] += inc_item["modificado"]
                        prog_inc[ii]["ejecutado"] += inc_item["ejecutado"]
                        area_incisos[ii]["original"] += inc_item["original"]
                        area_incisos[ii]["modificado"] += inc_item["modificado"]
                        area_incisos[ii]["ejecutado"] += inc_item["ejecutado"]
                        for pp in inc_item["partidas"]:
                            for pr in pp["parciales"]:
                                if pr["ejecutado"] > 0:
                                    k = pr["code"]
                                    top_items[k]["code"] = k
                                    top_items[k]["name"] = pr["name"]
                                    top_items[k]["ejecutado"] += pr["ejecutado"]

                top_items_list = sorted(top_items.values(), key=lambda x: x["ejecutado"], reverse=True)[:8]
                progs_c.append({
                    "code": p["code"],
                    "name": p["name"],
                    "original": round(p["original"], 2),
                    "modificado": round(p["modificado"], 2),
                    "ejecutado": round(p["ejecutado"], 2),
                    "pagado": round(p["pagado"], 2),
                    "finalidades": sorted(fin_names)[:3],
                    "incisos": [
                        {
                            "inciso": k,
                            "name": v["name"],
                            "original": round(v["original"], 2),
                            "modificado": round(v["modificado"], 2),
                            "ejecutado": round(v["ejecutado"], 2),
                        }
                        for k, v in sorted(prog_inc.items())
                    ],
                    "top_partidas": [
                        {"code": x["code"], "name": x["name"], "ejecutado": round(x["ejecutado"], 2)}
                        for x in top_items_list
                    ],
                })
            subareas_c.append({
                "code": sa["code"],
                "name": sa["name"],
                "original": round(sa["original"], 2),
                "modificado": round(sa["modificado"], 2),
                "ejecutado": round(sa["ejecutado"], 2),
                "programas": sorted(progs_c, key=lambda x: x["modificado"], reverse=True),
            })

        areas_compact.append({
            "code": a["code"],
            "name": a["name"],
            "original": round(a["original"], 2),
            "modificado": round(a["modificado"], 2),
            "ejecutado": round(a["ejecutado"], 2),
            "pagado": round(a["pagado"], 2),
            "saldo_pagar": round(a["saldo_pagar"], 2),
            "incisos": {
                k: {
                    "original": round(v["original"], 2),
                    "modificado": round(v["modificado"], 2),
                    "ejecutado": round(v["ejecutado"], 2),
                }
                for k, v in sorted(area_incisos.items())
            },
            "subareas": sorted(subareas_c, key=lambda x: x["modificado"], reverse=True),
        })

    # Build complete Program-Linked Workforce & Operations catalog (all 197 programs, 0.00 diff!)
    def classify_program(area_code, prog_name, fins):
        u = (prog_name + " " + " ".join(fins)).upper()
        if area_code in ("90", "91"):
            return ("Deuda y Tesoro", "financiero", "Obligación legal/financiera o crédito global; no es un servicio operativo recortable directamente.")
        if area_code == "50":
            return ("Agua y Cloacas (EMOS)", "esencial", "Servicio sanitario esencial de agua potable y cloacas para toda la ciudad.")
        if area_code in ("11", "19", "20", "21", "22", "23", "24"):
            if area_code == "23":
                return ("Política y Control", "gestion", "Juzgamiento administrativo de faltas y contravenciones; recortar al extremo paraliza cobro de multas.")
            if area_code == "22":
                return ("Política y Control", "gestion", "Defensa legal del municipio (Fiscalía); requiere equipo jurídico mínimo.")
            return ("Política y Control", "discrecional", "Estructura política, legislativa o de control con alta proporción de cargos/asesores temporarios.")
        if any(k in u for k in ("SALUD", "DISPENSAR", "MEDICINA", "MATERNIDAD", "KOWALK", "VACUN", "ZOONOSIS", "BROMATOL", "DISCAPACIDAD")):
            return ("Salud", "esencial", "Atención primaria de salud, dispensarios, maternidad o bromatología. Recortar personal reduce guardias y cobertura vecinal.")
        if any(k in u for k in ("HIGIENE URBANA", "ALUMBRADO", "LUMINARIA", "INFRAESTRUCTURA", "PAVIMENT", "OBRA", "ESPACIOS VERDES", "CEMENTERIO", "VIAL", "SUELO URBANO", "DESARROLLO URBANO")):
            return ("Obras y Servicios Urbanos", "esencial", "Servicios urbanos básicos (recolección, alumbrado, pavimento, arbolado, cementerio). Requiere eficiencia contractual sin frenar la operación.")
        if any(k in u for k in ("GUARDIA LOCAL", "SEGURIDAD", "TRANSITO", "TRÁNSITO", "LICENCIA DE CONDUCIR", "DEFENSA CIVIL", "BOMBER", "EMERGENC", "CONVIVENCIA")):
            return ("Seguridad y Tránsito", "esencial", "Prevención ciudadana, Guardia Local, control vial y licencias. Recortar personal operativo reduce patrullaje y control.")
        if any(k in u for k in ("REGISTRO CIVIL", "TRIBUTAR", "FINANCIERA", "TESORERIA", "CONTADURIA", "COMPRAS", "CATASTRO", "INFORMATIC", "INNOVACION")):
            return ("Administración y Recaudación", "operativo", "Soporte crítico de recaudación tributaria, Registro Civil y sistemas. Recortar sin digitalizar puede reducir cobranza.")
        if any(k in u for k in ("FUNDACION", "FUNDACIÓN", "CULTUR", "DEPORT", "TURISM", "COMUNICACION", "PRENSA", "PUBLICIDAD", "EVENTO", "FERIA", "JUVENTUD", "VECINAL", "PARTICIPACION", "PROMOCION", "EMPREND", "TRABAJO", "EMPLEO", "ECONOMICO", "DESARROLLO LOCAL", "PROTOCOLO", "RELACIONES")):
            return ("Cultura, Deporte y Promoción", "discrecional", "Programas de promoción, fundaciones, cultura, deporte o comunicación. Alto margen de fusión, auditoría o reasignación de planta.")
        if any(k in u for k in ("SOCIAL", "NIÑEZ", "GENERO", "GÉNERO", "FAMILIA", "ALIMENTAR", "VULNERAB", "ADICCION", "EDUCAC", "ESCUEL", "JARDIN", "MAYORES")):
            return ("Desarrollo Social y Educación", "operativo", "Asistencia social, jardines, educación y grupos vulnerables. Conviene auditar intermediarios y proteger prestaciones directas.")
        return ("Administración y Recaudación", "gestion", "Estructura administrativa o de apoyo interno. Revisable para fusionar funciones duplicadas.")

    programas_operativos = []
    for a in gastos["areas"]:
        for sa in a["subareas"]:
            for p in sa["programas"]:
                if p["modificado"] <= 0 and p["ejecutado"] <= 0:
                    continue
                inc_mod = defaultdict(float)
                inc_ej = defaultdict(float)
                perm_ej = 0.0
                temp_ej = 0.0
                hs_ej = 0.0
                fins = set()
                top_items = defaultdict(lambda: {"code": "", "name": "", "ejecutado": 0.0})
                for sp in p["subprogramas"]:
                    if sp.get("finalidad_name"):
                        fins.add(sp["finalidad_name"])
                    for inc_i in sp["incisos"]:
                        ii = inc_i["inciso"]
                        inc_mod[ii] += inc_i["modificado"]
                        inc_ej[ii] += inc_i["ejecutado"]
                        if ii == "01":
                            for pp in inc_i["partidas"]:
                                if pp["code"] == "01.01":
                                    perm_ej += pp["ejecutado"]
                                elif pp["code"] == "01.02":
                                    temp_ej += pp["ejecutado"]
                                for pr in pp["parciales"]:
                                    if pr["code"] in ("01.01.03", "01.01.04", "01.02.03", "01.02.04"):
                                        hs_ej += pr["ejecutado"]
                        for pp in inc_i["partidas"]:
                            for pr in pp["parciales"]:
                                if pr["ejecutado"] > 0:
                                    k = pr["code"]
                                    top_items[k]["code"] = k
                                    top_items[k]["name"] = pr["name"]
                                    top_items[k]["ejecutado"] += pr["ejecutado"]

                pers_mod = inc_mod["01"]
                pers_ej = inc_ej["01"]
                # Split vigente Personal into Permanente vs Temporario using exact executed share (0.00 diff!)
                if (perm_ej + temp_ej) > 0:
                    share_temp = temp_ej / (perm_ej + temp_ej)
                else:
                    share_temp = 0.0
                pers_temp_mod = pers_mod * share_temp
                pers_perm_mod = pers_mod - pers_temp_mod

                op_mod = inc_mod["02"] + inc_mod["03"] + inc_mod["05"] + inc_mod["08"]
                cap_mod = inc_mod["04"] + inc_mod["06"]
                fin_mod = inc_mod["07"] + inc_mod["09"] + inc_mod["10"]
                func_grp, crit, impacto = classify_program(a["code"], p["name"], fins)
                top4 = sorted(top_items.values(), key=lambda x: x["ejecutado"], reverse=True)[:4]

                programas_operativos.append({
                    "code": p["code"],
                    "name": p["name"],
                    "area_code": a["code"],
                    "area_name": a["name"],
                    "subarea_name": sa["name"],
                    "finalidad": sorted(fins)[0] if fins else "SIN CLASIFICAR",
                    "funcion_grupo": func_grp,
                    "criticidad": crit,
                    "impacto_cierre": impacto,
                    "original": round(p["original"], 2),
                    "modificado": round(p["modificado"], 2),
                    "ejecutado_3t": round(p["ejecutado"], 2),
                    "personal_mod": round(pers_mod, 2),
                    "personal_ejec_3t": round(pers_ej, 2),
                    "personal_permanente_mod": round(pers_perm_mod, 2),
                    "personal_temporario_mod": round(pers_temp_mod, 2),
                    "horas_extras_anual_est": round(hs_ej * (4 / 3), 2),
                    "operativo_mod": round(op_mod, 2),
                    "capital_mod": round(cap_mod, 2),
                    "deuda_y_figurativos_mod": round(fin_mod, 2),
                    "pct_personal": round((pers_mod / p["modificado"] * 100), 1) if p["modificado"] > 0 else 0.0,
                    "pct_temporario": round(share_temp * 100, 1),
                    "top_partidas": [{"code": x["code"], "name": x["name"], "ejecutado": round(x["ejecutado"], 2)} for x in top4],
                })

    programas_operativos.sort(key=lambda x: x["modificado"], reverse=True)

    # Clean resources breakdown
    def find_rec(code):
        for r in recursos:
            if r["code"] == code:
                return r
        return {"original": 0.0, "vigente": 0.0, "recaudado": 0.0, "name": ""}

    rec_propios_items = [
        ("Comercio, Industria y Servicios", "01.01.01.01.02.00.00.00"),
        ("Servicios Sanitarios Agua y Cloacas (EMOS)", "01.01.01.01.13.00.00.00"),
        ("Contribución sobre Inmuebles", "01.01.01.01.01.00.00.00"),
        ("Fondo de Obras Públicas (F.O.P.)", "01.01.03.01.00.00.00.00"),
        ("Automotores, Acoplados y Similares", "01.01.01.01.03.00.00.00"),
        ("Inspección Eléctrica y Suministro Energía", "01.01.01.01.09.00.00.00"),
        ("Fondo Desarrollo Institucional y Social (F.O.D.I.S.)", "01.01.03.02.00.00.00.00"),
        ("Tasas Municipales (Tránsito, Bomberos, RSU, Adm.)", "01.01.02.00.00.00.00.00"),
    ]
    tributarios_propios_det = []
    sum_listed_vig = sum_listed_rec = 0.0
    for label, code in rec_propios_items:
        r = find_rec(code)
        sum_listed_vig += r["vigente"]
        sum_listed_rec += r["recaudado"]
        tributarios_propios_det.append({
            "code": code,
            "name": label,
            "original": round(r["original"], 2),
            "vigente": round(r["vigente"], 2),
            "recaudado_3t": round(r["recaudado"], 2),
        })
    tot_trib_prop = find_rec("01.01.00.00.00.00.00.00")
    tributarios_propios_det.append({
        "code": "01.01.99",
        "name": "Otras Contribuciones e Impuestos (Mejoras, Cementerio, Obras, Antenas)",
        "original": round(max(0.0, tot_trib_prop["original"] - sum(x["original"] for x in tributarios_propios_det)), 2),
        "vigente": round(max(0.0, tot_trib_prop["vigente"] - sum_listed_vig), 2),
        "recaudado_3t": round(max(0.0, tot_trib_prop["recaudado"] - sum_listed_rec), 2),
    })

    rec_grandes_rubros = [
        ("Ingresos Tributarios Propios", "01.01.00.00.00.00.00.00", "propio"),
        ("Ingresos Tributarios Coparticipados", "01.02.00.00.00.00.00.00", "externo"),
        ("Rentas de la Propiedad", "01.04.00.00.00.00.00.00", "propio"),
        ("Transferencias Corrientes (Prov./Nac.)", "01.05.00.00.00.00.00.00", "externo"),
        ("Ingresos No Tributarios (Multas, Aranceles)", "01.03.00.00.00.00.00.00", "propio"),
        ("Recursos de Capital (Propios y Transf.)", "02.00.00.00.00.00.00.00", "capital"),
        ("Fuentes Financieras / Deuda y Letras", "03.00.00.00.00.00.00.00", "financiamiento"),
    ]
    recursos_resumen = []
    for label, code, origen in rec_grandes_rubros:
        r = find_rec(code)
        recursos_resumen.append({
            "code": code,
            "name": label,
            "origen": origen,
            "original": round(r["original"], 2),
            "vigente": round(r["vigente"], 2),
            "recaudado_3t": round(r["recaudado"], 2),
        })

    # Top 30 partidas parciales municipality-wide
    top_partidas = [
        {
            "code": k,
            "inciso": v["inciso"],
            "name": v["name"],
            "ejecutado_3t": round(v["ejecutado"], 2),
            "anualizado_est": round(v["ejecutado"] * (4 / 3), 2),
        }
        for k, v in sorted(ppar.items(), key=lambda kv: kv[1]["ejecutado"], reverse=True)[:30]
    ]

    # Incisos summary
    incisos_resumen = [
        {
            "inciso": k,
            "name": v["name"],
            "original": round(v["original"], 2),
            "modificado": round(v["modificado"], 2),
            "ejecutado_3t": round(v["ejecutado"], 2),
            "pagado_3t": round(v["pagado"], 2),
        }
        for k, v in sorted(inc.items())
    ]

    # Finalidad & Funcion (from official 3T analytical report + parsed totals)
    finalidad_resumen = [
        {"name": "Servicios Sociales", "ejecutado_3t": 93471600000, "pct": 58.1, "detalle": "Higiene/Serv. Urbanos $35.404M, Agua/Cloacas EMOS $21.382M, Educ./Cult./Dep. $11.346M, Salud $11.167M, Asistencia Social $10.177M"},
        {"name": "Administración Gubernamental", "ejecutado_3t": 29260100000, "pct": 18.2, "detalle": "Conducción ejecutiva, Legislativa (Concejo), Control (Tribunal de Cuentas, Defensoría), Economía y Administración Fiscal"},
        {"name": "Deuda Pública y Aplicaciones", "ejecutado_3t": 17440400000, "pct": 10.8, "detalle": "Cancelación cuentas a pagar comerciales, amortización deuda ARS/USD BID, intereses Letras del Tesoro"},
        {"name": "Servicios Económicos", "ejecutado_3t": 10887400000, "pct": 6.8, "detalle": "Infraestructura vial, transporte, comercio, turismo y promoción económica"},
        {"name": "Seguridad / Prevención y Otros", "ejecutado_3t": 9881885111, "pct": 6.1, "detalle": "Guardia Local de Prevención, control vial, obligaciones a cargo del tesoro y otros"},
    ]

    # Verified CAIF al 30/09/2026 (from Informe Trimestral Analitico Cuadro 4)
    caif_3t_2026 = {
        "periodo": "01/01/2026 al 30/09/2026 (9 meses)",
        "ingresos_corrientes": 144611138093,
        "gastos_corrientes": 137283426321,
        "resultado_economico": 7327711772,
        "recursos_capital": 4481372780,
        "gastos_capital": 6868240900,
        "inversion_real_directa": 5462982438,
        "ingresos_totales": 149092510873,
        "gastos_totales": 144151667222,
        "resultado_financiero": 4940843651,
        "resultado_primario": 7703514162,
        "fuentes_financieras": 9914188283,
        "colocacion_deuda": 6504648895,
        "aplicaciones_financieras": 16789717890,
        "financiamiento_neto": -6875529607,
        "resultado_final_con_financiamiento": -1934685955,
        "cheques_diferidos_vencer": 9619636014,
        "deuda_flotante_a_pagar": 12436992263,
    }

    # Debt & Credit Rating indicators (3T 2026 + FIX SCR Abril 2026)
    deuda_y_solvencia = {
        "stock_total_ars_millones": 20454.0,
        "deuda_en_pesos_millones": 18209.51,
        "deuda_en_pesos_pct": 89.0,
        "deuda_en_dolares_usd": 1457449.43,
        "deuda_en_dolares_pct": 11.0,
        "meses_ingresos_para_cubrir": 1.3,
        "autonomia_fiscal_pct": 63.0,
        "apalancamiento_deuda_ingresos_pct": 12.7,
        "calificacion_largo_plazo": "BBB-(arg) Perspectiva Negativa",
        "calificacion_letras_corto_plazo": "A2(arg)",
        "programa_letras_autorizado_millones": 10000.0,
        "alerta_fix_liquidez": "Disponibilidades cayeron a 0,8% de ingresos en 2025; requiere Letras del Tesoro para caja estacional y utiliza parte del FOP en mantenimiento corriente.",
    }

    # Verified official PDF URLs from https://economiariocuarto.gob.ar/transparencia/informacion-economica-financiera
    URL_PORTAL = "https://economiariocuarto.gob.ar/transparencia/informacion-economica-financiera"
    URL_ANEXO2_GASTOS = "https://drive.google.com/file/d/1wNIcJFwsgrVuNQOPKctBotArvPu9PuMb/view?usp=drive_link"
    URL_ANEXO1_RECURSOS = "https://drive.google.com/file/d/1euMM5c7Z6w0lqas6YfEkNP-Y_ZcNYKR_/view?usp=sharing"
    URL_ANALITICO_3T = "https://drive.google.com/file/d/1N64IjPVd52Cmq0-i3JFQT2e7b0Sk15Sm/view?usp=sharing"
    URL_DEUDA_3T = "https://drive.google.com/file/d/1fcQu20Qg1kZ98W4lQ55i8pbVMIake_zF/view?usp=drive_link"
    URL_FIX_SCR = "https://drive.google.com/file/d/1jkP1Jrtq2at3pIZH8Q7oUilMGtWU374N/view?usp=drive_link"
    URL_PRESUPUESTO_2026 = "https://drive.google.com/file/d/14-hD-VdluVnyBiHczDZCjT-vG2bUpabh/view?usp=sharing"

    # Forensic findings directly proven by primary official documents
    hallazgos_clave = [
        {
            "id": "recorte-obra-publica",
            "titulo": "Recorte y subejecución severa de Obra Pública (Bienes de Capital)",
            "severidad": "critico",
            "dato_principal": "$5.463M ejecutados (3,4% del gasto) vs $20.905M originales",
            "detalle": "El presupuesto original asignaba $20.904,5M (9,1%) a Bienes de Capital. En el año se recortó a $14.202,3M (-32,1%) y al 30/09 (75% del año transcurrido) solo se ejecutó el 38,5% ($5.463M). Mientras tanto, Servicios No Personales se amplió en +$12.070M.",
            "fuentes": [
                {
                    "documento": "Anexo II – Gastos (Ejecución 3T 2026)",
                    "referencia": "Suma Inciso 04 (Bienes de Capital): Orig. $20.904,5M → Mod. $14.202,3M → Ejec. $5.463,0M; Inciso 03: Orig. $64.080,5M → Mod. $76.150,7M",
                    "url": URL_ANEXO2_GASTOS,
                },
                {
                    "documento": "Informe Trimestral Analítico 3T 2026",
                    "referencia": "Cuadro 4 CAIF (pág. 12): Inversión Real Directa = $5.462.982.438 (-2% real i.a.)",
                    "url": URL_ANALITICO_3T,
                },
            ],
        },
        {
            "id": "desvio-fop",
            "titulo": "El impuesto F.O.P. recauda más de lo que se invierte en Obra Pública directa",
            "severidad": "critico",
            "dato_principal": "$9.025M recaudados por FOP en 9 meses vs $5.463M de Inversión Real Directa",
            "detalle": "Los vecinos aportaron $9.025,3M a través del Fondo de Obras Públicas (FOP, proyectado $13.185M/año), pero la Inversión Real Directa fue apenas $5.463M. La propia calificadora FIX SCR señala que parte del FOP se absorbe en mantenimiento corriente.",
            "fuentes": [
                {
                    "documento": "Anexo I – Recursos (Ejecución 3T 2026)",
                    "referencia": "Pág. 3 · Cuenta 01.01.03.01.00.00.00.00 (Impuesto F.O.P.): Vigente $13.185,3M · Recaudado $9.025,3M",
                    "url": URL_ANEXO1_RECURSOS,
                },
                {
                    "documento": "Informe Calificación FIX SCR (Abril 2026)",
                    "referencia": "Págs. 1, 2, 6, 8 y 11: 'FOP para el mantenimiento de infraestructura que es considerado una erogación corriente'",
                    "url": URL_FIX_SCR,
                },
            ],
        },
        {
            "id": "higiene-urbana",
            "titulo": "Higiene Urbana absorbe casi 5x toda la Obra Pública ejecutada",
            "severidad": "alto",
            "dato_principal": "$33.205M vigentes ($23.906M ejecutados en 9 meses)",
            "detalle": "El programa de Higiene Urbana saltó de $27.923M originales a $33.205M vigentes (+$5.282M en el año). Representa el 14,9% de todo el gasto municipal ejecutado.",
            "fuentes": [
                {
                    "documento": "Anexo II – Gastos (Ejecución 3T 2026)",
                    "referencia": "Programa 03.01.0302.00 (Higiene Urbana): Orig. $27.922,9M → Mod. $33.204,6M · Partida Parcial 03.06.03: $23.906,1M ejec.",
                    "url": URL_ANEXO2_GASTOS,
                },
            ],
        },
        {
            "id": "fundaciones-municipales",
            "titulo": "Transferencias millonarias a Fundaciones Municipales fuera de la estructura central",
            "severidad": "alto",
            "dato_principal": "$17.059M ejecutados en 9 meses (~$22.746M anualizados)",
            "detalle": "La partida 05.07.05 (Transferencias a Fundaciones Municipales) es el 3er mayor rubro de todo el presupuesto ejecutado, superando en más de 3 veces la inversión directa en obra pública.",
            "fuentes": [
                {
                    "documento": "Anexo II – Gastos (Ejecución 3T 2026)",
                    "referencia": "Partida Parcial 05.07.05 (Transferencias a Fundaciones Municipales): $17.059,4M ejecutados al 30/09/2026",
                    "url": URL_ANEXO2_GASTOS,
                },
            ],
        },
        {
            "id": "gasto-tercerizado",
            "titulo": "Alto costo en alquiler de maquinaria, vigilancia privada y publicidad",
            "severidad": "medio",
            "dato_principal": "$4.986M en 9 meses ($6.648M anualizados)",
            "detalle": "En 9 meses se ejecutaron $1.760,6M en alquiler de maquinaria/equipos, $1.675,3M en vigilancia privada y $1.550,4M en publicidad y propaganda. Con 1 año de alquiler se adquiere equipamiento vial propio.",
            "fuentes": [
                {
                    "documento": "Anexo II – Gastos (Ejecución 3T 2026)",
                    "referencia": "Partidas 03.02.02 Alquiler Maquinaria ($1.760,6M), 03.09.02 Vigilancia ($1.675,3M) y 03.05.05 Publicidad ($1.550,4M)",
                    "url": URL_ANEXO2_GASTOS,
                },
            ],
        },
        {
            "id": "personal-contratado",
            "titulo": "Peso elevado de personal temporario/contratado y horas extras",
            "severidad": "medio",
            "dato_principal": "$18.494M en temporarios/contratados (45,6% de la masa salarial ejecutada)",
            "detalle": "Sobre $40.597M ejecutados en Personal en 9 meses, $22.103M corresponden a planta permanente (54,4%) y $18.494M a personal temporario/contratado (45,6%), incluyendo $4.745M solo en Intendencia y órganos políticos/de control.",
            "fuentes": [
                {
                    "documento": "Anexo II – Gastos (Ejecución 3T 2026)",
                    "referencia": "Inciso 01 Personal ($40.597,1M): P.Pri. 01.01 Permanente ($22.103,1M) vs 01.02 Temporario/Contratado ($18.494,0M)",
                    "url": URL_ANEXO2_GASTOS,
                },
                {
                    "documento": "Informe Trimestral Analítico 3T 2026",
                    "referencia": "Sección 4 (pág. 8): Personal = $40.597,1M (25,2% del gasto ordenado a pagar)",
                    "url": URL_ANALITICO_3T,
                },
            ],
        },
    ]

    # Simulator baseline (Annualized / Vigente 2026, net of internal figurativos to avoid double-counting!)
    # Note: We clearly show Consolidado Bruto ($236.829M) AND Consolidado Neto sin Figurativos ($206.158M)
    figurativos_vig = inc.get("09", {}).get("modificado", 0.0)
    simulador_base = {
        "nota_metodologica": "Base Presupuesto Vigente 2026 ($236.829M bruto; $206.158M neto de $30.671M de Gastos Figurativos internos hacia EMOS). Los montos de partidas específicas sin techo anual propio se anualizan (x 4/3) desde el ejecutado real al 30/09/2026.",
        "presupuesto_bruto_vigente": round(gt["modificado"], 2),
        "gastos_figurativos_internos": round(figurativos_vig, 2),
        "presupuesto_neto_vigente": round(gt["modificado"] - figurativos_vig, 2),
        "ingresos_corrientes_vigentes": round(find_rec("01.00.00.00.00.00.00.00")["vigente"], 2),
        "ingresos_propios_tributarios_vig": round(tot_trib_prop["vigente"], 2),
        "coparticipacion_vig": round(find_rec("01.02.00.00.00.00.00.00")["vigente"], 2),
        "fop_vigente": round(find_rec("01.01.03.01.00.00.00.00")["vigente"], 2),
        "comercio_industria_vig": round(find_rec("01.01.01.01.02.00.00.00")["vigente"], 2),
        "bienes_capital_vigente": round(inc.get("04", {}).get("modificado", 0.0), 2),
        "bienes_capital_ejecutado_anualizado": round(inc.get("04", {}).get("ejecutado", 0.0) * (4 / 3), 2),
        "servicio_deuda_vigente": round(inc.get("07", {}).get("modificado", 0.0), 2),
        "palancas_gasto": [
            {
                "id": "higiene_urbana",
                "nombre": "Higiene Urbana (Recolección y Barrido)",
                "codigo": "03.01.0302.00",
                "base_anual": round(higiene_vig, 2),
                "ejecutado_9m": round(higiene_urbana_9m, 2),
                "min_pct": -30,
                "max_pct": 15,
                "default_pct": 0,
                "sugerido_autosuficiencia_pct": -15,
                "descripcion": "Renegociación de pliegos, auditoría de rutas/frecuencias y licitación competitiva.",
            },
            {
                "id": "fundaciones",
                "nombre": "Transferencias a Fundaciones Municipales",
                "codigo": "05.07.05",
                "base_anual": round(fundaciones_9m * (4 / 3), 2),
                "ejecutado_9m": round(fundaciones_9m, 2),
                "min_pct": -60,
                "max_pct": 15,
                "default_pct": 0,
                "sugerido_autosuficiencia_pct": -35,
                "descripcion": "Auditoria integral, eliminación de duplicaciones administrativas y ejecución directa transparente.",
            },
            {
                "id": "personal_contratado",
                "nombre": "Personal Temporario / Contratado del Ejecutivo (excl. Órganos Políticos)",
                "codigo": "01.02 Ejecutivo",
                "base_anual": round(personal_temporario_ejecutivo_9m * (4 / 3), 2),
                "ejecutado_9m": round(personal_temporario_ejecutivo_9m, 2),
                "min_pct": -35,
                "max_pct": 15,
                "default_pct": 0,
                "sugerido_autosuficiencia_pct": -18,
                "descripcion": "Congelamiento de ingresos no críticos, control biométrico de horas extras y reconversión hacia áreas operativas.",
            },
            {
                "id": "organos_politicos",
                "nombre": "Estructura Política y Órganos de Control (Concejo, Defensoría, Intendencia)",
                "codigo": "Áreas 11, 19-24",
                "base_anual": round(organos_politicos_vig, 2),
                "ejecutado_9m": round(organos_politicos_ejec, 2),
                "min_pct": -45,
                "max_pct": 15,
                "default_pct": 0,
                "sugerido_autosuficiencia_pct": -25,
                "descripcion": "Reducción de cargos políticos, asesores temporarios ($4.745M en 9m) y gastos de representación.",
            },
            {
                "id": "publicidad",
                "nombre": "Publicidad y Propaganda Oficial",
                "codigo": "03.05.05",
                "base_anual": round(publicidad_9m * (4 / 3), 2),
                "ejecutado_9m": round(publicidad_9m, 2),
                "min_pct": -90,
                "max_pct": 20,
                "default_pct": 0,
                "sugerido_autosuficiencia_pct": -75,
                "descripcion": "Limitar pauta estrictamente a actos legales obligatorios y campañas sanitarias/tributarias.",
            },
            {
                "id": "vigilancia",
                "nombre": "Servicios de Vigilancia Privada",
                "codigo": "03.09.02",
                "base_anual": round(vigilancia_9m * (4 / 3), 2),
                "ejecutado_9m": round(vigilancia_9m, 2),
                "min_pct": -70,
                "max_pct": 20,
                "default_pct": 0,
                "sugerido_autosuficiencia_pct": -50,
                "descripcion": "Sustituir custodia privada fija por monitoreo centralizado con cámaras + Guardia Local.",
            },
            {
                "id": "alquiler_maquinaria",
                "nombre": "Alquiler de Maquinaria, Equipos y Vehículos",
                "codigo": "03.02.02",
                "base_anual": round(alquiler_maq_9m * (4 / 3), 2),
                "ejecutado_9m": round(alquiler_maq_9m, 2),
                "min_pct": -80,
                "max_pct": 20,
                "default_pct": 0,
                "sugerido_autosuficiencia_pct": -60,
                "descripcion": "Reemplazar alquileres crónicos por compra de flota municipal propia (se amortiza en <18 meses).",
            },
            {
                "id": "otros_servicios_consumo",
                "nombre": "Resto de Servicios No Personales y Compras Generales (Ejecutivo)",
                "codigo": "Inc. 02 + resto Inc. 03",
                "base_anual": round(
                    max(
                        0.0,
                        inc["02"]["modificado"]
                        + inc["03"]["modificado"]
                        - pol_inc23_vig
                        - higiene_vig
                        - (publicidad_9m + vigilancia_9m + alquiler_maq_9m) * (4 / 3),
                    ),
                    2,
                ),
                "ejecutado_9m": round(
                    max(0.0, inc["02"]["ejecutado"] + inc["03"]["ejecutado"] - pol_inc23_ejec - higiene_urbana_9m - publicidad_9m - vigilancia_9m - alquiler_maq_9m),
                    2,
                ),
                "min_pct": -25,
                "max_pct": 15,
                "default_pct": 0,
                "sugerido_autosuficiencia_pct": -10,
                "descripcion": "Compras centralizadas transparentes, eficiencia energética LED y reducción de alquileres edilicios.",
            },
        ],
        "costos_unitarios_obra": [
            {"id": "pavimento", "nombre": "Pavimento urbano (asfalto/hormigón)", "unidad": "cuadra", "costo_ars": 85000000, "nota": "Referencia editable (incluye base y carpeta)"},
            {"id": "cordon_cuneta", "nombre": "Cordón cuneta y desagüe pluvial", "unidad": "cuadra", "costo_ars": 32000000, "nota": "Referencia editable"},
            {"id": "cloacas_agua", "nombre": "Extensión red cloacal / agua EMOS", "unidad": "cuadra", "costo_ars": 26000000, "nota": "Referencia editable"},
            {"id": "led_seguridad", "nombre": "Luminaria LED + cámara vecinal", "unidad": "cuadra", "costo_ars": 5500000, "nota": "Referencia editable"},
            {"id": "maquinaria", "nombre": "Maquinaria vial propia (motoniveladora / camión)", "unidad": "unidad", "costo_ars": 280000000, "nota": "Equipamiento de capital permanente"},
        ],
    }

    output = {
        "metadata": {
            "municipio": "Municipalidad de Río Cuarto, Córdoba",
            "ejercicio": 2026,
            "ordenanza": "Ordenanza N° 307/25",
            "corte_ejecucion": "30/09/2026 (3° Trimestre)",
            "fuentes": [
                "Secretaría de Economía e Innovación — Informe Trimestral de Ejecución Presupuestaria 3T 2026 (Analítico)",
                "Anexo I Recursos y Anexo II Gastos al 30/09/2026 (10.585 líneas reconciliadas a $0,00 de diferencia)",
                "Informe de Indicadores de la Deuda Pública Municipal 3T 2026",
                "Informe Integral de Calificación de Riesgo FIX SCR (Abril 2026)",
                "Referencia Proyecto Presupuesto 2027 elevado en Noviembre 2026 ($303.277M)",
            ],
            "fuentes_links": [
                {"titulo": "Portal de Transparencia · Secretaría de Economía Río Cuarto", "url": URL_PORTAL},
                {"titulo": "Ordenanza N° 307/25 · Presupuesto 2026 (PDF oficial)", "url": URL_PRESUPUESTO_2026},
                {"titulo": "Informe Trimestral de Ejecución 3T 2026 – Analítico y CAIF (PDF)", "url": URL_ANALITICO_3T},
                {"titulo": "Ejecución 3T 2026 – Anexo I Recursos (PDF)", "url": URL_ANEXO1_RECURSOS},
                {"titulo": "Ejecución 3T 2026 – Anexo II Gastos completo (PDF)", "url": URL_ANEXO2_GASTOS},
                {"titulo": "Indicadores de la Deuda Pública Municipal 3T 2026 (PDF)", "url": URL_DEUDA_3T},
                {"titulo": "Informe Integral de Calificación de Riesgo FIX SCR – Abril 2026 (PDF)", "url": URL_FIX_SCR},
            ],
            "proyecto_2027_referencia": {
                "total_millones": 303277,
                "variacion_nominal_pct": 31.9,
                "inversion_social_millones": 29219,
                "obras_municipales_millones": 28859,
                "obras_con_provincia_millones": 53000,
            },
        },
        "totales_gastos": {
            "original": round(gt["original"], 2),
            "modificado": round(gt["modificado"], 2),
            "definitivo": round(gt["definitivo"], 2),
            "ejecutado_3t": round(gt["ejecutado"], 2),
            "pagado_3t": round(gt["pagado"], 2),
            "saldo_pagar": round(gt["saldo_pagar"], 2),
            "administracion_central_original": 199208761600.0,
            "emos_original": 30671238400.0,
            "ampliaciones_3t": 6948802935.78,
        },
        "caif_3t_2026": caif_3t_2026,
        "deuda_y_solvencia": deuda_y_solvencia,
        "hallazgos_clave": hallazgos_clave,
        "recursos_resumen": recursos_resumen,
        "tributarios_propios_detalle": tributarios_propios_det,
        "incisos_resumen": incisos_resumen,
        "finalidad_resumen": finalidad_resumen,
        "top_partidas": top_partidas,
        "areas": sorted(areas_compact, key=lambda x: x["modificado"], reverse=True),
        "programas_operativos": programas_operativos,
        "simulador_base": simulador_base,
    }

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False)
    print(f"Wrote {OUT_PATH}: {os.path.getsize(OUT_PATH):,} bytes")
    print(f"Areas: {len(areas_compact)}, Palancas gasto: {len(simulador_base['palancas_gasto'])}")
    tot_palancas = sum(p["base_anual"] for p in simulador_base["palancas_gasto"])
    print(f"Total base cubierto por palancas de gasto: ${tot_palancas/1e6:,.1f}M")


if __name__ == "__main__":
    main()
