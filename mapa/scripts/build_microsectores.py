#!/usr/bin/env python3
"""
Genera Microsectores Urbanos homogeneos dentro de las 63 Vecinales de Rio Cuarto
utilizando las 3.492 manzanas oficiales de IDECOR (riocuarto_mz) como bloques atomicos
agrupados por contigüidad espacial + perfil real de infraestructura (pavimento, agua,
cloacas, gas y alumbrado publico del SIG Municipal).
"""
import json
import math
import os
from collections import Counter, defaultdict

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from sklearn.cluster import AgglomerativeClustering

BASE = "/Users/lucasjavierperez/Documents/toño/municipalidad/mapa"
RAW_DIR = os.path.join(BASE, "datos_oficiales")
OUT_DIR = os.path.join(BASE, "datos_procesados")

ZOOM = 14
X_MIN, Y_MIN = 5260, 9788


def lonlat_to_pixel(lon, lat):
    n = 2.0 ** ZOOM
    x_tile = (lon + 180.0) / 360.0 * n
    lat_rad = math.radians(lat)
    y_tile = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return int((x_tile - X_MIN) * 256.0), int((y_tile - Y_MIN) * 256.0)


def has_service_near(alpha_px, w, h, lon, lat, radius=3):
    px, py = lonlat_to_pixel(lon, lat)
    if px < 0 or py < 0 or px >= w or py >= h:
        return False
    x0, x1 = max(0, px - radius), min(w - 1, px + radius)
    y0, y1 = max(0, py - radius), min(h - 1, py + radius)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if alpha_px[x, y] > 30:
                return True
    return False


def ring_area_m2(ring):
    if len(ring) < 3:
        return 0.0
    lat0 = math.radians(-33.13)
    m_lat = 111132.0
    m_lon = 111320.0 * math.cos(lat0)
    a = 0.0
    for i in range(len(ring) - 1):
        a += (ring[i][0] * m_lon) * (ring[i + 1][1] * m_lat) - (ring[i + 1][0] * m_lon) * (ring[i][1] * m_lat)
    return abs(a) / 2.0


def geom_bbox(geom):
    xs, ys = [], []
    def walk(c):
        if isinstance(c, (list, tuple)) and len(c) >= 2 and isinstance(c[0], (int, float)):
            xs.append(c[0]); ys.append(c[1])
        elif isinstance(c, (list, tuple)):
            for i in c: walk(i)
    walk(geom.get("coordinates", []))
    return (min(xs), min(ys), max(xs), max(ys)) if xs else (0, 0, 0, 0)


def outer_rings(geom):
    t = geom.get("type")
    c = geom.get("coordinates", [])
    if t == "Polygon" and c:
        return [c[0]]
    if t == "MultiPolygon":
        return [p[0] for p in c if p]
    return []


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
    t = geom.get("type")
    c = geom.get("coordinates", [])
    if t == "Polygon":
        if not c or not point_in_ring(x, y, c[0]): return False
        return not any(point_in_ring(x, y, h) for h in c[1:])
    if t == "MultiPolygon":
        for p in c:
            if p and point_in_ring(x, y, p[0]) and not any(point_in_ring(x, y, h) for h in p[1:]):
                return True
    return False


