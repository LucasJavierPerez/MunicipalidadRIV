#!/usr/bin/env python3
"""
Procesador geoespacial oficial de la Ciudad de Rio Cuarto.
Integra capas oficiales de IDECOR (WFS Mapas Cordoba) + red vial y equipamiento
de OpenStreetMap para calcular indicadores territoriales verificables por Vecinal/Barrio.
"""
import json
import math
import os
from collections import Counter, defaultdict

BASE = "/Users/lucasjavierperez/Documents/toño/municipalidad/mapa"
RAW_DIR = os.path.join(BASE, "datos_oficiales")
OUT_DIR = os.path.join(BASE, "datos_procesados")
os.makedirs(OUT_DIR, exist_ok=True)


def haversine_km(lon1, lat1, lon2, lat2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def ring_area_m2(ring):
    """Approximate polygon area in m2 using equirectangular projection at Rio Cuarto lat (-33.13)."""
    if len(ring) < 3:
        return 0.0
    lat0 = math.radians(-33.13)
    m_per_deg_lat = 111132.0
    m_per_deg_lon = 111320.0 * math.cos(lat0)
    area = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i][0] * m_per_deg_lon, ring[i][1] * m_per_deg_lat
        x2, y2 = ring[i + 1][0] * m_per_deg_lon, ring[i + 1][1] * m_per_deg_lat
        area += x1 * y2 - x2 * y1
    return abs(area) / 2.0


def geom_area_m2(geom):
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    if gtype == "Polygon":
        total = ring_area_m2(coords[0]) if coords else 0.0
        for hole in coords[1:]:
            total -= ring_area_m2(hole)
        return max(0.0, total)
    elif gtype == "MultiPolygon":
        total = 0.0
        for poly in coords:
            if poly:
                a = ring_area_m2(poly[0])
                for hole in poly[1:]:
                    a -= ring_area_m2(hole)
                total += max(0.0, a)
        return total
    return 0.0


def geom_bbox(geom):
    xs, ys = [], []

    def walk(c):
        if isinstance(c, (list, tuple)) and len(c) >= 2 and isinstance(c[0], (int, float)):
            xs.append(c[0])
            ys.append(c[1])
        elif isinstance(c, (list, tuple)):
            for item in c:
                walk(item)

    walk(geom.get("coordinates", []))
    if not xs:
        return (0, 0, 0, 0)
    return (min(xs), min(ys), max(xs), max(ys))


def geom_centroid(geom):
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    ring = None
    if gtype == "Point":
        return coords[0], coords[1]
    elif gtype == "Polygon" and coords:
        ring = coords[0]
    elif gtype == "MultiPolygon" and coords:
        # largest polygon outer ring
        ring = max((p[0] for p in coords if p), key=ring_area_m2, default=None)
    if not ring:
        b = geom_bbox(geom)
        return ((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)
    lon = sum(p[0] for p in ring) / len(ring)
    lat = sum(p[1] for p in ring) / len(ring)
    return lon, lat


def point_in_ring(x, y, ring):
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) + 1e-15) + xi):
            inside = not inside
        j = i
    return inside


def point_in_geom(x, y, geom, bbox=None):
    if bbox and not (bbox[0] <= x <= bbox[2] and bbox[1] <= y <= bbox[3]):
        return False
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    if gtype == "Polygon":
        if not coords or not point_in_ring(x, y, coords[0]):
            return False
        for hole in coords[1:]:
            if point_in_ring(x, y, hole):
                return False
        return True
    elif gtype == "MultiPolygon":
        for poly in coords:
            if poly and point_in_ring(x, y, poly[0]):
                in_hole = any(point_in_ring(x, y, hole) for hole in poly[1:])
                if not in_hole:
                    return True
        return False
    return False


def round_coords(coords, decimals=5):
    if isinstance(coords, (list, tuple)):
        if len(coords) >= 2 and isinstance(coords[0], (int, float)):
            return [round(coords[0], decimals), round(coords[1], decimals)]
        return [round_coords(c, decimals) for c in coords]
    return coords


def simplify_geom(geom, decimals=5):
    return {"type": geom["type"], "coordinates": round_coords(geom["coordinates"], decimals)}


