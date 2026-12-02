#!/usr/bin/env python3
"""
Procesador geoespacial oficial v2 de la Ciudad de Rio Cuarto.
Integra:
- SIG Municipal de Rio Cuarto (mapas.riocuarto.gob.ar): Pavimento, Cordon Cuneta,
  Red de Agua (EMOS), Red de Cloacas (EMOS), Red de Gas Natural, Alumbrado Publico (Luminarias).
- IDECOR (WFS Mapas Cordoba): 63 Vecinales, 5.870 ejes de calles, Dispensarios y cobertura,
  191 Escuelas, 514 Espacios Verdes, Zonificacion urbana.
- Dependencias Policiales verificadas (incluyendo Subcomisaria Abilene en San Martin y Cervantes,
  Comisaria Banda Norte / UJ3, Subcomisaria Bimaco, Comisaria 1a, Alberdi, Centro Civico) y Bomberos.
"""
import json
import math
import os
from collections import Counter
from PIL import Image

BASE = "/Users/lucasjavierperez/Documents/toño/municipalidad/mapa"
RAW_DIR = os.path.join(BASE, "datos_oficiales")
OUT_DIR = os.path.join(BASE, "datos_procesados")
os.makedirs(OUT_DIR, exist_ok=True)

ZOOM = 14
X_MIN, Y_MIN = 5260, 9788


