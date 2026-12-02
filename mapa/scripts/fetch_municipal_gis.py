#!/usr/bin/env python3
"""
Descarga las capas oficiales del SIG Municipal de Rio Cuarto (mapas.riocuarto.gob.ar)
y de IDECOR (ejes de calles completos), y ensambla las redes oficiales de Agua (EMOS),
Cloacas (EMOS), Gas Natural y Alumbrado Publico (Luminarias) en PNGs georreferenciados
listos para MapLibre GL JS (sin dependencias CORS).
"""
import concurrent.futures
import io
import json
import math
import os
import ssl
import urllib.parse
import urllib.request
from PIL import Image

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

BASE = "/Users/lucasjavierperez/Documents/toño/municipalidad/mapa"
RAW_DIR = os.path.join(BASE, "datos_oficiales")
OUT_DIR = os.path.join(BASE, "datos_procesados")
os.makedirs(RAW_DIR, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)

# Exact z=14 tile grid covering all 63 vecinales + periurban Rio Cuarto
ZOOM = 14
X_MIN, X_MAX = 5260, 5265  # 6 tiles wide
Y_MIN, Y_MAX = 9788, 9794  # 7 tiles tall


def num2deg(xtile, ytile, zoom):
    n = 2.0 ** zoom
    lon_deg = xtile / n * 360.0 - 180.0
    lat_rad = math.atan(math.sinh(math.pi * (1 - 2 * ytile / n)))
    lat_deg = math.degrees(lat_rad)
    return lon_deg, lat_deg


def fetch_bytes(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
        return r.read()


def download_argenmap_json(fname, out_name):
    url = f"https://mapas.riocuarto.gob.ar/argenmap/data/{fname}"
    txt = fetch_bytes(url, timeout=30).decode("utf-8", errors="ignore")
    js_body = txt[txt.index("{"):].rstrip().rstrip(";")
    data = json.loads(js_body)
    dest = os.path.join(RAW_DIR, out_name)
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    print(f"OK {out_name}: {len(data.get('features', []))} features")
    return data


def download_idecor_ejes():
    params = urllib.parse.urlencode({
        "service": "WFS",
        "version": "2.0.0",
        "request": "GetFeature",
        "typeNames": "idecor:riocuarto_ejes_ca",
        "srsName": "EPSG:4326",
        "outputFormat": "application/json",
    })
    url = "https://idecor-ws.mapascordoba.gob.ar/geoserver/idecor/wfs?" + params
    raw = fetch_bytes(url, timeout=60)
    data = json.loads(raw.decode("utf-8"))
    dest = os.path.join(RAW_DIR, "ejes_calles_idecor.geojson")
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    print(f"OK ejes_calles_idecor.geojson: {len(data.get('features', []))} features ({len(raw):,} bytes)")
    return data


def stitch_tilecache(tc_name, out_png, rgb_tint=None):
    w = (X_MAX - X_MIN + 1) * 256
    h = (Y_MAX - Y_MIN + 1) * 256
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))

    coords = [(x, y) for x in range(X_MIN, X_MAX + 1) for y in range(Y_MIN, Y_MAX + 1)]

    def get_one(xy):
        x, y = xy
        u = f"https://mapas.riocuarto.gob.ar/maparioiv/tilecache/argenmap/{tc_name}/{ZOOM}/{x}/{y}.png"
        try:
            b = fetch_bytes(u, timeout=20)
            im = Image.open(io.BytesIO(b)).convert("RGBA")
            return x, y, im
        except Exception:
            return x, y, None

    ok_count = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for x, y, im in ex.map(get_one, coords):
            if im is not None:
                canvas.paste(im, ((x - X_MIN) * 256, (y - Y_MIN) * 256))
                ok_count += 1

    # Save raw stitched copy in datos_oficiales (for accurate coverage sampling)
    raw_png = os.path.join(RAW_DIR, f"tilecache_{tc_name}.png")
    canvas.save(raw_png, optimize=True)

    # Optionally recolor non-transparent pixels cleanly for high-contrast cartography
    if rgb_tint is not None:
        r_t, g_t, b_t = rgb_tint
        alpha = canvas.getchannel("A")
        # Boost faint antialiasing alpha slightly so thin lines stay crisp on dark & satellite basemaps
        alpha_boosted = alpha.point(lambda a: 0 if a < 20 else min(255, int(a * 1.35)))
        tinted = Image.new("RGBA", (w, h), (r_t, g_t, b_t, 0))
        tinted.putalpha(alpha_boosted)
        out_path = os.path.join(OUT_DIR, out_png)
        tinted.save(out_path, optimize=True)
    else:
        out_path = os.path.join(OUT_DIR, out_png)
        canvas.save(out_path, optimize=True)

    sz = os.path.getsize(out_path)
    print(f"OK {out_png}: {ok_count}/{len(coords)} tiles -> {w}x{h} ({sz:,} bytes)")


def main():
    download_argenmap_json("vialgline.js", "vial_municipal.geojson")
    download_argenmap_json("resigpoly.js", "residuos_municipal.geojson")
    download_idecor_ejes()

    # Exact geographic corners of the stitched tile grid (Web Mercator slippy tile bounds)
    west, north = num2deg(X_MIN, Y_MIN, ZOOM)
    east, south = num2deg(X_MAX + 1, Y_MAX + 1, ZOOM)
    bounds_meta = {
        "zoom": ZOOM,
        "width": (X_MAX - X_MIN + 1) * 256,
        "height": (Y_MAX - Y_MIN + 1) * 256,
        "west": round(west, 6),
        "east": round(east, 6),
        "north": round(north, 6),
        "south": round(south, 6),
        # MapLibre image source coordinates order: top-left, top-right, bottom-right, bottom-left
        "coordinates": [
            [round(west, 6), round(north, 6)],
            [round(east, 6), round(north, 6)],
            [round(east, 6), round(south, 6)],
            [round(west, 6), round(south, 6)],
        ],
    }
    with open(os.path.join(OUT_DIR, "redes_bounds.json"), "w", encoding="utf-8") as f:
        json.dump(bounds_meta, f, indent=2)
    print("Bounds:", bounds_meta["coordinates"])

    # Stitch all 4 official municipal utility networks with crisp semantic colors
    stitch_tilecache("agline", "red_agua.png", rgb_tint=(6, 182, 212))       # Cyan — Red de Agua (EMOS)
    stitch_tilecache("clline", "red_cloacas.png", rgb_tint=(192, 132, 252))  # Violet — Red de Cloacas (EMOS)
    stitch_tilecache("galine", "red_gas.png", rgb_tint=(250, 204, 21))       # Yellow — Red de Gas Natural
    stitch_tilecache("lumi", "red_luminarias.png", rgb_tint=(251, 146, 60))  # Warm Orange/Gold — Alumbrado Público


if __name__ == "__main__":
    main()
