#!/usr/bin/env python3
"""
Genera el Vault de Obsidian de Planificacion Estrategica de Rio Cuarto en `conocimiento/`
y exporta el grafo compacto `web/public/data/grafo_conocimiento.json` para la vista web compartible.

Regla de seguridad: NUNCA sobreescribe notas editadas manualmente en `04_Plan_de_Gobierno/`
una vez creadas (solo las crea si no existen). Las carpetas 01/02/03 se regeneran desde los datos oficiales.
"""
import json
import os
import re
from collections import defaultdict

ROOT = "/Users/lucasjavierperez/Documents/toño/municipalidad"
VAULT = os.path.join(ROOT, "conocimiento")
PRES_JSON = os.path.join(ROOT, "presupuesto", "datos_procesados", "presupuesto_web.json")
VEC_JSON = os.path.join(ROOT, "mapa", "datos_procesados", "vecinales_indicadores.geojson")
MICRO_JSON = os.path.join(ROOT, "mapa", "datos_procesados", "microsectores.geojson")
WEB_GRAPH_OUT = os.path.join(ROOT, "web", "public", "data", "grafo_conocimiento.json")


def safe_filename(name: str) -> str:
    s = re.sub(r'[\\/:*?"<>|]+', " ", name)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def fmt_m(val: float) -> str:
    m = val / 1e6
    s = f"{m:,.1f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"${s} M"


def fmt_pct(val: float) -> str:
    return f"{val:.1f}%".replace(".", ",")


def write_note(rel_dir: str, title: str, frontmatter: dict, body: str, overwrite: bool = True):
    d = os.path.join(VAULT, rel_dir) if rel_dir else VAULT
    os.makedirs(d, exist_ok=True)
    fname = safe_filename(title) + ".md"
    path = os.path.join(d, fname)
    if not overwrite and os.path.exists(path):
        return path
    fm_lines = ["---"]
    for k, v in frontmatter.items():
        if isinstance(v, list):
            items = ", ".join(f'"{x}"' if isinstance(x, str) else str(x) for x in v)
            fm_lines.append(f"{k}: [{items}]")
        elif isinstance(v, str):
            v_esc = v.replace('"', "'")
            fm_lines.append(f'{k}: "{v_esc}"')
        else:
            fm_lines.append(f"{k}: {v}")
    fm_lines.append("---\n")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(fm_lines) + body.strip() + "\n")
    return path