def main():
    # Load official IDECOR layers
    with open(os.path.join(RAW_DIR, "vecinales.geojson"), encoding="utf-8") as f:
        vecinales_raw = json.load(f)
    with open(os.path.join(RAW_DIR, "dispensarios_puntos.geojson"), encoding="utf-8") as f:
        disp_pts = json.load(f)
    with open(os.path.join(RAW_DIR, "dispensarios_cobertura.geojson"), encoding="utf-8") as f:
        disp_cov = json.load(f)
    with open(os.path.join(RAW_DIR, "espacios_verdes.geojson"), encoding="utf-8") as f:
        ev_raw = json.load(f)
    with open(os.path.join(RAW_DIR, "escuelas_idecor.geojson"), encoding="utf-8") as f:
        esc_raw = json.load(f)
    with open(os.path.join(RAW_DIR, "salud_idecor.geojson"), encoding="utf-8") as f:
        salud_raw = json.load(f)
    with open(os.path.join(RAW_DIR, "planeamiento_urbano.geojson"), encoding="utf-8") as f:
        pu_raw = json.load(f)
    with open(os.path.join(RAW_DIR, "osm_riocuarto_raw.json"), encoding="utf-8") as f:
        osm = json.load(f)

    # Prepare vecinales index (deduplicate official S/D sectors sharing codvec=99)
    vec_records = []
    seen_ids = Counter()
    sd_counter = 0
    for idx, feat in enumerate(vecinales_raw["features"]):
        props = feat["properties"]
        geom = feat["geometry"]
        bbox = geom_bbox(geom)
        clon, clat = geom_centroid(geom)
        area_km2 = geom_area_m2(geom) / 1e6
        codvec = props.get("codvec", idx)
        raw_nombre = (props.get("nombre") or "").strip()
        if not raw_nombre or raw_nombre.upper() in ("S/D", "SIN DATOS", "SIN DENOMINACION"):
            sd_counter += 1
            nombre = f"Sin denominación oficial (sector {sd_counter})"
        else:
            nombre = raw_nombre.title()
        base_id = f"vec-{codvec}"
        seen_ids[base_id] += 1
        uid = base_id if seen_ids[base_id] == 1 else f"{base_id}-{seen_ids[base_id]}"
        vec_records.append({
            "idx": idx,
            "id": uid,
            "codvec": codvec,
            "nombre": nombre,
            "geom": geom,
            "bbox": bbox,
            "centroid": [round(clon, 5), round(clat, 5)],
            "area_km2": round(area_km2, 3),
            "calles_km_total": 0.0,
            "calles_km_pavimentado": 0.0,
            "calles_km_tierra_ripio": 0.0,
            "calles_km_sin_dato": 0.0,
            "espacios_verdes_cant": 0,
            "espacios_verdes_ha": 0.0,
            "escuelas_cant": 0,
            "salud_cant": 0,
            "dispensarios_cant": 0,
            "comisarias_cant": 0,
            "en_cobertura_dispensario": False,
            "dispensario_cercano": None,
            "dist_dispensario_km": None,
            "dist_comisaria_km": None,
            "zonificacion": None,
        })

    def find_vecinal(lon, lat):
        for v in vec_records:
            if point_in_geom(lon, lat, v["geom"], v["bbox"]):
                return v
        return None

    # 1. Dispensarios coverage & nearest dispensario
    disp_points_clean = []
    for f in disp_pts["features"]:
        clon, clat = geom_centroid(f["geometry"])
        name = (f["properties"].get("nombre") or "Dispensario").strip().title()
        disp_points_clean.append({"name": name, "lon": round(clon, 5), "lat": round(clat, 5), "tipo": "dispensario"})
        v = find_vecinal(clon, clat)
        if v:
            v["dispensarios_cant"] += 1

    cov_geoms = [(f["geometry"], geom_bbox(f["geometry"]), f["properties"].get("jurisd", "")) for f in disp_cov["features"]]
    for v in vec_records:
        clon, clat = v["centroid"]
        for g, bb, jurisd in cov_geoms:
            if point_in_geom(clon, clat, g, bb):
                v["en_cobertura_dispensario"] = True
                break
        if disp_points_clean:
            nearest = min(disp_points_clean, key=lambda d: haversine_km(clon, clat, d["lon"], d["lat"]))
            v["dispensario_cercano"] = nearest["name"]
            v["dist_dispensario_km"] = round(haversine_km(clon, clat, nearest["lon"], nearest["lat"]), 2)

    # 2. Urban planning predominant zone at centroid
    pu_geoms = [(f["geometry"], geom_bbox(f["geometry"]), f["properties"].get("nome") or f["properties"].get("zpu") or "") for f in pu_raw["features"]]
    for v in vec_records:
        clon, clat = v["centroid"]
        for g, bb, zname in pu_geoms:
            if point_in_geom(clon, clat, g, bb):
                v["zonificacion"] = zname.strip().title()
                break
        if not v["zonificacion"]:
            v["zonificacion"] = "Sin zonificación específica / Periurbano"

    # 3. Espacios Verdes (514 polygons)
    ev_features_out = []
    for f in ev_raw["features"]:
        geom = f["geometry"]
        clon, clat = geom_centroid(geom)
        area_ha = geom_area_m2(geom) / 10000.0
        v = find_vecinal(clon, clat)
        if v:
            v["espacios_verdes_cant"] += 1
            v["espacios_verdes_ha"] += area_ha
        ev_features_out.append({
            "type": "Feature",
            "properties": {
                "nombre": (f["properties"].get("nombre") or "Espacio Verde").strip().title(),
                "area_ha": round(area_ha, 3),
            },
            "geometry": simplify_geom(geom, 5),
        })

    # 4. Escuelas IDECOR (191 points)
    escuelas_out = []
    for f in esc_raw["features"]:
        clon, clat = geom_centroid(f["geometry"])
        props = f["properties"]
        name = (props.get("nombre") or props.get("establecimiento") or props.get("nom_est") or "Establecimiento Educativo").strip()
        v = find_vecinal(clon, clat)
        if v:
            v["escuelas_cant"] += 1
        escuelas_out.append({
            "type": "Feature",
            "properties": {"nombre": name, "tipo": "escuela", "fuente": "IDECOR"},
            "geometry": {"type": "Point", "coordinates": [round(clon, 5), round(clat, 5)]},
        })

    # 5. Salud IDECOR (20 points)
    salud_out = []
    for f in salud_raw["features"]:
        clon, clat = geom_centroid(f["geometry"])
        props = f["properties"]
        name = (props.get("nombre") or props.get("efector") or "Centro de Salud").strip()
        v = find_vecinal(clon, clat)
        if v:
            v["salud_cant"] += 1
        salud_out.append({
            "type": "Feature",
            "properties": {"nombre": name, "tipo": "salud", "fuente": "IDECOR"},
            "geometry": {"type": "Point", "coordinates": [round(clon, 5), round(clat, 5)]},
        })
    for dp in disp_points_clean:
        salud_out.append({
            "type": "Feature",
            "properties": {"nombre": dp["name"], "tipo": "dispensario", "fuente": "IDECOR"},
            "geometry": {"type": "Point", "coordinates": [dp["lon"], dp["lat"]]},
        })

    # 6. OSM roads (surface classification) + safety POIs + waterways
    osm_nodes = {e["id"]: (e["lon"], e["lat"]) for e in osm["elements"] if e["type"] == "node" and "lon" in e}

    PAVED = {"paved", "asphalt", "concrete", "concrete:plates", "paving_stones", "cobblestone", "sett"}
    UNPAVED = {"unpaved", "compacted", "dirt", "sand", "gravel", "fine_gravel", "ground", "mud", "earth", "grass"}

    roads_unpaved_feats = []
    roads_paved_major_feats = []
    waterways_feats = []
    seguridad_pois = []

    for e in osm["elements"]:
        tags = e.get("tags", {})
        if e["type"] == "node" and tags.get("amenity") in ("police", "fire_station", "hospital", "clinic"):
            am = tags["amenity"]
            name = tags.get("name") or ("Comisaría / Policía" if am == "police" else "Bomberos" if am == "fire_station" else "Centro Médico")
            if am in ("police", "fire_station"):
                seguridad_pois.append({
                    "type": "Feature",
                    "properties": {"nombre": name, "tipo": am, "fuente": "OpenStreetMap"},
                    "geometry": {"type": "Point", "coordinates": [round(e["lon"], 5), round(e["lat"], 5)]},
                })
                if am == "police":
                    v = find_vecinal(e["lon"], e["lat"])
                    if v:
                        v["comisarias_cant"] += 1
        elif e["type"] == "way":
            nds = [osm_nodes[nid] for nid in e.get("nodes", []) if nid in osm_nodes]
            if len(nds) < 2:
                continue
            if tags.get("amenity") in ("police", "fire_station"):
                clon = sum(p[0] for p in nds) / len(nds)
                clat = sum(p[1] for p in nds) / len(nds)
                am = tags["amenity"]
                name = tags.get("name") or ("Comisaría / Policía" if am == "police" else "Bomberos")
                seguridad_pois.append({
                    "type": "Feature",
                    "properties": {"nombre": name, "tipo": am, "fuente": "OpenStreetMap"},
                    "geometry": {"type": "Point", "coordinates": [round(clon, 5), round(clat, 5)]},
                })
                if am == "police":
                    v = find_vecinal(clon, clat)
                    if v:
                        v["comisarias_cant"] += 1
            elif "waterway" in tags:
                waterways_feats.append({
                    "type": "Feature",
                    "properties": {"nombre": tags.get("name") or "Río Cuarto", "tipo": tags["waterway"]},
                    "geometry": {"type": "LineString", "coordinates": [[round(p[0], 5), round(p[1], 5)] for p in nds]},
                })
            elif "highway" in tags:
                surf = tags.get("surface", "").lower()
                if surf in UNPAVED:
                    cat = "tierra_ripio"
                elif surf in PAVED:
                    cat = "pavimentado"
                else:
                    cat = "sin_dato"

                # Segment length and assign by midpoint to vecinal
                seg_len = sum(haversine_km(nds[k][0], nds[k][1], nds[k + 1][0], nds[k + 1][1]) for k in range(len(nds) - 1))
                mid = nds[len(nds) // 2]
                v = find_vecinal(mid[0], mid[1])
                if v:
                    v["calles_km_total"] += seg_len
                    if cat == "pavimentado":
                        v["calles_km_pavimentado"] += seg_len
                    elif cat == "tierra_ripio":
                        v["calles_km_tierra_ripio"] += seg_len
                    else:
                        v["calles_km_sin_dato"] += seg_len

                coords_r = [[round(p[0], 5), round(p[1], 5)] for p in nds]
                if cat == "tierra_ripio":
                    roads_unpaved_feats.append({
                        "type": "Feature",
                        "properties": {
                            "nombre": tags.get("name") or "Calle sin nombre",
                            "surface": surf,
                            "highway": tags["highway"],
                            "km": round(seg_len, 3),
                        },
                        "geometry": {"type": "LineString", "coordinates": coords_r},
                    })
                elif cat == "pavimentado" or tags["highway"] in ("trunk", "primary", "secondary", "tertiary"):
                    roads_paved_major_feats.append({
                        "type": "Feature",
                        "properties": {
                            "nombre": tags.get("name") or "",
                            "surface": surf or "sin_dato",
                            "highway": tags["highway"],
                            "cat": cat,
                        },
                        "geometry": {"type": "LineString", "coordinates": coords_r},
                    })

    # Nearest police station distance
    police_pts = [p for p in seguridad_pois if p["properties"]["tipo"] == "police"]
    for v in vec_records:
        clon, clat = v["centroid"]
        if police_pts:
            dists = [haversine_km(clon, clat, p["geometry"]["coordinates"][0], p["geometry"]["coordinates"][1]) for p in police_pts]
            v["dist_comisaria_km"] = round(min(dists), 2)

    # Finalize vecinal indicators & composite priority index (100% transparent, strictly derived from verifiable data)
    vecinales_enriched = []
    for v in vec_records:
        km_tot = round(v["calles_km_total"], 2)
        km_pav = round(v["calles_km_pavimentado"], 2)
        km_tie = round(v["calles_km_tierra_ripio"], 2)
        km_sd = round(v["calles_km_sin_dato"], 2)
        km_relev = km_pav + km_tie
        pct_tierra_relev = round((km_tie / km_relev * 100), 1) if km_relev > 0.2 else None
        pct_tierra_total = round((km_tie / km_tot * 100), 1) if km_tot > 0.2 else 0.0
        ev_ha = round(v["espacios_verdes_ha"], 2)
        ev_pct_area = round((ev_ha / (v["area_km2"] * 100) * 100), 1) if v["area_km2"] > 0 else 0.0

        # Priority score (0-100) strictly from verified physical gaps:
        # - Unpaved roads share (up to 40 pts)
        # - Outside dispensario coverage or far from dispensario (up to 25 pts)
        # - Distance to nearest police station (up to 20 pts)
        # - Lack of green spaces (up to 15 pts)
        score_vial = min(40.0, (pct_tierra_relev if pct_tierra_relev is not None else pct_tierra_total) * 0.45)
        score_salud = (18.0 if not v["en_cobertura_dispensario"] else 0.0) + min(7.0, (v["dist_dispensario_km"] or 0) * 2.5)
        score_seg = min(20.0, max(0.0, ((v["dist_comisaria_km"] or 0) - 0.8) * 5.0))
        score_ev = 15.0 if v["espacios_verdes_cant"] == 0 else max(0.0, 10.0 - ev_pct_area * 1.5)
        indice_brecha = round(min(100.0, score_vial + score_salud + score_seg + score_ev), 1)

        # Estimated blocks of dirt road needing pavement (~100m per cuadra = 10 cuadras per km)
        cuadras_tierra_est = int(round(km_tie * 10))

        props = {
            "id": v["id"],
            "codvec": v["codvec"],
            "nombre": v["nombre"],
            "centroid": v["centroid"],
            "area_km2": v["area_km2"],
            "zonificacion": v["zonificacion"],
            "calles_km_total": km_tot,
            "calles_km_pavimentado": km_pav,
            "calles_km_tierra_ripio": km_tie,
            "calles_km_sin_dato": km_sd,
            "pct_tierra_relevado": pct_tierra_relev,
            "pct_tierra_total": pct_tierra_total,
            "cuadras_tierra_relevadas": cuadras_tierra_est,
            "espacios_verdes_cant": v["espacios_verdes_cant"],
            "espacios_verdes_ha": ev_ha,
            "espacios_verdes_pct": ev_pct_area,
            "escuelas_cant": v["escuelas_cant"],
            "salud_cant": v["salud_cant"],
            "dispensarios_cant": v["dispensarios_cant"],
            "en_cobertura_dispensario": v["en_cobertura_dispensario"],
            "dispensario_cercano": v["dispensario_cercano"],
            "dist_dispensario_km": v["dist_dispensario_km"],
            "comisarias_cant": v["comisarias_cant"],
            "dist_comisaria_km": v["dist_comisaria_km"],
            "indice_brecha": indice_brecha,
        }
        vecinales_enriched.append({
            "type": "Feature",
            "properties": props,
            "geometry": simplify_geom(v["geom"], 5),
        })

    # Simplify dispensarios_cobertura & planeamiento_urbano for web
    disp_cov_out = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"jurisd": f["properties"].get("jurisd", ""), "nrodisp": f["properties"].get("nrodisp", "")},
                "geometry": simplify_geom(f["geometry"], 5),
            }
            for f in disp_cov["features"]
        ],
    }

    # Write processed GeoJSONs
    outputs = {
        "vecinales_indicadores.geojson": {"type": "FeatureCollection", "features": vecinales_enriched},
        "calles_sin_pavimentar.geojson": {"type": "FeatureCollection", "features": roads_unpaved_feats},
        "calles_pavimentadas_y_principales.geojson": {"type": "FeatureCollection", "features": roads_paved_major_feats},
        "salud_y_dispensarios.geojson": {"type": "FeatureCollection", "features": salud_out},
        "dispensarios_cobertura.geojson": disp_cov_out,
        "escuelas.geojson": {"type": "FeatureCollection", "features": escuelas_out},
        "seguridad_comisarias_bomberos.geojson": {"type": "FeatureCollection", "features": seguridad_pois},
        "espacios_verdes.geojson": {"type": "FeatureCollection", "features": ev_features_out},
        "cursos_agua.geojson": {"type": "FeatureCollection", "features": waterways_feats},
    }

    for fname, obj in outputs.items():
        p = os.path.join(OUT_DIR, fname)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False)
        print(f"Wrote {fname}: {len(obj['features'])} features ({os.path.getsize(p):,} bytes)")

    # Print top 10 vecinales by verified gap index
    print("\n=== TOP 12 VECINALES POR INDICE DE BRECHA TERRITORIAL (DATOS VERIFICABLES) ===")
    ranked = sorted(vecinales_enriched, key=lambda x: x["properties"]["indice_brecha"], reverse=True)
    for r in ranked[:12]:
        p = r["properties"]
        print(
            f"  {p['nombre']:<32} | Brecha={p['indice_brecha']:4.1f} | Tierra={p['calles_km_tierra_ripio']:5.1f}km ({p['cuadras_tierra_relevadas']:3d} cuadras) | "
            f"CobDisp={'SI' if p['en_cobertura_dispensario'] else 'NO'} ({p['dist_dispensario_km']}km) | DistPol={p['dist_comisaria_km']}km | EV={p['espacios_verdes_cant']}"
        )


if __name__ == "__main__":
    main()
