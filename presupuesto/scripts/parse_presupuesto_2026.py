#!/usr/bin/env python3
"""
Parser exhaustivo y reconciliado del Presupuesto 2026 y Ejecucion 3T 2026
de la Municipalidad de Rio Cuarto (fuentes oficiales: Secretaria de Economia e Innovacion).
"""
import json
import os
import re
from collections import defaultdict

BASE = "/Users/lucasjavierperez/Documents/toño/municipalidad/presupuesto"
TXT_DIR = os.path.join(BASE, "texto_extraido")
OUT_DIR = os.path.join(BASE, "datos_procesados")
os.makedirs(OUT_DIR, exist_ok=True)

NUM_RE = re.compile(r"-?\d{1,3}(?:\.\d{3})*,\d{2}")


def parse_ar(s: str) -> float:
    return float(s.replace(".", "").replace(",", "."))


def clean_name(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def parse_gastos():
    path = os.path.join(TXT_DIR, "ejecucion_2026_3t_anexo2_gastos.txt")
    with open(path, encoding="utf-8") as f:
        lines = f.readlines()

    areas = []
    current_area = None
    current_subarea = None
    current_prog = None
    current_subprog = None
    current_inciso = None
    current_ppri = None

    inciso_totals = defaultdict(lambda: {"original": 0.0, "modificado": 0.0, "ejecutado": 0.0, "pagado": 0.0})
    finalidad_totals = defaultdict(lambda: {"original": 0.0, "modificado": 0.0, "ejecutado": 0.0})
    ods_totals = defaultdict(lambda: {"original": 0.0, "modificado": 0.0, "ejecutado": 0.0})
    ppri_totals = defaultdict(lambda: {"name": "", "inciso": "", "ejecutado": 0.0, "pagado": 0.0})
    ppar_totals = defaultdict(lambda: {"name": "", "inciso": "", "ppri": "", "ejecutado": 0.0, "pagado": 0.0})

    # Regexes for hierarchy codes at start of line (area/subarea must be followed by uppercase text, never numeric continuation lines starting with 0,00)
    re_area_sub = re.compile(r"^\s*([1-9]\d?),(\d{2})\s+([A-ZÁÉÍÓÚÑ].+)$")
    re_prog_sub = re.compile(r"^\s*(\d{2})\.(\d{2})\.(\d{4})\.(\d{2})\s+(.+)$")
    re_item = re.compile(r"^\s*(\d{2})\.(\d{2})\.(\d{4})\.(\d{2})\.(\d{2})\.(\d{2})\.(\d{2})\s+(.+)$")

    def extract_nums_and_label(rest, idx):
        """Extract Argentine formatted numbers from rest (and up to 3 wrapped continuation lines)."""
        matches = list(NUM_RE.finditer(rest))
        if len(matches) >= 3:
            label = clean_name(rest[: matches[0].start()])
            nums = [parse_ar(m.group(0)) for m in matches]
            tail = clean_name(rest[matches[-1].end() :])
            return label, nums, tail
        acc_label = [rest]
        for step in range(1, 4):
            if idx + step >= len(lines):
                break
            nl = lines[idx + step]
            if re_area_sub.match(nl) or re_prog_sub.match(nl) or re_item.match(nl) or "\x0c" in nl:
                break
            m2 = list(NUM_RE.finditer(nl))
            if len(m2) >= 3:
                acc_label.append(nl[: m2[0].start()])
                label = clean_name(" ".join(acc_label))
                nums = [parse_ar(m.group(0)) for m in m2]
                tail = clean_name(nl[m2[-1].end() :])
                return label, nums, tail
            if nl.strip():
                acc_label.append(nl.strip())
        return clean_name(" ".join(acc_label)), [parse_ar(m.group(0)) for m in matches], ""

    def map_full_cols(nums):
        """Full 9-column row: Original, Modificado, Preventivo, Definitivo, SaldoDef, SaldoDisp, Ejecutado, Pagado, SaldoPagar."""
        if len(nums) >= 9:
            return {
                "original": nums[0],
                "modificado": nums[1],
                "preventivo": nums[2],
                "definitivo": nums[3],
                "saldo_definitivo": nums[4],
                "saldo_disponible": nums[5],
                "ejecutado": nums[6],
                "pagado": nums[7],
                "saldo_pagar": nums[8],
            }
        elif len(nums) == 5:
            # Detail line (P.Pri / P.Par): Preventivo, Definitivo, Total Ejecutado, Pagado, Saldo a pagar
            return {
                "original": 0.0,
                "modificado": 0.0,
                "preventivo": nums[0],
                "definitivo": nums[1],
                "saldo_definitivo": 0.0,
                "saldo_disponible": 0.0,
                "ejecutado": nums[2],
                "pagado": nums[3],
                "saldo_pagar": nums[4],
            }
        return None

    grand_total = None

    i = 0
    while i < len(lines):
        line = lines[i]
        nxt = lines[i + 1] if i + 1 < len(lines) else None

        if "TOTALES PRESUPUESTO EJECUTADO" in line:
            nums = [parse_ar(x) for x in NUM_RE.findall(line)]
            grand_total = map_full_cols(nums)
            i += 1
            continue

        # 1. Item line (7 segments: AA.SS.PPPP.SP.II.PP.PR)
        m = re_item.match(line)
        if m:
            aa, ss, pppp, sp, ii, pp, pr, rest = m.groups()
            label, nums, _ = extract_nums_and_label(rest, i)
            cols = map_full_cols(nums)
            if cols:
                code = f"{aa}.{ss}.{pppp}.{sp}.{ii}.{pp}.{pr}"
                if pp == "00" and pr == "00":
                    # Inciso level!
                    inc_obj = {
                        "code": code,
                        "inciso": ii,
                        "name": label,
                        "original": cols["original"],
                        "modificado": cols["modificado"],
                        "ejecutado": cols["ejecutado"],
                        "pagado": cols["pagado"],
                        "partidas": [],
                    }
                    if current_subprog is not None:
                        current_subprog["incisos"].append(inc_obj)
                    current_inciso = inc_obj
                    current_ppri = None
                    inciso_totals[ii]["name"] = label
                    inciso_totals[ii]["original"] += cols["original"]
                    inciso_totals[ii]["modificado"] += cols["modificado"]
                    inciso_totals[ii]["ejecutado"] += cols["ejecutado"]
                    inciso_totals[ii]["pagado"] += cols["pagado"]
                elif pr == "00":
                    # Partida Principal level (5 cols: prev, def, ejec, pag, saldo)
                    ppri_obj = {
                        "code": f"{ii}.{pp}",
                        "name": label,
                        "ejecutado": cols["ejecutado"],
                        "pagado": cols["pagado"],
                        "parciales": [],
                    }
                    if current_inciso is not None:
                        current_inciso["partidas"].append(ppri_obj)
                    current_ppri = ppri_obj
                    k = f"{ii}.{pp}"
                    ppri_totals[k]["name"] = label
                    ppri_totals[k]["inciso"] = ii
                    ppri_totals[k]["ejecutado"] += cols["ejecutado"]
                    ppri_totals[k]["pagado"] += cols["pagado"]
                else:
                    # Partida Parcial level
                    ppar_obj = {
                        "code": f"{ii}.{pp}.{pr}",
                        "name": label,
                        "ejecutado": cols["ejecutado"],
                        "pagado": cols["pagado"],
                    }
                    if current_ppri is not None:
                        current_ppri["parciales"].append(ppar_obj)
                    k = f"{ii}.{pp}.{pr}"
                    ppar_totals[k]["name"] = label
                    ppar_totals[k]["inciso"] = ii
                    ppar_totals[k]["ppri"] = f"{ii}.{pp}"
                    ppar_totals[k]["ejecutado"] += cols["ejecutado"]
                    ppar_totals[k]["pagado"] += cols["pagado"]
            i += 1
            continue

        # 2. Program / Subprogram line (4 segments: AA.SS.PPPP.SP)
        m = re_prog_sub.match(line)
        if m:
            aa, ss, pppp, sp, rest = m.groups()
            label, nums, tail = extract_nums_and_label(rest, i)
            cols = map_full_cols(nums)
            if cols:
                code = f"{aa}.{ss}.{pppp}.{sp}"
                if sp == "00":
                    prog_obj = {
                        "code": code,
                        "name": label,
                        "original": cols["original"],
                        "modificado": cols["modificado"],
                        "ejecutado": cols["ejecutado"],
                        "pagado": cols["pagado"],
                        "subprogramas": [],
                    }
                    if current_subarea is not None:
                        current_subarea["programas"].append(prog_obj)
                    elif current_area is not None:
                        # Some areas (like 50 EMOS, 90 Deuda, 91 Obligaciones) may have direct programs or subareas
                        if not current_area["subareas"]:
                            current_subarea = {
                                "code": f"{int(aa)},{ss}",
                                "name": current_area["name"],
                                "original": current_area["original"],
                                "modificado": current_area["modificado"],
                                "ejecutado": current_area["ejecutado"],
                                "pagado": current_area["pagado"],
                                "programas": [],
                            }
                            current_area["subareas"].append(current_subarea)
                        current_subarea["programas"].append(prog_obj)
                    current_prog = prog_obj
                    current_subprog = None
                    current_inciso = None
                else:
                    # Parse ODS and Finalidad Funcion from tail
                    ods = ""
                    fin_code = ""
                    fin_name = ""
                    if tail:
                        fm = re.search(r"(\d{2}\.\d{2}\.\d{2})\s*(.*)$", tail)
                        if fm:
                            ods = clean_name(tail[: fm.start()])
                            fin_code = fm.group(1)
                            fin_name = clean_name(fm.group(2))
                        else:
                            ods = tail
                    subprog_obj = {
                        "code": code,
                        "name": label,
                        "original": cols["original"],
                        "modificado": cols["modificado"],
                        "ejecutado": cols["ejecutado"],
                        "pagado": cols["pagado"],
                        "ods": ods,
                        "finalidad_code": fin_code,
                        "finalidad_name": fin_name,
                        "incisos": [],
                    }
                    if current_prog is not None:
                        current_prog["subprogramas"].append(subprog_obj)
                    current_subprog = subprog_obj
                    current_inciso = None
                    if fin_code:
                        fk = f"{fin_code} {fin_name}".strip()
                        finalidad_totals[fk]["original"] += cols["original"]
                        finalidad_totals[fk]["modificado"] += cols["modificado"]
                        finalidad_totals[fk]["ejecutado"] += cols["ejecutado"]
                    if ods:
                        om = re.match(r"^(\d+)", ods)
                        ok = f"ODS {om.group(1)}" if om else ods[:30]
                        ods_totals[ok]["original"] += cols["original"]
                        ods_totals[ok]["modificado"] += cols["modificado"]
                        ods_totals[ok]["ejecutado"] += cols["ejecutado"]
            i += 1
            continue

        # 3. Area / Subarea line (X,YY where X >= 1 and concept starts with uppercase letter)
        m = re_area_sub.match(line)
        if m:
            a_str, sa_str, rest = m.groups()
            a_int, sa_int = int(a_str), int(sa_str)
            if a_int >= 1 and re.match(r"^[A-ZÁÉÍÓÚÑ]", rest.strip()):
                label, nums, _ = extract_nums_and_label(rest, i)
                cols = map_full_cols(nums)
                if cols:
                    if sa_int == 0:
                        area_obj = {
                            "code": f"{a_int:02d}",
                            "raw_code": f"{a_int},{sa_str}",
                            "name": label,
                            "original": cols["original"],
                            "modificado": cols["modificado"],
                            "ejecutado": cols["ejecutado"],
                            "pagado": cols["pagado"],
                            "saldo_pagar": cols["saldo_pagar"],
                            "subareas": [],
                        }
                        areas.append(area_obj)
                        current_area = area_obj
                        current_subarea = None
                        current_prog = None
                        current_subprog = None
                        current_inciso = None
                    else:
                        sub_obj = {
                            "code": f"{a_int:02d}.{sa_str}",
                            "name": label,
                            "original": cols["original"],
                            "modificado": cols["modificado"],
                            "ejecutado": cols["ejecutado"],
                            "pagado": cols["pagado"],
                            "programas": [],
                        }
                        if current_area is not None:
                            current_area["subareas"].append(sub_obj)
                        current_subarea = sub_obj
                        current_prog = None
                        current_subprog = None
                        current_inciso = None
            i += 1
            continue

        i += 1

    return {
        "grand_total": grand_total,
        "areas": areas,
        "inciso_totals": dict(inciso_totals),
        "finalidad_totals": dict(finalidad_totals),
        "ods_totals": dict(ods_totals),
        "ppri_totals": dict(ppri_totals),
        "ppar_totals": dict(ppar_totals),
    }


def parse_recursos():
    path = os.path.join(TXT_DIR, "ejecucion_2026_3t_anexo1_recursos.txt")
    with open(path, encoding="utf-8") as f:
        lines = f.readlines()

    re_acc = re.compile(r"^\s*(\d{2}(?:\.\d{2}){7})\s+(.+)$")
    rows = []
    i = 0
    while i < len(lines):
        line = lines[i]
        m = re_acc.match(line)
        if m:
            code = m.group(1)
            rest = m.group(2)
            # Collect wrapped continuation lines until next account code or page header/footer
            block = rest
            j = i + 1
            while j < len(lines):
                nl = lines[j]
                if re_acc.match(nl) or "Municipalidad de Río Cuarto" in nl or "TOTALES" in nl or "Cuenta" in nl and "Original" in nl or "\x0c" in nl:
                    break
                if nl.strip():
                    block += " " + nl.strip()
                j += 1
            nums = [parse_ar(x) for x in NUM_RE.findall(block)]
            # Remove numbers from block to get clean label
            label_clean = clean_name(NUM_RE.sub("", block))
            if len(nums) >= 3:
                # Take the 3 columns: Original, Vigente, Total (Recaudado)
                parts = code.split(".")
                depth = sum(1 for p in parts if p != "00")
                rows.append({
                    "code": code,
                    "depth": depth,
                    "name": label_clean[:120],
                    "original": nums[0],
                    "vigente": nums[1],
                    "recaudado": nums[2],
                })
            i = j
            continue
        i += 1
    return rows


def main():
    gastos = parse_gastos()
    recursos = parse_recursos()

    # Reconciliation checks!
    gt = gastos["grand_total"]
    sum_areas_orig = sum(a["original"] for a in gastos["areas"])
    sum_areas_mod = sum(a["modificado"] for a in gastos["areas"])
    sum_areas_ejec = sum(a["ejecutado"] for a in gastos["areas"])
    sum_inc_orig = sum(v["original"] for v in gastos["inciso_totals"].values())
    sum_inc_mod = sum(v["modificado"] for v in gastos["inciso_totals"].values())
    sum_inc_ejec = sum(v["ejecutado"] for v in gastos["inciso_totals"].values())

    print("=== RECONCILIACION GASTOS 2026 ===")
    print(f"Oficial Grand Total:  Orig={gt['original']:18,.2f} | Mod={gt['modificado']:18,.2f} | Ejec={gt['ejecutado']:18,.2f}")
    print(f"Suma 22 Areas:        Orig={sum_areas_orig:18,.2f} | Mod={sum_areas_mod:18,.2f} | Ejec={sum_areas_ejec:18,.2f}")
    print(f"Diff Areas vs Total:  Orig={sum_areas_orig-gt['original']:18,.2f} | Mod={sum_areas_mod-gt['modificado']:18,.2f} | Ejec={sum_areas_ejec-gt['ejecutado']:18,.2f}")
    print(f"Suma Incisos:         Orig={sum_inc_orig:18,.2f} | Mod={sum_inc_mod:18,.2f} | Ejec={sum_inc_ejec:18,.2f}")
    print(f"Diff Incisos vs Tot:  Orig={sum_inc_orig-gt['original']:18,.2f} | Mod={sum_inc_mod-gt['modificado']:18,.2f} | Ejec={sum_inc_ejec-gt['ejecutado']:18,.2f}")

    print("\n=== POR INCISO (OBJETO DEL GASTO) ===")
    for ii, v in sorted(gastos["inciso_totals"].items()):
        pct_mod = v["modificado"] / gt["modificado"] * 100
        pct_ej = v["ejecutado"] / gt["ejecutado"] * 100
        print(f"  Inc {ii} | {v['name']:<38} | Orig: {v['original']/1e6:9,.1f}M | Mod: {v['modificado']/1e6:9,.1f}M ({pct_mod:4.1f}%) | Ejec: {v['ejecutado']/1e6:9,.1f}M ({pct_ej:4.1f}%)")

    print("\n=== TOP 20 PARTIDAS PARCIALES EJECUTADAS (3T 2026) ===")
    top_ppar = sorted(gastos["ppar_totals"].items(), key=lambda kv: kv[1]["ejecutado"], reverse=True)[:20]
    for code, v in top_ppar:
        print(f"  {code:<10} | {v['name']:<48} | Ejec: {v['ejecutado']/1e6:9,.1f}M")

    print("\n=== RECURSOS NIVEL 1 Y 2 ===")
    rec_top = [r for r in recursos if r["depth"] <= 2]
    for r in rec_top:
        indent = "  " * r["depth"]
        print(f"{indent}{r['code']} | {r['name']:<48} | Orig: {r['original']/1e6:9,.1f}M | Vig: {r['vigente']/1e6:9,.1f}M | Rec: {r['recaudado']/1e6:9,.1f}M")

    # Save full parsed dataset
    out_file = os.path.join(OUT_DIR, "presupuesto_2026_completo.json")
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump({"gastos": gastos, "recursos": recursos}, f, ensure_ascii=False, indent=2)
    print(f"\nGuardado en {out_file} ({os.path.getsize(out_file):,} bytes)")


if __name__ == "__main__":
    main()
