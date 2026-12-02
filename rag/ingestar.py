#!/usr/bin/env python3
"""
Pipeline de ingesta para la Base RAG Hibrida de Planificacion de Rio Cuarto.
Genera `rag/conocimiento.db` (SQLite + FTS5 BM25) y `rag/tfidf_index.npz` (similitud coseno TF-IDF)
con soporte opcional para embeddings locales via Ollama (`--ollama-embed nomic-embed-text`).

Fuentes indexadas automaticamente:
1. Todas las notas Markdown del Vault de Obsidian (`conocimiento/**/*.md`).
2. Todos los documentos PDF oficiales con texto nativo (`presupuesto/texto_extraido/*.txt`) por pagina.
3. Datos estructurados de Presupuesto 2026 (22 areas + programas + recursos) y 185 Microsectores.
4. Cualquier PDF/TXT/MD adicional que el equipo agregue en `rag/documentos_extra/`.
"""
import argparse
import json
import os
import pickle
import re
import sqlite3
import subprocess
import urllib.request
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

ROOT = Path("/Users/lucasjavierperez/Documents/toño/municipalidad")
RAG_DIR = ROOT / "rag"
EXTRA_DIR = RAG_DIR / "documentos_extra"
DB_PATH = RAG_DIR / "conocimiento.db"
TFIDF_PATH = RAG_DIR / "tfidf_index.pkl"
OLLAMA_VEC_PATH = RAG_DIR / "ollama_embeddings.npy"