def main():
    with open(PRES_JSON, encoding="utf-8") as f:
        pres = json.load(f)
    with open(VEC_JSON, encoding="utf-8") as f:
        vec_feats = json.load(f)["features"]
    with open(MICRO_JSON, encoding="utf-8") as f:
        micro_feats = json.load(f)["features"]

    micros_by_vec = defaultdict(list)
    for mf in micro_feats:
        micros_by_vec[mf["properties"]["vecinal_id"]].append(mf["properties"])

    # Configure Obsidian Graph View colors
    obs_dir = os.path.join(VAULT, ".obsidian")
    os.makedirs(obs_dir, exist_ok=True)
    graph_cfg = {
        "collapse-filter": False,
        "search": "",
        "showTags": False,
        "showAttachments": False,
        "hideUnresolved": False,
        "showOrphans": True,
        "collapse-color-groups": False,
        "colorGroups": [
            {"query": "path:01_Fuentes", "color": {"a": 1, "rgb": 9737364}},      # slate
            {"query": "path:02_Presupuesto", "color": {"a": 1, "rgb": 3718648}},  # sky
            {"query": "path:03_Territorio", "color": {"a": 1, "rgb": 1096065}},   # emerald
            {"query": "path:04_Plan_de_Gobierno", "color": {"a": 1, "rgb": 16098851}},  # amber
            {"query": "path:05_Perfiles_y_Hallazgos", "color": {"a": 1, "rgb": 15680580}},  # rose
        ],
        "collapse-display": False,
        "showArrow": False,
        "textFadeMultiplier": 0,
        "nodeSizeMultiplier": 1.1,
        "lineSizeMultiplier": 1,
        "centerStrength": 0.45,
        "repelStrength": 12,
        "linkStrength": 0.9,
        "linkDistance": 220,
    }
    with open(os.path.join(obs_dir, "graph.json"), "w", encoding="utf-8") as f:
        json.dump(graph_cfg, f, indent=2)

    # 1. FUENTES OFICIALES (01_Fuentes)
    fuentes = [
        (
            "Fuente · Ordenanza 307-25 Presupuesto 2026",
            ["fuente", "presupuesto", "normativa"],
            "Sancionada el 11/12/2025 por el Concejo Deliberante. Fija el Presupuesto General 2026 de Río Cuarto en **$229.880,0 M** ($199.208,8 M Administración Centralizada + $30.671,2 M [[EMOS]]). Ampliado a **$236.828,8 M** al 30/09/2026.\n\nRelacionado: [[Fuente · Ejecución Presupuestaria 3T 2026]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]].",
        ),
        (
            "Fuente · Ejecución Presupuestaria 3T 2026",
            ["fuente", "presupuesto", "ejecucion"],
            "Informe Trimestral Analítico + Anexo I Recursos + Anexo II Gastos al 30/09/2026 (10.585 líneas reconciliadas a `$0,00`).\n\n- Ejecutado 9M: **$160.941,4 M** (68,0% del vigente).\n- Resultado Económico CAIF: **+$7.327,7 M**.\n- Resultado Final c/Financiamiento: **-$1.934,7 M**.\n- Bienes de Capital ejecutados: **$5.463,0 M (3,4%)**.\n\nConecta con: [[Hallazgo · Recorte y Subejecución de Obra Pública]], [[Hallazgo · Desvío del F.O.P.]], [[Hallazgo · Higiene Urbana]], [[Hallazgo · Fundaciones Municipales]].",
        ),
        (
            "Fuente · Calificación FIX SCR Abril 2026",
            ["fuente", "deuda", "riesgo"],
            "Informe integral de FIX SCR (20 abril 2026) sobre la Municipalidad de Río Cuarto:\n\n- Calificación Largo Plazo: **BBB-(arg) Perspectiva Negativa**.\n- Letras del Tesoro Serie XL (hasta $10.000 M): **A2(arg)**.\n- Autonomía fiscal: **63%** de ingresos corrientes de origen propio.\n- Alerta central: disponibilidades comprimidas (0,8% en 2025), uso de Letras del Tesoro para liquidez y uso flexible del [[Fondo de Obras Públicas (F.O.P.)]] para cubrir mantenimiento corriente.\n\nConecta con: [[Fuente · Deuda Pública 3T 2026]], [[Hallazgo · Desvío del F.O.P.]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]].",
        ),
        (
            "Fuente · Deuda Pública 3T 2026",
            ["fuente", "deuda"],
            "Informe de Indicadores de Deuda Pública Municipal al 3T 2026:\n\n- Stock total real: **$20.454,0 M** (1,3 meses de ingresos corrientes; apalancamiento 12,7%).\n- Composición: **89% en ARS** ($18.209,5 M, incluye refinanciación Provincia Ord. 159/25 en 120 cuotas) y **11% en USD** (US$ 1.457.449 BID para obras de pavimento y cloacas).\n\nConecta con: [[Área 90 · Servicio de la Deuda Pública]], [[Fuente · Calificación FIX SCR Abril 2026]].",
        ),
        (
            "Fuente · SIG Municipal Río Cuarto",
            ["fuente", "territorio", "gis"],
            "Portal cartográfico oficial `mapas.riocuarto.gob.ar` (`rioiv` y `argenmap`). Proveedor de las capas reales integradas al Mapa Territorial:\n\n- Red oficial de **Agua Potable (EMOS)** — cobertura ciudad 92,8%.\n- Red oficial de **Cloacas (EMOS)** — cobertura ciudad 82,9%.\n- Red oficial de **Gas Natural** — cobertura ciudad 74,0%.\n- Red oficial de **Alumbrado Público (Luminarias)** — cobertura ciudad 84,1%.\n- **Pavimento y Cordón Cuneta (`vialgline.js`)** — 58,9% pavimentado, 2.470 tramos sin pavimentar (321,3 km).\n\nConecta con: [[Fuente · IDECOR Mapas Córdoba]], [[Eje 02 · Cierre de Brecha Sanitaria (Agua y Cloacas)]], [[Eje 03 · Plan de Pavimentación en 8 Barrios Prioritarios]].",
        ),
        (
            "Fuente · IDECOR Mapas Córdoba",
            ["fuente", "territorio", "gis"],
            "Infraestructura de Datos Espaciales de la Provincia de Córdoba (WFS abierto `idecor-ws.mapascordoba.gob.ar`). Capas integradas:\n\n- **63 Vecinales oficiales** (`riocuarto_vecinales`).\n- **3.492 Manzanas catastrales** (`riocuarto_mz`) agrupadas en **185 Microsectores homogéneos**.\n- **5.870 Ejes de calles** (`riocuarto_ejes_ca`).\n- **16 Dispensarios + 17 áreas de cobertura**, **191 Escuelas**, **514 Espacios Verdes** y **53 Zonas de Planeamiento Urbano**.\n\nConecta con: [[Fuente · SIG Municipal Río Cuarto]], [[Perfil · Déficit Integral]], [[Perfil · Déficit Vial]].",
        ),
        (
            "Fuente · Proyecto Presupuesto 2027",
            ["fuente", "presupuesto", "2027"],
            "Proyecto elevado por el Ejecutivo ante el Concejo Deliberante en noviembre de 2026:\n\n- Total proyectado: **$303.277 M** (+31,9% nominal vs 2026).\n- Inversión social: **$29.219 M**.\n- Obras municipales: **$28.859 M** (más aportes provinciales hasta **$53.000 M**).\n\nConecta con: [[Fuente · Ordenanza 307-25 Presupuesto 2026]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]].",
        ),
    ]
    for title, tags, body in fuentes:
        write_note("01_Fuentes", title, {"tipo": "fuente", "tags": tags}, f"# {title}\n\n{body}")

    # 2. HALLAZGOS & PERFILES URBANOS (05_Perfiles_y_Hallazgos)
    hallazgo_titles = {
        "recorte-obra-publica": "Hallazgo · Recorte y Subejecución de Obra Pública",
        "desvio-fop": "Hallazgo · Desvío del F.O.P.",
        "higiene-urbana": "Hallazgo · Higiene Urbana",
        "fundaciones-municipales": "Hallazgo · Fundaciones Municipales",
        "gasto-tercerizado": "Hallazgo · Gasto Tercerizado Evitable",
        "personal-contratado": "Hallazgo · Personal Temporario y Contratado",
    }
    hallazgo_links = {
        "recorte-obra-publica": "[[Área 03 · Secretaría de Obras y Servicios Públicos]], [[Fondo de Obras Públicas (F.O.P.)]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]], [[Eje 03 · Plan de Pavimentación en 8 Barrios Prioritarios]]",
        "desvio-fop": "[[Fondo de Obras Públicas (F.O.P.)]], [[Fuente · Calificación FIX SCR Abril 2026]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]]",
        "higiene-urbana": "[[Área 03 · Secretaría de Obras y Servicios Públicos]], [[Eje 04 · Reforma de Higiene Urbana y Flota Vial Propia]]",
        "fundaciones-municipales": "[[Área 02 · Secretaría de Gestión y Participación Ciudadana]], [[Área 12 · Secretaría de Desarrollo Comunitario]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]]",
        "gasto-tercerizado": "[[Área 03 · Secretaría de Obras y Servicios Públicos]], [[Área 04 · Secretaría de Prevención y Convivencia Ciudadana]], [[Eje 04 · Reforma de Higiene Urbana y Flota Vial Propia]], [[Eje 05 · Seguridad Territorial y Descentralización]]",
        "personal-contratado": "[[Área 19 · Concejo Deliberante]], [[Área 01 · Secretaría de Gobierno y Relaciones Comunitarias]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]]",
    }
    for h in pres["hallazgos_clave"]:
        htitle = hallazgo_titles.get(h["id"], f"Hallazgo · {h['titulo'][:40]}")
        src_lines = "\n".join(
            f"- **{s['documento']}** — {s['referencia']} ([PDF oficial]({s['url']}))"
            for s in h.get("fuentes", [])
        )
        body = (
            f"# {h['titulo']}\n\n"
            f"- **Severidad:** `{h['severidad'].upper()}`\n"
            f"- **Dato verificado:** {h['dato_principal']}\n\n"
            f"{h['detalle']}\n\n"
            f"## Respaldo Documental Oficial\n{src_lines or '- Ver [[Fuente · Ejecución Presupuestaria 3T 2026]]'}\n\n"
            f"## Vínculos\n- Fuente: [[Fuente · Ejecución Presupuestaria 3T 2026]]\n- Conecta con: {hallazgo_links.get(h['id'], '')}"
        )
        write_note("05_Perfiles_y_Hallazgos", htitle, {"tipo": "hallazgo", "severidad": h["severidad"], "tags": ["hallazgo", "presupuesto"]}, body)

    # Perfil Urbano hub notes
    perfiles_map = defaultdict(list)
    for mf in micro_feats:
        perfiles_map[mf["properties"]["perfil"]].append(mf["properties"])
    perfil_desc = {
        "Déficit Integral": ("Prioridad máxima: sectores con >60% calles sin pavimentar y déficit simultáneo de cloacas/agua/gas/luz.", "[[Eje 02 · Cierre de Brecha Sanitaria (Agua y Cloacas)]], [[Eje 03 · Plan de Pavimentación en 8 Barrios Prioritarios]]"),
        "Déficit Sanitario": ("Sectores con pavimento parcial pero falta crítica de red cloacal (<45%) o agua potable (<75%).", "[[EMOS]], [[Eje 02 · Cierre de Brecha Sanitaria (Agua y Cloacas)]]"),
        "Déficit Vial": ("Sectores con servicios básicos mayormente cubiertos donde el cuello de botella principal es el pavimento.", "[[Área 03 · Secretaría de Obras y Servicios Públicos]], [[Eje 03 · Plan de Pavimentación en 8 Barrios Prioritarios]]"),
        "Déficit Gas / Luz": ("Sectores consolidados en agua/cloacas pero con déficit en red de gas natural o alumbrado público.", "[[Área 03 · Secretaría de Obras y Servicios Públicos]], [[Eje 05 · Seguridad Territorial y Descentralización]]"),
        "En Consolidación": ("Sectores intermedios en transición hacia consolidación plena.", "[[Fuente · SIG Municipal Río Cuarto]]"),
        "Consolidado": ("Sectores con pavimento >=75% y cobertura de servicios básicos >=85%.", "[[Fuente · SIG Municipal Río Cuarto]]"),
    }
    for perfil, items in perfiles_map.items():
        ptitle = f"Perfil · {perfil}"
        desc, links = perfil_desc.get(perfil, ("", ""))
        vec_set = sorted({x["vecinal_nombre"] for x in items})
        vec_links = "\n".join(f"- [[Barrio · {safe_filename(vn)}]]" for vn in vec_set[:25])
        tot_mz = sum(x["manzanas_cant"] for x in items)
        body = (
            f"# {ptitle}\n\n"
            f"{desc}\n\n"
            f"- **Microsectores en este perfil:** {len(items)}\n"
            f"- **Manzanas totales:** {tot_mz}\n"
            f"- **Ejes / áreas vinculadas:** {links}\n\n"
            f"## Barrios con microsectores en este perfil ({len(vec_set)})\n{vec_links}"
        )
        write_note("05_Perfiles_y_Hallazgos", ptitle, {"tipo": "perfil", "microsectores": len(items), "manzanas": tot_mz, "tags": ["perfil", "territorio"]}, body)

    # 3. PRESUPUESTO — Key Areas + Core Fiscal Concepts (02_Presupuesto)
    area_alias = {
        "01": "Área 01 · Secretaría de Gobierno y Relaciones Comunitarias",
        "02": "Área 02 · Secretaría de Gestión y Participación Ciudadana",
        "03": "Área 03 · Secretaría de Obras y Servicios Públicos",
        "04": "Área 04 · Secretaría de Prevención y Convivencia Ciudadana",
        "05": "Área 05 · Secretaría de Economía e Innovación",
        "12": "Área 12 · Secretaría de Desarrollo Comunitario",
        "13": "Área 13 · Secretaría de Desarrollo y Promoción Local",
        "19": "Área 19 · Concejo Deliberante",
        "50": "EMOS",
        "90": "Área 90 · Servicio de la Deuda Pública",
        "91": "Área 91 · Obligaciones del Tesoro y Refuerzo",
    }
    for a in pres["areas"]:
        code = a["code"]
        title = area_alias.get(code, f"Área {code} · {a['name'].title()}")
        pct_ej = (a["ejecutado"] / a["modificado"] * 100) if a["modificado"] > 0 else 0.0
        progs = []
        for sa in a["subareas"]:
            for p in sa["programas"]:
                progs.append(p)
        top_progs = sorted(progs, key=lambda x: x["modificado"], reverse=True)[:8]
        prog_lines = "\n".join(
            f"- `{p['code']}` **{p['name'].title()}**: Vigente {fmt_m(p['modificado'])} · Ejecutado 3T {fmt_m(p['ejecutado'])}"
            for p in top_progs
        )
        extra_links = ["[[Fuente · Ordenanza 307-25 Presupuesto 2026]]", "[[Fuente · Ejecución Presupuestaria 3T 2026]]"]
        if code == "03":
            extra_links += ["[[Hallazgo · Higiene Urbana]]", "[[Hallazgo · Recorte y Subejecución de Obra Pública]]", "[[Fondo de Obras Públicas (F.O.P.)]]", "[[Eje 03 · Plan de Pavimentación en 8 Barrios Prioritarios]]", "[[Eje 04 · Reforma de Higiene Urbana y Flota Vial Propia]]"]
        elif code == "50":
            extra_links += ["[[Eje 02 · Cierre de Brecha Sanitaria (Agua y Cloacas)]]", "[[Perfil · Déficit Sanitario]]", "[[Perfil · Déficit Integral]]"]
        elif code == "04":
            extra_links += ["[[Eje 05 · Seguridad Territorial y Descentralización]]", "[[Hallazgo · Gasto Tercerizado Evitable]]"]
        elif code == "05":
            extra_links += ["[[Comercio, Industria y Servicios]]", "[[Fondo de Obras Públicas (F.O.P.)]]", "[[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]]"]
        elif code in ("19", "20", "21", "22", "23", "24", "11"):
            extra_links += ["[[Hallazgo · Personal Temporario y Contratado]]", "[[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]]"]
        elif code == "90":
            extra_links += ["[[Fuente · Deuda Pública 3T 2026]]", "[[Fuente · Calificación FIX SCR Abril 2026]]"]

        body = (
            f"# {title}\n\n"
            f"- **Código:** `{code}`\n"
            f"- **Original 2026:** {fmt_m(a['original'])}\n"
            f"- **Vigente 3T 2026:** {fmt_m(a['modificado'])}\n"
            f"- **Ejecutado 3T 2026:** {fmt_m(a['ejecutado'])} ({fmt_pct(pct_ej)})\n\n"
            f"## Principales Programas\n{prog_lines or '- Sin programas desagregados'}\n\n"
            f"## Vínculos\n" + ", ".join(extra_links)
        )
        write_note("02_Presupuesto", title, {"tipo": "presupuesto", "codigo": code, "vigente_m": round(a["modificado"] / 1e6, 1), "ejecutado_m": round(a["ejecutado"] / 1e6, 1), "tags": ["presupuesto", "jurisdiccion"]}, body)

    # Key Revenue Hub Notes
    write_note(
        "02_Presupuesto",
        "Fondo de Obras Públicas (F.O.P.)",
        {"tipo": "tributo", "vigente_m": 13185.3, "recaudado_3t_m": 9025.3, "tags": ["presupuesto", "recurso", "obras"]},
        "# Fondo de Obras Públicas (F.O.P.)\n\n"
        "- **Presupuesto vigente 2026:** $13.185,3 M\n"
        "- **Recaudado al 30/09/2026:** $9.025,3 M (11,1% de los tributarios propios)\n"
        "- **Problema detectado:** mientras el FOP recaudó $9.025,3 M en 9 meses, la Inversión Real Directa (Bienes de Capital) ejecutada fue solo $5.463,0 M. [[Fuente · Calificación FIX SCR Abril 2026]] advierte que parte del FOP se aplica a mantenimiento corriente.\n\n"
        "## Vínculos\n[[Hallazgo · Desvío del F.O.P.]], [[Hallazgo · Recorte y Subejecución de Obra Pública]], [[Área 03 · Secretaría de Obras y Servicios Públicos]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]].",
    )
    write_note(
        "02_Presupuesto",
        "Comercio, Industria y Servicios",
        {"tipo": "tributo", "vigente_m": 41488.6, "recaudado_3t_m": 26895.9, "tags": ["presupuesto", "recurso"]},
        "# Contribución sobre Comercio, Industria y Servicios\n\n"
        "- **Principal recurso tributario propio de Río Cuarto (33,0% de los ingresos tributarios propios).**\n"
        "- **Vigente 2026:** $41.488,6 M · **Recaudado 3T 2026:** $26.895,9 M.\n"
        "- Funciona además como garantía primaria de las Letras del Tesoro ([[Fuente · Calificación FIX SCR Abril 2026]]).\n\n"
        "## Vínculos\n[[Área 05 · Secretaría de Economía e Innovación]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]], [[Fuente · Ejecución Presupuestaria 3T 2026]].",
    )

    # 4. TERRITORIO — 63 Vecinales con sus Microsectores (03_Territorio)
    for vf in vec_feats:
        p = vf["properties"]
        vtitle = f"Barrio · {safe_filename(p['nombre'])}"
        subs = sorted(micros_by_vec.get(p["id"], []), key=lambda x: x["indice_brecha"], reverse=True)
        sub_profiles = sorted({s["perfil"] for s in subs})
        sub_table = "\n".join(
            f"| {s['sector_label']} | {s['manzanas_cant']} | {s['perfil']} | {s['indice_brecha']:.1f} | {s['pct_pavimentado']:.0f}% | {s['pct_agua']:.0f}% | {s['pct_cloacas']:.0f}% | {s['pct_gas']:.0f}% | {s['pct_luminarias']:.0f}% |"
            for s in subs
        )
        costo_pav_m = p["cuadras_tierra_relevadas"] * 85
        links = ["[[Fuente · SIG Municipal Río Cuarto]]", "[[Fuente · IDECOR Mapas Córdoba]]"]
        for sp in sub_profiles:
            links.append(f"[[{safe_filename(f'Perfil · {sp}')}]]")
        if p["pct_cloacas"] < 70 or p["pct_agua"] < 85:
            links.append("[[EMOS]]")
            links.append("[[Eje 02 · Cierre de Brecha Sanitaria (Agua y Cloacas)]]")
        if p["pct_tierra_total"] > 45:
            links.append("[[Área 03 · Secretaría de Obras y Servicios Públicos]]")
            links.append("[[Eje 03 · Plan de Pavimentación en 8 Barrios Prioritarios]]")
        if (p["dist_comisaria_km"] or 0) >= 2.0:
            links.append("[[Eje 05 · Seguridad Territorial y Descentralización]]")

        body = (
            f"# {p['nombre']}\n\n"
            f"- **Índice de Brecha Territorial:** **{p['indice_brecha']:.1f} / 100**\n"
            f"- **Superficie:** {p['area_km2']} km² · **Zonificación:** {p['zonificacion']}\n"
            f"- **Red vial:** {p['calles_km_total']} km totales · **{p['calles_km_tierra_ripio']} km sin pavimentar** ({p['pct_tierra_total']}% · ~{p['cuadras_tierra_relevadas']} cuadras equiv.) · Costo pav. est.: **${costo_pav_m:,} M**\n"
            f"- **Servicios básicos (SIG Municipal):** Agua **{p['pct_agua']}%** · Cloacas **{p['pct_cloacas']}%** · Gas **{p['pct_gas']}%** · Alumbrado **{p['pct_luminarias']}%**\n"
            f"- **Equipamiento:** {p['escuelas_cant']} escuelas · {p['espacios_verdes_cant']} espacios verdes ({p['espacios_verdes_ha']} ha) · Dispensario cercano: {p['dispensario_cercano']} ({p['dist_dispensario_km']} km) · Comisaría más cercana: {p['dist_comisaria_km']} km\n\n"
            f"## Desglose interno en Microsectores ({len(subs)})\n"
            f"| Sector | Mz | Perfil | Brecha | Pav | Agua | Cloacas | Gas | Luz |\n"
            f"|---|---:|---|---:|---:|---:|---:|---:|---:|\n"
            f"{sub_table or '| Sin manzanas urbanas asignadas | - | - | - | - | - | - | - | - |'}\n\n"
            f"## Vínculos\n" + ", ".join(dict.fromkeys(links))
        )
        write_note(
            "03_Territorio",
            vtitle,
            {
                "tipo": "territorio",
                "vecinal_id": p["id"],
                "brecha": p["indice_brecha"],
                "tierra_pct": p["pct_tierra_total"],
                "agua_pct": p["pct_agua"],
                "cloacas_pct": p["pct_cloacas"],
                "gas_pct": p["pct_gas"],
                "luz_pct": p["pct_luminarias"],
                "microsectores": len(subs),
                "tags": ["territorio", "barrio"],
            },
            body,
        )

    # 5. PLAN DE GOBIERNO — Starter editable strategic pillars (04_Plan_de_Gobierno, overwrite=False!)
    ejes = [
        (
            "Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP",
            "# Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP\n\n"
            "> Nota editable del proyecto de gobierno. Modificala libremente en Obsidian.\n\n"
            "## Objetivo\nTransformar una municipalidad que hoy ejecuta apenas el 3,4% en obra pública real ($5.463 M en 9M) y depende de Letras del Tesoro en un municipio autosuficiente capaz de invertir **+$29.000 M anuales** en obra propia sin aumentar tasas.\n\n"
            "## Medidas clave\n"
            "1. **Blindar el 100% del [[Fondo de Obras Públicas (F.O.P.)]] ($13.185 M/año)** exclusivamente a Inversión Real Directa, cerrando el [[Hallazgo · Desvío del F.O.P.]].\n"
            "2. **Auditar y absorber [[Hallazgo · Fundaciones Municipales]]** (~$22.746 M anualizados).\n"
            "3. **Congelar ingresos temporarios y reducir estructura política** ([[Hallazgo · Personal Temporario y Contratado]], [[Área 19 · Concejo Deliberante]]).\n"
            "4. **Alivio progresivo en [[Comercio, Industria y Servicios]]** compensado con mejora de cobrabilidad.\n\n"
            "## Evidencia\n[[Fuente · Ordenanza 307-25 Presupuesto 2026]], [[Fuente · Ejecución Presupuestaria 3T 2026]], [[Fuente · Calificación FIX SCR Abril 2026]], [[Fuente · Deuda Pública 3T 2026]].",
        ),
        (
            "Eje 02 · Cierre de Brecha Sanitaria (Agua y Cloacas)",
            "# Eje 02 · Cierre de Brecha Sanitaria (Agua y Cloacas)\n\n"
            "> Nota editable del proyecto de gobierno.\n\n"
            "## Diagnóstico verificado\n- Déficit urbano: **~420 cuadras sin agua** (7,2%) y **~997 cuadras sin cloacas** (17,1%).\n"
            "- Costo total estimado para cerrar el 100% del déficit sanitario: **~$36.800 M** (1,3 años del fondo de autosuficiencia).\n\n"
            "## Microsectores prioritarios\nAtacar primero los 44 sectores de [[Perfil · Déficit Integral]] y los 7 de [[Perfil · Déficit Sanitario]] en [[Barrio · Cielos Del Oeste]], [[Barrio · Aero Village]], [[Barrio · Barrio Casanovas]] y [[Barrio · Valacco]], articulando ejecución directa con [[EMOS]].\n\n"
            "## Evidencia\n[[Fuente · SIG Municipal Río Cuarto]], [[Fuente · IDECOR Mapas Córdoba]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]].",
        ),
        (
            "Eje 03 · Plan de Pavimentación en 8 Barrios Prioritarios",
            "# Eje 03 · Plan de Pavimentación en 8 Barrios Prioritarios\n\n"
            "> Nota editable del proyecto de gobierno.\n\n"
            "## Diagnóstico verificado\n- 29 de las 63 vecinales tienen >50% de calles sin pavimentar (2.470 tramos = 321,3 km).\n"
            "- Solo 8 barrios concentran **1.191 cuadras (37,1% del déficit vial total)**: [[Barrio · Barrio Casanovas]], [[Barrio · Valacco]], [[Barrio · Nueva Argentina]], [[Barrio · Barrios Unidos]], [[Barrio · La Agustina]], [[Barrio · Barrio Jardin]] y sectores periféricos sin denominación.\n"
            "- Priorizar primero los **46 microsectores de [[Perfil · Déficit Vial]]** (donde ya hay agua y cloacas, evitando romper asfalto nuevo).\n\n"
            "## Financiamiento\nEjecutable en 3,5 años mediante [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]] y [[Área 03 · Secretaría de Obras y Servicios Públicos]] con equipo propio ([[Eje 04 · Reforma de Higiene Urbana y Flota Vial Propia]]).",
        ),
        (
            "Eje 04 · Reforma de Higiene Urbana y Flota Vial Propia",
            "# Eje 04 · Reforma de Higiene Urbana y Flota Vial Propia\n\n"
            "> Nota editable del proyecto de gobierno.\n\n"
            "## Diagnóstico verificado\n- [[Hallazgo · Higiene Urbana]] absorbe **$33.205 M vigentes** (casi 5x toda la obra pública ejecutada).\n"
            "- [[Hallazgo · Gasto Tercerizado Evitable]]: se gastan **$1.761 M en 9 meses** (~$2.347 M/año) en alquiler de maquinaria y equipos.\n\n"
            "## Propuesta\n1. Licitación competitiva abierta de higiene urbana con trazabilidad GPS y meta de ahorro del 15% (**+$4.981 M/año**).\n"
            "2. Compra de flota vial propia (motoniveladoras, camiones, pavimentadora) amortizable en menos de 18 meses frente al alquiler actual.\n\n"
            "## Vínculos\n[[Área 03 · Secretaría de Obras y Servicios Públicos]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]], [[Eje 03 · Plan de Pavimentación en 8 Barrios Prioritarios]].",
        ),
        (
            "Eje 05 · Seguridad Territorial y Descentralización",
            "# Eje 05 · Seguridad Territorial y Descentralización\n\n"
            "> Nota editable del proyecto de gobierno.\n\n"
            "## Diagnóstico verificado\n- Vigilancia privada insume **$1.675 M en 9 meses** (~$2.234 M/año) — [[Hallazgo · Gasto Tercerizado Evitable]].\n"
            "- 14 vecinales tienen cobertura de alumbrado público inferior al 70% (~925 cuadras faltantes; costo de cierre LED ~$5.100 M).\n"
            "- Barrios del borde oeste/norte quedan a 2,6–2,9 km de la comisaría más cercana.\n\n"
            "## Propuesta\nSustituir vigilancia privada estática por centro de monitoreo con cámaras, luminarias LED en los sectores de [[Perfil · Déficit Gas / Luz]] y [[Perfil · Déficit Integral]], y coordinación operativa con [[Área 04 · Secretaría de Prevención y Convivencia Ciudadana]] y las 9 dependencias policiales.\n\n"
            "## Vínculos\n[[Fuente · SIG Municipal Río Cuarto]], [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]].",
        ),
    ]
    for etitle, ebody in ejes:
        write_note("04_Plan_de_Gobierno", etitle, {"tipo": "plan", "estado": "borrador", "tags": ["plan_de_gobierno", "eje"]}, ebody, overwrite=False)

    # 6. MOC / HOME NOTE (00_Inicio.md)
    write_note(
        "",
        "00_Inicio",
        {"tipo": "indice", "tags": ["inicio", "moc"]},
        "# Río Cuarto · Base de Conocimiento del Proyecto de Gobierno\n\n"
        "Mapa central de fuentes oficiales, diagnóstico presupuestario, brechas territoriales y ejes de gestión.\n\n"
        "## Ejes del Plan de Gobierno\n"
        "- [[Eje 01 · Autosuficiencia Fiscal y Blindaje del FOP]]\n"
        "- [[Eje 02 · Cierre de Brecha Sanitaria (Agua y Cloacas)]]\n"
        "- [[Eje 03 · Plan de Pavimentación en 8 Barrios Prioritarios]]\n"
        "- [[Eje 04 · Reforma de Higiene Urbana y Flota Vial Propia]]\n"
        "- [[Eje 05 · Seguridad Territorial y Descentralización]]\n\n"
        "## Hallazgos Presupuestarios Clave\n"
        "- [[Hallazgo · Recorte y Subejecución de Obra Pública]]\n"
        "- [[Hallazgo · Desvío del F.O.P.]]\n"
        "- [[Hallazgo · Higiene Urbana]]\n"
        "- [[Hallazgo · Fundaciones Municipales]]\n"
        "- [[Hallazgo · Gasto Tercerizado Evitable]]\n"
        "- [[Hallazgo · Personal Temporario y Contratado]]\n\n"
        "## Perfiles Territoriales (185 Microsectores)\n"
        "- [[Perfil · Déficit Integral]] · [[Perfil · Déficit Sanitario]] · [[Perfil · Déficit Vial]] · [[Perfil · Déficit Gas Luz]] · [[Perfil · En Consolidación]] · [[Perfil · Consolidado]]\n\n"
        "## Fuentes Primarias\n"
        "- [[Fuente · Ordenanza 307-25 Presupuesto 2026]] · [[Fuente · Ejecución Presupuestaria 3T 2026]] · [[Fuente · Calificación FIX SCR Abril 2026]] · [[Fuente · Deuda Pública 3T 2026]] · [[Fuente · SIG Municipal Río Cuarto]] · [[Fuente · IDECOR Mapas Córdoba]] · [[Fuente · Proyecto Presupuesto 2027]]",
    )

    # 7. EXPORT COMPACT GRAPH JSON FOR THE SHAREABLE WEB VIEW (web/public/data/grafo_conocimiento.json)
    nodes = {}
    link_re = re.compile(r"\[\[([^\]|#]+)")

    for dirpath, _dirnames, filenames in os.walk(VAULT):
        if ".obsidian" in dirpath or "scripts" in dirpath:
            continue
        rel_dir = os.path.relpath(dirpath, VAULT)
        group = "inicio" if rel_dir == "." else rel_dir.split(os.sep)[0]
        for fn in sorted(filenames):
            if not fn.endswith(".md"):
                continue
            note_id = fn[:-3]
            fpath = os.path.join(dirpath, fn)
            with open(fpath, encoding="utf-8") as f:
                raw = f.read()
            # Split YAML frontmatter and markdown body
            meta = {}
            body = raw
            if raw.startswith("---"):
                parts = raw.split("---", 2)
                if len(parts) == 3:
                    for line in parts[1].splitlines():
                        if ":" in line:
                            k, v = line.split(":", 1)
                            meta[k.strip()] = v.strip().strip('"')
                    body = parts[2].strip()
            links = list(dict.fromkeys(m.strip() for m in link_re.findall(body)))
            nodes[note_id] = {
                "id": note_id,
                "label": note_id.split(" · ", 1)[-1] if " · " in note_id else note_id,
                "fullTitle": note_id,
                "group": group,
                "tipo": meta.get("tipo", group),
                "path": os.path.relpath(fpath, VAULT),
                "meta": meta,
                "content": body,
                "outLinks": links,
            }

    # Build deduplicated edges and backlinks
    edges = []
    seen_edges = set()
    in_degree = defaultdict(int)
    for nid, n in nodes.items():
        valid_out = []
        for target in n["outLinks"]:
            if target in nodes and target != nid:
                valid_out.append(target)
                ek = (nid, target)
                if ek not in seen_edges:
                    seen_edges.add(ek)
                    edges.append({"source": nid, "target": target})
                    in_degree[target] += 1
        n["outLinks"] = valid_out

    nodes_list = []
    for nid, n in nodes.items():
        n["degree"] = len(n["outLinks"]) + in_degree[nid]
        nodes_list.append(n)

    graph_out = {
        "metadata": {
            "titulo": "Grafo de Conocimiento · Río Cuarto",
            "total_notas": len(nodes_list),
            "total_enlaces": len(edges),
            "vault_path": "conocimiento/",
        },
        "nodes": nodes_list,
        "edges": edges,
    }
    os.makedirs(os.path.dirname(WEB_GRAPH_OUT), exist_ok=True)
    with open(WEB_GRAPH_OUT, "w", encoding="utf-8") as f:
        json.dump(graph_out, f, ensure_ascii=False)

    print(f"Vault built in {VAULT}: {len(nodes_list)} notes, {len(edges)} links")
    print(f"Web graph exported to {WEB_GRAPH_OUT} ({os.path.getsize(WEB_GRAPH_OUT):,} bytes)")


if __name__ == "__main__":
    main()