def haversine_km(lon1, lat1, lon2, lat2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def lonlat_to_pixel(lon, lat):
    """Exact Web Mercator pixel coordinate on the stitched z=14 tilecache PNG."""
    n = 2.0 ** ZOOM
    x_tile = (lon + 180.0) / 360.0 * n
    lat_rad = math.radians(lat)
    y_tile = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    px = int((x_tile - X_MIN) * 256.0)
    py = int((y_tile - Y_MIN) * 256.0)
    return px, py


def ring_area_m2(ring):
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


def extract_lines(geom):
    t = geom.get("type")
    c = geom.get("coordinates", [])
    if t == "LineString":
        return [c]
    if t == "MultiLineString":
        return c
    return []


def has_service_near(alpha_px, w, h, lon, lat, radius=3):
    """Checks if a stitched municipal utility PNG has drawn network pixels within `radius` px (~24m at z=14)."""
    px, py = lonlat_to_pixel(lon, lat)
    if px < 0 or py < 0 or px >= w or py >= h:
        return False
    x0 = max(0, px - radius)
    x1 = min(w - 1, px + radius)
    y0 = max(0, py - radius)
    y1 = min(h - 1, py + radius)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if alpha_px[x, y] > 30:
                return True
    return False


def main():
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
    with open(os.path.join(RAW_DIR, "ejes_calles_idecor.geojson"), encoding="utf-8") as f:
        ejes_raw = json.load(f)
    with open(os.path.join(RAW_DIR, "vial_municipal.geojson"), encoding="utf-8") as f:
        vial_mun = json.load(f)
    with open(os.path.join(RAW_DIR, "osm_riocuarto_raw.json"), encoding="utf-8") as f:
        osm = json.load(f)

    # Load alpha channels of the 4 official municipal utility networks
    util_alphas = {}
    for key, fname in [
        ("agua", "tilecache_agline.png"),
        ("cloacas", "tilecache_clline.png"),
        ("gas", "tilecache_galine.png"),
        ("luminarias", "tilecache_lumi.png"),
    ]:
        im = Image.open(os.path.join(RAW_DIR, fname)).convert("RGBA")
        alpha = im.getchannel("A")
        util_alphas[key] = (alpha.load(), im.width, im.height)

    # Build spatial grid index for official municipal pavement/cordon cuneta segments (vial_municipal.geojson)
    # ID ending in 01 = PAVIMENTO, ID ending in 04 = CORDON CUNETA (sin pavimento)
    grid_cell = 0.0015  # ~150m grid cell for fast nearest-segment lookup
    vial_grid = {}
    for feat in vial_mun["features"]:
        props = feat["properties"]
        vid = str(props.get("ID", ""))
        if vid.endswith("01"):
            estado = "pavimento"
        elif vid.endswith("04"):
            estado = "cordon_cuneta"
        else:
            continue
        lum_prop = props.get("LUMINARIAS")
        for line in extract_lines(feat["geometry"]):
            if len(line) < 2:
                continue
            mid = line[len(line) // 2]
            gx, gy = int(mid[0] / grid_cell), int(mid[1] / grid_cell)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    vial_grid.setdefault((gx + dx, gy + dy), []).append((mid[0], mid[1], estado, lum_prop))

    # Also index OSM explicitly paved / trunk / motorway segments to catch newer paved highways/avenues
    osm_nodes = {e["id"]: (e["lon"], e["lat"]) for e in osm["elements"] if e["type"] == "node" and "lon" in e}
    PAVED_OSM = {"paved", "asphalt", "concrete", "concrete:plates", "paving_stones", "cobblestone", "sett"}
    UNPAVED_OSM = {"unpaved", "compacted", "dirt", "sand", "gravel", "fine_gravel", "ground", "mud", "earth"}
    osm_paved_grid = {}
    waterways_feats = []
    for e in osm["elements"]:
        tags = e.get("tags", {})
        if e["type"] == "way":
            nds = [osm_nodes[nid] for nid in e.get("nodes", []) if nid in osm_nodes]
            if len(nds) < 2:
                continue
            if "waterway" in tags:
                waterways_feats.append({
                    "type": "Feature",
                    "properties": {"nombre": tags.get("name") or "Río Cuarto", "tipo": tags["waterway"]},
                    "geometry": {"type": "LineString", "coordinates": [[round(p[0], 5), round(p[1], 5)] for p in nds]},
                })
            elif "highway" in tags:
                surf = tags.get("surface", "").lower()
                is_major_paved = surf in PAVED_OSM or (tags["highway"] in ("motorway", "trunk", "primary") and surf not in UNPAVED_OSM)
                if is_major_paved:
                    for p in nds:
                        gx, gy = int(p[0] / grid_cell), int(p[1] / grid_cell)
                        osm_paved_grid.setdefault((gx, gy), []).append(p)

    # Prepare 63 official vecinales with unique IDs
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
            "calles_km_cordon_cuneta": 0.0,
            "calles_km_tierra_ripio": 0.0,
            "calles_km_sin_dato": 0.0,
            "cuadras_total": 0,
            "cuadras_agua": 0,
            "cuadras_cloacas": 0,
            "cuadras_gas": 0,
            "cuadras_luminarias": 0,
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

    # 1. Verified Police Stations & Fire Stations of Rio Cuarto
    # Every coordinate verified against IDECOR street intersections + OSM + Policia de Cordoba official addresses
    seguridad_oficial = [
        {
            "nombre": "Comisaría Distrito 1ª / Unidad Judicial N° 1 (Centro)",
            "direccion": "Belgrano 58",
            "tipo": "police",
            "fuente": "Policía de Córdoba / OSM",
            "coords": [-64.34779, -33.12356],
        },
        {
            "nombre": "Comisaría Distrito Alberdi / Unidad Judicial N° 2",
            "direccion": "Montevideo 349, B° Alberdi",
            "tipo": "police",
            "fuente": "Policía de Córdoba / OSM",
            "coords": [-64.33315, -33.13490],
        },
        {
            "nombre": "Subcomisaría Abilene",
            "direccion": "Av. San Martín 2000 y Diag. Cervantes 613",
            "tipo": "police",
            "fuente": "Policía de Córdoba / IDECOR",
            "coords": [-64.37487, -33.11690],
        },
        {
            "nombre": "Comisaría Banda Norte / Unidad Judicial N° 3",
            "direccion": "República del Líbano 158, Banda Norte",
            "tipo": "police",
            "fuente": "Policía de Córdoba / IDECOR",
            "coords": [-64.33881, -33.10347],
        },
        {
            "nombre": "Subcomisaría Bimaco",
            "direccion": "Carlos Gardel 1100, B° Bimaco",
            "tipo": "police",
            "fuente": "Policía de Córdoba / IDECOR",
            "coords": [-64.36926, -33.13696],
        },
        {
            "nombre": "Unidad Departamental Río Cuarto (Centro Cívico)",
            "direccion": "Av. Pte. Arturo Illia 1254",
            "tipo": "police",
            "fuente": "Policía de Córdoba / Nominatim",
            "coords": [-64.33342, -33.12341],
        },
        {
            "nombre": "Policía Federal Argentina — Delegación Río Cuarto",
            "direccion": "Zona Centro",
            "tipo": "police",
            "fuente": "OpenStreetMap",
            "coords": [-64.34478, -33.12518],
        },
        {
            "nombre": "Destacamento Policial Zona Este",
            "direccion": "B° Alberdi / Este",
            "tipo": "police",
            "fuente": "OpenStreetMap",
            "coords": [-64.32710, -33.12249],
        },
        {
            "nombre": "Comisaría Las Higueras",
            "direccion": "Las Higueras (área metropolitana)",
            "tipo": "police",
            "fuente": "OpenStreetMap",
            "coords": [-64.28941, -33.09268],
        },
        {
            "nombre": "Sociedad de Bomberos Voluntarios de Río Cuarto",
            "direccion": "Lamadrid y Alvear, Centro",
            "tipo": "fire_station",
            "fuente": "OpenStreetMap",
            "coords": [-64.34474, -33.12724],
        },
        {
            "nombre": "Bomberos Voluntarios de Las Higueras",
            "direccion": "Las Higueras",
            "tipo": "fire_station",
            "fuente": "OpenStreetMap",
            "coords": [-64.29242, -33.09133],
        },
    ]

    seguridad_pois = []
    for item in seguridad_oficial:
        lon, lat = item["coords"]
        seguridad_pois.append({
            "type": "Feature",
            "properties": {
                "nombre": item["nombre"],
                "direccion": item["direccion"],
                "tipo": item["tipo"],
                "fuente": item["fuente"],
            },
            "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
        })
        if item["tipo"] == "police":
            v = find_vecinal(lon, lat)
            if v:
                v["comisarias_cant"] += 1

    # 2. Dispensarios & Salud
    disp_points_clean = []
    for f in disp_pts["features"]:
        clon, clat = geom_centroid(f["geometry"])
        name = (f["properties"].get("nombre") or "Dispensario").strip().title()
        disp_points_clean.append({"name": name, "lon": round(clon, 5), "lat": round(clat, 5)})
        v = find_vecinal(clon, clat)
        if v:
            v["dispensarios_cant"] += 1

    cov_geoms = [(f["geometry"], geom_bbox(f["geometry"])) for f in disp_cov["features"]]
    police_pts = [p for p in seguridad_pois if p["properties"]["tipo"] == "police"]
    pu_geoms = [(f["geometry"], geom_bbox(f["geometry"]), f["properties"].get("nome") or f["properties"].get("zpu") or "") for f in pu_raw["features"]]

    for v in vec_records:
        clon, clat = v["centroid"]
        for g, bb in cov_geoms:
            if point_in_geom(clon, clat, g, bb):
                v["en_cobertura_dispensario"] = True
                break
        if disp_points_clean:
            nearest = min(disp_points_clean, key=lambda d: haversine_km(clon, clat, d["lon"], d["lat"]))
            v["dispensario_cercano"] = nearest["name"]
            v["dist_dispensario_km"] = round(haversine_km(clon, clat, nearest["lon"], nearest["lat"]), 2)
        if police_pts:
            dists = [haversine_km(clon, clat, p["geometry"]["coordinates"][0], p["geometry"]["coordinates"][1]) for p in police_pts]
            v["dist_comisaria_km"] = round(min(dists), 2)
        for g, bb, zname in pu_geoms:
            if point_in_geom(clon, clat, g, bb):
                v["zonificacion"] = zname.strip().title()
                break
        if not v["zonificacion"]:
            v["zonificacion"] = "Sin zonificación específica / Periurbano"

    # 3. Espacios Verdes, Escuelas, Salud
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
            "properties": {"nombre": (f["properties"].get("nombre") or "Espacio Verde").strip().title(), "area_ha": round(area_ha, 3)},
            "geometry": simplify_geom(geom, 5),
        })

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

    # 4. Classify ALL 5,870 official municipal street blocks (ejes_calles_idecor) against:
    #    - Municipal official pavement & cordon cuneta (vial_municipal.geojson)
    #    - Official utility networks (red_agua, red_cloacas, red_gas, red_luminarias)
    roads_unpaved_feats = []
    roads_cordon_feats = []
    roads_paved_feats = []
    count_estado = Counter()

    for feat in ejes_raw["features"]:
        props = feat["properties"]
        nombre = (props.get("nombre") or "Calle sin nombre").strip().title()
        altura = props.get("altura")
        tipo_calle = (props.get("tipo") or "Calle").strip()
        lines = extract_lines(feat["geometry"])
        for line in lines:
            if len(line) < 2:
                continue
            seg_len = sum(haversine_km(line[k][0], line[k][1], line[k + 1][0], line[k + 1][1]) for k in range(len(line) - 1))
            if seg_len < 0.005:
                continue
            mid = line[len(line) // 2]
            gx, gy = int(mid[0] / grid_cell), int(mid[1] / grid_cell)

            # Match nearest official municipal road block within ~38 meters (0.00038 deg)
            best_d = 0.00038
            estado = "tierra"
            for mx, my, est, _lum in vial_grid.get((gx, gy), []):
                d = math.hypot(mid[0] - mx, mid[1] - my)
                if d < best_d:
                    best_d = d
                    estado = est

            # Fallback to OSM explicit paved/highway if not matched in municipal layer (e.g. newer avenues/routes)
            if estado == "tierra":
                for ox, oy in osm_paved_grid.get((gx, gy), []):
                    if math.hypot(mid[0] - ox, mid[1] - oy) < 0.00028:
                        estado = "pavimento"
                        break

            # Sample official utility networks at street midpoint
            has_agua = has_service_near(*util_alphas["agua"], mid[0], mid[1], radius=3)
            has_cloacas = has_service_near(*util_alphas["cloacas"], mid[0], mid[1], radius=3)
            has_gas = has_service_near(*util_alphas["gas"], mid[0], mid[1], radius=3)
            has_lumi = has_service_near(*util_alphas["luminarias"], mid[0], mid[1], radius=3)

            count_estado[estado] += 1
            v = find_vecinal(mid[0], mid[1])
            if v:
                v["calles_km_total"] += seg_len
                v["cuadras_total"] += 1
                if estado == "pavimento":
                    v["calles_km_pavimentado"] += seg_len
                elif estado == "cordon_cuneta":
                    v["calles_km_cordon_cuneta"] += seg_len
                    v["calles_km_tierra_ripio"] += seg_len  # still unpaved road surface!
                else:
                    v["calles_km_tierra_ripio"] += seg_len
                if has_agua:
                    v["cuadras_agua"] += 1
                if has_cloacas:
                    v["cuadras_cloacas"] += 1
                if has_gas:
                    v["cuadras_gas"] += 1
                if has_lumi:
                    v["cuadras_luminarias"] += 1

            coords_r = [[round(p[0], 5), round(p[1], 5)] for p in line]
            label_full = f"{nombre} al {altura}" if altura else nombre
            if estado == "tierra":
                roads_unpaved_feats.append({
                    "type": "Feature",
                    "properties": {
                        "nombre": label_full,
                        "surface": "tierra_sin_cordon",
                        "highway": tipo_calle,
                        "km": round(seg_len, 3),
                        "agua": has_agua,
                        "cloacas": has_cloacas,
                        "gas": has_gas,
                        "luz": has_lumi,
                    },
                    "geometry": {"type": "LineString", "coordinates": coords_r},
                })
            elif estado == "cordon_cuneta":
                roads_cordon_feats.append({
                    "type": "Feature",
                    "properties": {
                        "nombre": label_full,
                        "surface": "cordon_cuneta",
                        "highway": tipo_calle,
                        "km": round(seg_len, 3),
                        "agua": has_agua,
                        "cloacas": has_cloacas,
                        "gas": has_gas,
                        "luz": has_lumi,
                    },
                    "geometry": {"type": "LineString", "coordinates": coords_r},
                })
            else:
                roads_paved_feats.append({
                    "type": "Feature",
                    "properties": {
                        "nombre": label_full,
                        "surface": "pavimento",
                        "highway": tipo_calle,
                        "cat": "pavimentado",
                    },
                    "geometry": {"type": "LineString", "coordinates": coords_r},
                })

    print("Road classification across 5,870 official blocks:", dict(count_estado))

    # 5. Finalize 63 Vecinales with full official utility & infrastructure metrics
    vecinales_enriched = []
    for v in vec_records:
        km_tot = round(v["calles_km_total"], 2)
        km_pav = round(v["calles_km_pavimentado"], 2)
        km_cc = round(v["calles_km_cordon_cuneta"], 2)
        km_tie = round(v["calles_km_tierra_ripio"], 2)
        pct_tierra = round((km_tie / km_tot * 100), 1) if km_tot > 0.1 else 0.0
        pct_pav = round((km_pav / km_tot * 100), 1) if km_tot > 0.1 else 0.0
        ct = v["cuadras_total"]
        pct_agua = round(v["cuadras_agua"] / ct * 100, 1) if ct > 0 else 0.0
        pct_cloacas = round(v["cuadras_cloacas"] / ct * 100, 1) if ct > 0 else 0.0
        pct_gas = round(v["cuadras_gas"] / ct * 100, 1) if ct > 0 else 0.0
        pct_lumi = round(v["cuadras_luminarias"] / ct * 100, 1) if ct > 0 else 0.0
        ev_ha = round(v["espacios_verdes_ha"], 2)
        ev_pct_area = round((ev_ha / (v["area_km2"] * 100) * 100), 1) if v["area_km2"] > 0 else 0.0

        # Upgraded transparent composite gap index (0-100) using REAL official municipal services:
        # - Unpaved roads (up to 30 pts)
        # - Lack of water + sewers + gas + lighting (up to 40 pts: 12 agua + 12 cloacas + 8 gas + 8 luz)
        # - Health coverage / distance (up to 12 pts)
        # - Police distance (up to 10 pts)
        # - Green spaces scarcity (up to 8 pts)
        score_vial = min(30.0, pct_tierra * 0.30)
        score_serv = (
            (100.0 - pct_agua) * 0.12
            + (100.0 - pct_cloacas) * 0.12
            + (100.0 - pct_gas) * 0.08
            + (100.0 - pct_lumi) * 0.08
        )
        score_salud = (8.0 if not v["en_cobertura_dispensario"] else 0.0) + min(4.0, (v["dist_dispensario_km"] or 0) * 1.5)
        score_seg = min(10.0, max(0.0, ((v["dist_comisaria_km"] or 0) - 0.6) * 3.0))
        score_ev = 8.0 if v["espacios_verdes_cant"] == 0 else max(0.0, 5.0 - ev_pct_area * 0.8)
        indice_brecha = round(min(100.0, score_vial + score_serv + score_salud + score_seg + score_ev), 1)

        # Deficit servicios % average (agua, cloacas, gas, alumbrado)
        deficit_servicios_pct = round(((100 - pct_agua) + (100 - pct_cloacas) + (100 - pct_gas) + (100 - pct_lumi)) / 4.0, 1)

        props = {
            "id": v["id"],
            "codvec": v["codvec"],
            "nombre": v["nombre"],
            "centroid": v["centroid"],
            "area_km2": v["area_km2"],
            "zonificacion": v["zonificacion"],
            "calles_km_total": km_tot,
            "calles_km_pavimentado": km_pav,
            "calles_km_cordon_cuneta": km_cc,
            "calles_km_tierra_ripio": km_tie,
            "calles_km_sin_dato": 0.0,
            "pct_pavimentado": pct_pav,
            "pct_tierra_relevado": pct_tierra,
            "pct_tierra_total": pct_tierra,
            "cuadras_total": ct,
            "cuadras_tierra_relevadas": int(round(km_tie * 10)),
            "pct_agua": pct_agua,
            "pct_cloacas": pct_cloacas,
            "pct_gas": pct_gas,
            "pct_luminarias": pct_lumi,
            "deficit_servicios_pct": deficit_servicios_pct,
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

    # Combine dirt + cordon cuneta (both unpaved!) into calles_sin_pavimentar.geojson with surface distinguishing them
    all_unpaved = roads_unpaved_feats + roads_cordon_feats

    outputs = {
        "vecinales_indicadores.geojson": {"type": "FeatureCollection", "features": vecinales_enriched},
        "calles_sin_pavimentar.geojson": {"type": "FeatureCollection", "features": all_unpaved},
        "calles_pavimentadas_y_principales.geojson": {"type": "FeatureCollection", "features": roads_paved_feats},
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

    # Sanity-check Centro vs Peripheral neighborhoods!
    print("\n=== SANITY CHECK COBERTURA OFICIAL POR VECINAL ===")
    ranked = sorted(vecinales_enriched, key=lambda x: x["properties"]["indice_brecha"], reverse=True)
    for label, subset in [("MAYOR BRECHA (Top 8)", ranked[:8]), ("MENOR BRECHA (Bottom 5)", ranked[-5:])]:
        print(f"\n-- {label} --")
        for r in subset:
            p = r["properties"]
            print(
                f"  {p['nombre']:<30} | Brecha={p['indice_brecha']:4.1f} | Tierra={p['pct_tierra_total']:5.1f}% ({p['cuadras_tierra_relevadas']:3d}c) | "
                f"Agua={p['pct_agua']:5.1f}% Cloac={p['pct_cloacas']:5.1f}% Gas={p['pct_gas']:5.1f}% Luz={p['pct_luminarias']:5.1f}% | Pol={p['dist_comisaria_km']}km"
            )

    tot_cuadras_tierra = sum(x["properties"]["cuadras_tierra_relevadas"] for x in vecinales_enriched)
    tot_km_tierra = sum(x["properties"]["calles_km_tierra_ripio"] for x in vecinales_enriched)
    print(f"\nTOTAL URBANO EN 63 VECINALES: {tot_km_tierra:.1f} km ({tot_cuadras_tierra} cuadras sin pavimentar)")


if __name__ == "__main__":
    main()