def clean_ws(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def chunk_text(text: str, max_chars: int = 1200, overlap: int = 180):
    text = text.strip()
    if not text:
        return []
    if len(text) <= max_chars:
        return [text]
    chunks = []
    start = 0
    n = len(text)
    while start < n:
        end = min(n, start + max_chars)
        if end < n:
            cut = text.rfind("\n", start + int(max_chars * 0.6), end)
            if cut == -1:
                cut = text.rfind(". ", start + int(max_chars * 0.6), end)
            if cut != -1:
                end = cut + 1
        part = text[start:end].strip()
        if part:
            chunks.append(part)
        if end >= n:
            break
        start = max(end - overlap, start + 1)
    return chunks


def collect_vault_chunks():
    vault = ROOT / "conocimiento"
    out = []
    for p in sorted(vault.rglob("*.md")):
        if ".obsidian" in p.parts or "scripts" in p.parts:
            continue
        raw = p.read_text(encoding="utf-8", errors="ignore")
        rel = str(p.relative_to(vault))
        folder = p.relative_to(vault).parts[0] if len(p.relative_to(vault).parts) > 1 else "inicio"
        tipo_map = {
            "01_Fuentes": "fuente",
            "02_Presupuesto": "presupuesto",
            "03_Territorio": "territorio",
            "04_Plan_de_Gobierno": "plan",
            "05_Perfiles_y_Hallazgos": "hallazgo",
        }
        tipo = tipo_map.get(folder, "indice")
        body = raw.split("---", 2)[2].strip() if raw.startswith("---") and raw.count("---") >= 2 else raw
        for idx, ch in enumerate(chunk_text(body, 1400, 150), 1):
            out.append({
                "doc_id": f"vault:{rel}",
                "titulo": p.stem,
                "tipo": tipo,
                "fuente": f"conocimiento/{rel}",
                "ubicacion": f"sección {idx}",
                "contenido": ch,
            })
    return out


def collect_pdf_text_chunks():
    txt_dir = ROOT / "presupuesto" / "texto_extraido"
    docs = [
        ("nota_elevacion_2026.txt", "Nota de Elevación Presupuesto 2026", "fuente"),
        ("ejecucion_2026_3t_analitico.txt", "Informe Analítico Ejecución 3T 2026", "fuente"),
        ("deuda_publica_2026_3t.txt", "Indicadores Deuda Pública 3T 2026", "fuente"),
        ("calificacion_riesgo_abr_2026.txt", "Informe Calificación FIX SCR Abril 2026", "fuente"),
        ("recaudacion_2026_oct.txt", "Informe de Recaudación Octubre 2026", "fuente"),
    ]
    out = []
    for fname, titulo, tipo in docs:
        p = txt_dir / fname
        if not p.exists():
            continue
        raw = p.read_text(encoding="utf-8", errors="ignore")
        pages = raw.split("\x0c")
        for pno, page_txt in enumerate(pages, 1):
            cleaned = clean_ws(page_txt)
            if len(cleaned) < 80:
                continue
            for c_idx, ch in enumerate(chunk_text(cleaned, 1300, 180), 1):
                out.append({
                    "doc_id": f"pdf:{fname}:p{pno}",
                    "titulo": titulo,
                    "tipo": tipo,
                    "fuente": f"presupuesto/fuentes_oficiales/{fname.replace('.txt', '.pdf')}",
                    "ubicacion": f"pág. {pno}" + (f" (parte {c_idx})" if c_idx > 1 else ""),
                    "contenido": ch,
                })
    return out


def collect_structured_chunks():
    out = []
    # Budget programs
    pres_p = ROOT / "presupuesto" / "datos_procesados" / "presupuesto_web.json"
    if pres_p.exists():
        pres = json.loads(pres_p.read_text(encoding="utf-8"))
        for a in pres["areas"]:
            for sa in a["subareas"]:
                for pr in sa["programas"]:
                    if pr["modificado"] <= 0 and pr["ejecutado"] <= 0:
                        continue
                    top_p = "; ".join(f"{x['name']} (${x['ejecutado']/1e6:,.1f}M)" for x in pr["top_partidas"][:5])
                    txt = (
                        f"Programa {pr['code']} {pr['name']} (Área {a['code']} {a['name']} / {sa['name']}). "
                        f"Original: ${pr['original']/1e6:,.1f}M, Vigente 2026: ${pr['modificado']/1e6:,.1f}M, "
                        f"Ejecutado 3T 2026: ${pr['ejecutado']/1e6:,.1f}M. "
                        f"Principales partidas ejecutadas: {top_p or 'sin detalle'}."
                    )
                    out.append({
                        "doc_id": f"prog:{pr['code']}",
                        "titulo": f"Programa {pr['code']} · {pr['name'].title()}",
                        "tipo": "presupuesto",
                        "fuente": "presupuesto/datos_procesados/presupuesto_web.json",
                        "ubicacion": f"Área {a['code']}",
                        "contenido": txt,
                    })

    # 185 Microsectores
    ms_p = ROOT / "mapa" / "datos_procesados" / "microsectores.geojson"
    if ms_p.exists():
        ms = json.loads(ms_p.read_text(encoding="utf-8"))["features"]
        for f in ms:
            p = f["properties"]
            txt = (
                f"Microsector {p['nombre']} (Barrio {p['vecinal_nombre']}). Perfil urbano: {p['perfil']}. "
                f"Zonificación: {p['zonificacion']}. Manzanas: {p['manzanas_cant']} ({p['area_ha']} ha). "
                f"Índice de brecha: {p['indice_brecha']}/100. Cobertura SIG Municipal: "
                f"Pavimento {p['pct_pavimentado']}%, Cordón cuneta {p['pct_cordon_cuneta']}%, Sin pavimentar {p['pct_tierra_total']}% (~{p['cuadras_sin_pav']} cuadras), "
                f"Agua {p['pct_agua']}%, Cloacas {p['pct_cloacas']}%, Gas {p['pct_gas']}%, Alumbrado {p['pct_luminarias']}%. "
                f"Distancia comisaría: {p['dist_comisaria_km']} km, dispensario: {p['dist_dispensario_km']} km."
            )
            out.append({
                "doc_id": f"micro:{p['id']}",
                "titulo": f"Microsector · {p['nombre']}",
                "tipo": "territorio",
                "fuente": "mapa/datos_procesados/microsectores.geojson",
                "ubicacion": p["perfil"],
                "contenido": txt,
            })
    return out


def collect_extra_docs():
    EXTRA_DIR.mkdir(parents=True, exist_ok=True)
    out = []
    for p in sorted(EXTRA_DIR.rglob("*")):
        if not p.is_file() or p.name.startswith("."):
            continue
        ext = p.suffix.lower()
        text = ""
        if ext in (".md", ".txt"):
            text = p.read_text(encoding="utf-8", errors="ignore")
        elif ext == ".pdf":
            res = subprocess.run(["pdftotext", "-layout", str(p), "-"], capture_output=True, text=True)
            text = res.stdout
        else:
            continue
        for idx, ch in enumerate(chunk_text(clean_ws(text), 1300, 180), 1):
            out.append({
                "doc_id": f"extra:{p.name}",
                "titulo": p.stem,
                "tipo": "extra",
                "fuente": f"rag/documentos_extra/{p.relative_to(EXTRA_DIR)}",
                "ubicacion": f"fragmento {idx}",
                "contenido": ch,
            })
    return out


def compute_ollama_embeddings(texts, model_name):
    vecs = []
    url = "http://localhost:11434/api/embed"
    batch_size = 32
    for i in range(0, len(texts), batch_size):
        batch = texts[i : i + batch_size]
        payload = json.dumps({"model": model_name, "input": batch}).encode("utf-8")
        req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=120) as r:
            resp = json.loads(r.read().decode("utf-8"))
        vecs.extend(resp["embeddings"])
    arr = np.array(vecs, dtype=np.float32)
    norms = np.linalg.norm(arr, axis=1, keepdims=True) + 1e-12
    return arr / norms