def haversine_km(lon1, lat1, lon2, lat2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def cardinal_label(dx_m, dy_m):
    dist = math.hypot(dx_m, dy_m)
    if dist < 120:
        return "Centro"
    ang = math.degrees(math.atan2(dy_m, dx_m))  # 0=E, 90=N, -90=S, +-180=O
    dirs = [
        (-22.5, 22.5, "Este"),
        (22.5, 67.5, "Noreste"),
        (67.5, 112.5, "Norte"),
        (112.5, 157.5, "Noroeste"),
        (-67.5, -22.5, "Sureste"),
        (-112.5, -67.5, "Sur"),
        (-157.5, -112.5, "Suroeste"),
    ]
    for lo, hi, lbl in dirs:
        if lo <= ang < hi:
            return lbl
    return "Oeste"


def classify_profile(pct_pav, pct_agua, pct_cloacas, pct_gas, pct_luz):
    serv_avg = (pct_agua + pct_cloacas + pct_gas + pct_luz) / 4.0
    if pct_pav >= 75 and serv_avg >= 85:
        return "Consolidado"
    if pct_cloacas < 45 or pct_agua < 75:
        return "Déficit Sanitario" if pct_pav >= 45 else "Déficit Integral"
    if pct_pav < 40 and serv_avg >= 72:
        return "Déficit Vial"
    if pct_pav < 40 and serv_avg < 72:
        return "Déficit Integral"
    if pct_gas < 45 or pct_luz < 65:
        return "Déficit Gas / Luz"
    return "En Consolidación"


def simplify_ring(ring, decimals=5):
    # Keep concise rounded coordinates; manzanas are mostly 4-8 vertex blocks
    out = [[round(p[0], decimals), round(p[1], decimals)] for p in ring]
    # Deduplicate consecutive identical points
    cleaned = [out[0]]
    for pt in out[1:]:
        if pt != cleaned[-1]:
            cleaned.append(pt)
    if cleaned[0] != cleaned[-1]:
        cleaned.append(cleaned[0])
    return cleaned if len(cleaned) >= 4 else out


def main():
    with open(os.path.join(RAW_DIR, "manzanas_idecor.geojson"), encoding="utf-8") as f:
        mz_raw = json.load(f)["features"]
    with open(os.path.join(OUT_DIR, "vecinales_indicadores.geojson"), encoding="utf-8") as f:
        vec_fc = json.load(f)["features"]
    with open(os.path.join(OUT_DIR, "calles_sin_pavimentar.geojson"), encoding="utf-8") as f:
        unp_fc = json.load(f)["features"]
    with open(os.path.join(OUT_DIR, "calles_pavimentadas_y_principales.geojson"), encoding="utf-8") as f:
        pav_fc = json.load(f)["features"]
    with open(os.path.join(OUT_DIR, "salud_y_dispensarios.geojson"), encoding="utf-8") as f:
        salud_fc = json.load(f)["features"]
    with open(os.path.join(OUT_DIR, "seguridad_comisarias_bomberos.geojson"), encoding="utf-8") as f:
        seg_fc = json.load(f)["features"]
    with open(os.path.join(RAW_DIR, "planeamiento_urbano.geojson"), encoding="utf-8") as f:
        pu_fc = json.load(f)["features"]

    # Load 4 official municipal utility raster alphas
    util_alphas = {}
    for key, fname in [
        ("agua", "tilecache_agline.png"),
        ("cloacas", "tilecache_clline.png"),
        ("gas", "tilecache_galine.png"),
        ("luz", "tilecache_lumi.png"),
    ]:
        im = Image.open(os.path.join(RAW_DIR, fname)).convert("RGBA")
        util_alphas[key] = (im.getchannel("A").load(), im.width, im.height)

    # Spatial index for all 5,870 classified street segments (midpoints -> pav/cordon/tierra + km)
    street_pts = []
    street_meta = []  # (estado_int: 2=pav, 1=cordon, 0=tierra, km)
    for feat in pav_fc:
        coords = feat["geometry"]["coordinates"]
        mid = coords[len(coords) // 2]
        street_pts.append(mid)
        street_meta.append((2, 0.1))
    for feat in unp_fc:
        coords = feat["geometry"]["coordinates"]
        mid = coords[len(coords) // 2]
        surf = feat["properties"].get("surface", "")
        st = 1 if surf == "cordon_cuneta" else 0
        street_pts.append(mid)
        street_meta.append((st, feat["properties"].get("km", 0.1)))

    # Convert street midpoints to meters for KDTree
    lat0 = math.radians(-33.13)
    m_lat = 111132.0
    m_lon = 111320.0 * math.cos(lat0)
    street_xy = np.array([[p[0] * m_lon, p[1] * m_lat] for p in street_pts])
    street_tree = cKDTree(street_xy)

    disp_pts = [f["geometry"]["coordinates"] for f in salud_fc if f["properties"].get("tipo") == "dispensario"]
    pol_pts = [f["geometry"]["coordinates"] for f in seg_fc if f["properties"].get("tipo") == "police"]

    vec_index = []
    for vf in vec_fc:
        vec_index.append((vf["properties"], vf["geometry"], geom_bbox(vf["geometry"])))
    pu_index = [(f["properties"].get("nome") or f["properties"].get("zpu") or "", f["geometry"], geom_bbox(f["geometry"])) for f in pu_fc]

    # Score every official manzana
    by_vecinal = defaultdict(list)
    unassigned = 0

    for feat in mz_raw:
        rings = outer_rings(feat["geometry"])
        if not rings:
            continue
        ring = max(rings, key=ring_area_m2)
        area_ha = ring_area_m2(ring) / 10000.0
        if area_ha < 0.05 or area_ha > 80.0:
            # Skip slivers or giant rural polygons outside urban fabric
            continue
        pts = ring[:-1] if len(ring) > 3 and ring[0] == ring[-1] else ring
        clon = sum(p[0] for p in pts) / len(pts)
        clat = sum(p[1] for p in pts) / len(pts)

        # Match vecinal
        v_match = None
        for vp, vg, vbb in vec_index:
            if point_in_geom(clon, clat, vg, vbb):
                v_match = vp
                break
        if v_match is None:
            unassigned += 1
            continue

        # Sample perimeter midpoints (streets bordering this manzana!) for the 4 official utilities + road surface
        edge_samples = []
        for i in range(len(pts)):
            p1, p2 = pts[i], pts[(i + 1) % len(pts)]
            mx, my = (p1[0] + p2[0]) / 2.0, (p1[1] + p2[1]) / 2.0
            # Push sample slightly outward (~10m) into the adjacent street centerline
            vx, vy = mx - clon, my - clat
            norm = math.hypot(vx * m_lon, vy * m_lat) + 1e-9
            sx = mx + (vx / norm) * 12.0
            sy = my + (vy / norm) * 12.0
            edge_samples.append((sx, sy))
        if len(edge_samples) > 12:
            step = max(1, len(edge_samples) // 10)
            edge_samples = edge_samples[::step]

        # Utility scores (fraction of manzana fronts with service, 0..1)
        u_scores = {}
        for ukey in ("agua", "cloacas", "gas", "luz"):
            hits = sum(1 for sx, sy in edge_samples if has_service_near(*util_alphas[ukey], sx, sy, radius=3))
            u_scores[ukey] = hits / len(edge_samples)

        # Road surface around manzana (nearest street segments within 75m of perimeter edges)
        pav_hits = cc_hits = tie_hits = 0
        for sx, sy in edge_samples:
            d, idx = street_tree.query([sx * m_lon, sy * m_lat], distance_upper_bound=75.0)
            if math.isfinite(d) and idx < len(street_meta):
                st = street_meta[idx][0]
                if st == 2: pav_hits += 1
                elif st == 1: cc_hits += 1
                else: tie_hits += 1
        tot_s = pav_hits + cc_hits + tie_hits
        pav_f = (pav_hits / tot_s) if tot_s else 0.0
        cc_f = (cc_hits / tot_s) if tot_s else 0.0
        tie_f = ((cc_hits + tie_hits) / tot_s) if tot_s else 1.0

        # Predominant zoning
        z_name = v_match["zonificacion"]
        for zn, zg, zbb in pu_index:
            if point_in_geom(clon, clat, zg, zbb):
                z_name = zn.strip().title()
                break

        by_vecinal[v_match["id"]].append({
            "mz_id": feat["properties"].get("id"),
            "secc": feat["properties"].get("s"),
            "vec": v_match,
            "ring": simplify_ring(ring, 5),
            "area_ha": area_ha,
            "clon": clon,
            "clat": clat,
            "x_m": clon * m_lon,
            "y_m": clat * m_lat,
            "agua": u_scores["agua"],
            "cloacas": u_scores["cloacas"],
            "gas": u_scores["gas"],
            "luz": u_scores["luz"],
            "pav": pav_f,
            "cc": cc_f,
            "tierra": tie_f,
            "zona": z_name,
        })

    print(f"Manzanas assigned to vecinales: {sum(len(v) for v in by_vecinal.values())}, outside vecinales: {unassigned}")

    # Cluster manzanas inside each Vecinal into spatially-contiguous homogeneous Microsectores!
    microsectores_feats = []

    for vf in vec_fc:
        vp = vf["properties"]
        vid = vp["id"]
        mzs = by_vecinal.get(vid, [])
        n = len(mzs)
        if n == 0:
            continue

        # Target ~15-24 manzanas per microsector (small barrios stay 1-2, big barrios split into 3-8)
        if n <= 11:
            k = 1
        elif n <= 28:
            k = 2
        else:
            k = max(2, min(8, round(n / 18)))

        if k == 1:
            labels = np.zeros(n, dtype=int)
        else:
            coords_m = np.array([[m["x_m"], m["y_m"]] for m in mzs])
            # Build symmetric k-NN spatial connectivity graph (ensures contiguous clusters)
            k_nn = min(6, n - 1)
            tree = cKDTree(coords_m)
            _, nbrs = tree.query(coords_m, k=k_nn + 1)
            conn = np.zeros((n, n), dtype=float)
            for i in range(n):
                for j in nbrs[i, 1:]:
                    conn[i, j] = 1.0
                    conn[j, i] = 1.0

            # Feature vector: normalized spatial coords (keeps compact shapes) + real infrastructure profile (drives homogeneous grouping!)
            xy_std = coords_m - coords_m.mean(axis=0)
            scale_xy = max(150.0, float(np.std(xy_std)))
            X = np.array([
                [
                    (m["x_m"] - coords_m[:, 0].mean()) / scale_xy * 1.15,
                    (m["y_m"] - coords_m[:, 1].mean()) / scale_xy * 1.15,
                    m["pav"] * 1.6,
                    m["cloacas"] * 1.4,
                    m["gas"] * 1.2,
                    m["agua"] * 1.2,
                    m["luz"] * 1.0,
                ]
                for m in mzs
            ])
            model = AgglomerativeClustering(n_clusters=k, connectivity=conn, linkage="ward")
            labels = model.fit_predict(X)

            # Merge any tiny micro-cluster (< 4 manzanas) into its spatially nearest cluster
            cnts = Counter(labels)
            for cid, csz in list(cnts.items()):
                if csz < 4 and len(set(labels)) > 1:
                    idxs = np.where(labels == cid)[0]
                    c_mean = coords_m[idxs].mean(axis=0)
                    other_cids = [o for o in set(labels) if o != cid]
                    nearest_c = min(other_cids, key=lambda o: np.linalg.norm(coords_m[labels == o].mean(axis=0) - c_mean))
                    labels[idxs] = nearest_c

        # Re-index cluster labels 0..m-1 and name them cleanly by cardinal position inside the Vecinal
        v_cx, v_cy = vp["centroid"][0] * m_lon, vp["centroid"][1] * m_lat
        groups = defaultdict(list)
        for m, lb in zip(mzs, labels):
            groups[int(lb)].append(m)

        card_counts = Counter()
        ordered_groups = sorted(groups.values(), key=lambda g: (sum(m["y_m"] for m in g) / len(g), sum(m["x_m"] for m in g) / len(g)), reverse=True)

        for s_idx, grp in enumerate(ordered_groups, 1):
            m_cnt = len(grp)
            clon = sum(m["clon"] for m in grp) / m_cnt
            clat = sum(m["clat"] for m in grp) / m_cnt
            area_ha = round(sum(m["area_ha"] for m in grp), 2)

            pct_agua = round(sum(m["agua"] for m in grp) / m_cnt * 100, 1)
            pct_cloacas = round(sum(m["cloacas"] for m in grp) / m_cnt * 100, 1)
            pct_gas = round(sum(m["gas"] for m in grp) / m_cnt * 100, 1)
            pct_luz = round(sum(m["luz"] for m in grp) / m_cnt * 100, 1)
            pct_pav = round(sum(m["pav"] for m in grp) / m_cnt * 100, 1)
            pct_cc = round(sum(m["cc"] for m in grp) / m_cnt * 100, 1)
            pct_tierra = round(100.0 - pct_pav, 1)
            deficit_serv = round(((100 - pct_agua) + (100 - pct_cloacas) + (100 - pct_gas) + (100 - pct_luz)) / 4.0, 1)

            dist_disp = round(min(haversine_km(clon, clat, p[0], p[1]) for p in disp_pts), 2)
            dist_pol = round(min(haversine_km(clon, clat, p[0], p[1]) for p in pol_pts), 2)

            # Same transparent v2 gap formula (30 vial + 40 servicios + 12 salud + 10 seguridad + 8 verde heredado del barrio)
            score_vial = min(30.0, pct_tierra * 0.30)
            score_serv = (100 - pct_agua) * 0.12 + (100 - pct_cloacas) * 0.12 + (100 - pct_gas) * 0.08 + (100 - pct_luz) * 0.08
            score_salud = (8.0 if not vp["en_cobertura_dispensario"] else 0.0) + min(4.0, dist_disp * 1.5)
            score_seg = min(10.0, max(0.0, (dist_pol - 0.6) * 3.0))
            score_ev = 8.0 if vp["espacios_verdes_cant"] == 0 else max(0.0, 5.0 - vp["espacios_verdes_pct"] * 0.8)
            indice_brecha = round(min(100.0, score_vial + score_serv + score_salud + score_seg + score_ev), 1)

            # Estimate cuadras inside microsector (~2.1 street front blocks per manzana in an urban grid)
            cuadras_est = max(2, int(round(m_cnt * 2.0)))
            cuadras_sin_pav = int(round(cuadras_est * pct_tierra / 100.0))
            cuadras_sin_cloacas = int(round(cuadras_est * (100.0 - pct_cloacas) / 100.0))
            cuadras_sin_agua = int(round(cuadras_est * (100.0 - pct_agua) / 100.0))
            cuadras_sin_luz = int(round(cuadras_est * (100.0 - pct_luz) / 100.0))

            perfil = classify_profile(pct_pav, pct_agua, pct_cloacas, pct_gas, pct_luz)
            zona_dom = Counter(m["zona"] for m in grp).most_common(1)[0][0]

            if len(ordered_groups) == 1:
                sector_lbl = "Sector Único"
            else:
                card = cardinal_label(clon * m_lon - v_cx, clat * m_lat - v_cy)
                card_counts[card] += 1
                sector_lbl = f"Sector {card}" if card_counts[card] == 1 else f"Sector {card} {card_counts[card]}"

            micro_id = f"ms-{vid}-{s_idx}"
            microsectores_feats.append({
                "type": "Feature",
                "properties": {
                    "id": micro_id,
                    "vecinal_id": vid,
                    "vecinal_nombre": vp["nombre"],
                    "sector_label": sector_lbl,
                    "nombre": f"{vp['nombre']} · {sector_lbl}",
                    "perfil": perfil,
                    "zonificacion": zona_dom,
                    "centroid": [round(clon, 5), round(clat, 5)],
                    "manzanas_cant": m_cnt,
                    "area_ha": area_ha,
                    "cuadras_est": cuadras_est,
                    "cuadras_sin_pav": cuadras_sin_pav,
                    "cuadras_sin_cloacas": cuadras_sin_cloacas,
                    "cuadras_sin_agua": cuadras_sin_agua,
                    "cuadras_sin_luz": cuadras_sin_luz,
                    "pct_pavimentado": pct_pav,
                    "pct_cordon_cuneta": pct_cc,
                    "pct_tierra_total": pct_tierra,
                    "pct_agua": pct_agua,
                    "pct_cloacas": pct_cloacas,
                    "pct_gas": pct_gas,
                    "pct_luminarias": pct_luz,
                    "deficit_servicios_pct": deficit_serv,
                    "dist_dispensario_km": dist_disp,
                    "dist_comisaria_km": dist_pol,
                    "indice_brecha": indice_brecha,
                },
                "geometry": {
                    "type": "MultiPolygon",
                    "coordinates": [[m["ring"]] for m in grp],
                },
            })

    out_path = os.path.join(OUT_DIR, "microsectores.geojson")
    fc = {"type": "FeatureCollection", "features": microsectores_feats}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(fc, f, ensure_ascii=False)

    print(f"\nWrote {out_path}: {len(microsectores_feats)} microsectores ({os.path.getsize(out_path):,} bytes)")
    perfiles = Counter(f["properties"]["perfil"] for f in microsectores_feats)
    print("Perfiles urbanos:", dict(perfiles))

    # Show real intra-barrio differentiation examples!
    for bname in ["Barrio Casanovas", "La Agustina", "Valacco", "Barrio Jardin", "Sin denominación oficial (sector 8)"]:
        subs = [f["properties"] for f in microsectores_feats if f["properties"]["vecinal_nombre"] == bname]
        print(f"\n=== DESGLOSE INTERNO: {bname} ({len(subs)} microsectores) ===")
        for s in sorted(subs, key=lambda x: x["indice_brecha"], reverse=True):
            print(
                f"  {s['sector_label']:<18} | {s['manzanas_cant']:2d} mz | {s['perfil']:<18} | Brecha={s['indice_brecha']:4.1f} | "
                f"Pav={s['pct_pavimentado']:5.1f}% Agua={s['pct_agua']:5.1f}% Cloac={s['pct_cloacas']:5.1f}% Gas={s['pct_gas']:5.1f}% Luz={s['pct_luminarias']:5.1f}%"
            )


if __name__ == "__main__":
    main()