def main():
    parser = argparse.ArgumentParser(description="Ingesta hibrida RAG para Rio Cuarto")
    parser.add_argument("--ollama-embed", default=None, help="Modelo de embeddings Ollama opcional (ej. nomic-embed-text)")
    args = parser.parse_args()

    RAG_DIR.mkdir(parents=True, exist_ok=True)
    chunks = []
    c_vault = collect_vault_chunks()
    c_pdfs = collect_pdf_text_chunks()
    c_struct = collect_structured_chunks()
    c_extra = collect_extra_docs()
    chunks.extend(c_vault + c_pdfs + c_struct + c_extra)

    if DB_PATH.exists():
        DB_PATH.unlink()

    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute("""
        CREATE TABLE chunks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doc_id TEXT NOT NULL,
            titulo TEXT NOT NULL,
            tipo TEXT NOT NULL,
            fuente TEXT NOT NULL,
            ubicacion TEXT NOT NULL,
            contenido TEXT NOT NULL
        )
    """)
    cur.execute("""
        CREATE VIRTUAL TABLE chunks_fts USING fts5(
            titulo, contenido, tipo, fuente,
            content='chunks', content_rowid='id',
            tokenize='unicode61 remove_diacritics 2'
        )
    """)
    cur.execute("""
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)
    """)

    for ch in chunks:
        cur.execute(
            "INSERT INTO chunks (doc_id, titulo, tipo, fuente, ubicacion, contenido) VALUES (?, ?, ?, ?, ?, ?)",
            (ch["doc_id"], ch["titulo"], ch["tipo"], ch["fuente"], ch["ubicacion"], ch["contenido"]),
        )
    cur.execute("INSERT INTO chunks_fts(chunks_fts) VALUES('rebuild')")
    cur.execute("INSERT OR REPLACE INTO meta VALUES ('total_chunks', ?)", (str(len(chunks)),))

    # Build TF-IDF semantic matrix (always available, zero external server)
    corpus = [f"{c['titulo']} {c['contenido']}" for c in chunks]
    vec = TfidfVectorizer(strip_accents="unicode", lowercase=True, ngram_range=(1, 2), max_features=35000, sublinear_tf=True)
    mat = vec.fit_transform(corpus)
    with open(TFIDF_PATH, "wb") as f:
        pickle.dump({"vectorizer": vec, "matrix": mat}, f)

    embed_mode = "fts5+tfidf"
    if args.ollama_embed:
        print(f"Calculando embeddings locales via Ollama ({args.ollama_embed})...")
        emb = compute_ollama_embeddings(corpus, args.ollama_embed)
        np.save(OLLAMA_VEC_PATH, emb)
        cur.execute("INSERT OR REPLACE INTO meta VALUES ('ollama_embed_model', ?)", (args.ollama_embed,))
        embed_mode = f"fts5+tfidf+ollama({args.ollama_embed})"

    cur.execute("INSERT OR REPLACE INTO meta VALUES ('mode', ?)", (embed_mode,))
    conn.commit()
    conn.close()

    print(f"RAG construido en {DB_PATH} ({DB_PATH.stat().st_size:,} bytes)")
    print(f"  Vault Obsidian:   {len(c_vault)} chunks")
    print(f"  PDFs oficiales:   {len(c_pdfs)} chunks")
    print(f"  Datos struct.:    {len(c_struct)} chunks (programas + 185 microsectores)")
    print(f"  Documentos extra: {len(c_extra)} chunks")
    print(f"  TOTAL:            {len(chunks)} chunks | modo: {embed_mode}")


if __name__ == "__main__":
    main()
