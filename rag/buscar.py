#!/usr/bin/env python3
"""
Buscador hibrido RAG sobre `rag/conocimiento.db`.
Combina SQLite FTS5 (BM25 exacto) + TF-IDF coseno (+ embeddings Ollama si estan generados)
mediante Reciprocal Rank Fusion (RRF), devolviendo citas trazables por documento y pagina/seccion.
"""
import argparse
import json
import pickle
import re
import sqlite3
import urllib.request
from pathlib import Path

import numpy as np

RAG_DIR = Path("/Users/lucasjavierperez/Documents/toño/municipalidad/rag")
DB_PATH = RAG_DIR / "conocimiento.db"
TFIDF_PATH = RAG_DIR / "tfidf_index.pkl"
OLLAMA_VEC_PATH = RAG_DIR / "ollama_embeddings.npy"


def build_fts_query(q: str) -> str:
    tokens = re.findall(r"[0-9a-zA-ZáéíóúñÁÉÍÓÚÑ]+", q)
    stop = {"de", "la", "el", "los", "las", "en", "y", "a", "que", "por", "para", "con", "del", "al", "se", "un", "una", "es", "como", "cual", "cuanto"}
    kept = [t for t in tokens if len(t) >= 2 and t.lower() not in stop]
    if not kept:
        kept = tokens[:5]
    return " OR ".join(f'"{t}"*' for t in kept[:12])


def search(query: str, tipo: str | None = None, top: int = 8):
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    meta = dict(cur.execute("SELECT key, value FROM meta").fetchall())
    rows_all = cur.execute("SELECT id, doc_id, titulo, tipo, fuente, ubicacion, contenido FROM chunks ORDER BY id").fetchall()
    by_id = {r["id"]: dict(r) for r in rows_all}
    id_list = [r["id"] for r in rows_all]

    rrf = {}
    k_rrf = 60.0

    # 1. SQLite FTS5 BM25
    fts_q = build_fts_query(query)
    if fts_q:
        sql = "SELECT rowid, bm25(chunks_fts, 4.0, 1.0, 1.0, 0.5) AS score FROM chunks_fts WHERE chunks_fts MATCH ? ORDER BY score LIMIT 40"
        try:
            for rank, row in enumerate(cur.execute(sql, (fts_q,)).fetchall(), 1):
                cid = row["rowid"]
                if tipo and by_id[cid]["tipo"] != tipo:
                    continue
                rrf[cid] = rrf.get(cid, 0.0) + 1.2 / (k_rrf + rank)
        except sqlite3.OperationalError:
            pass

    # 2. TF-IDF cosine similarity (handles Spanish phrases & bi-grams cleanly)
    if TFIDF_PATH.exists():
        with open(TFIDF_PATH, "rb") as f:
            bundle = pickle.load(f)
        qv = bundle["vectorizer"].transform([query])
        sims = (bundle["matrix"] @ qv.T).toarray().ravel()
        top_idx = np.argsort(-sims)[:40]
        rank = 0
        for idx in top_idx:
            if sims[idx] <= 0:
                break
            cid = id_list[idx]
            if tipo and by_id[cid]["tipo"] != tipo:
                continue
            rank += 1
            rrf[cid] = rrf.get(cid, 0.0) + 1.0 / (k_rrf + rank)

    # 3. Optional Ollama dense embeddings if generated
    ollama_model = meta.get("ollama_embed_model")
    if ollama_model and OLLAMA_VEC_PATH.exists():
        try:
            payload = json.dumps({"model": ollama_model, "input": [query]}).encode("utf-8")
            req = urllib.request.Request("http://localhost:11434/api/embed", data=payload, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=15) as r:
                q_emb = np.array(json.loads(r.read().decode("utf-8"))["embeddings"][0], dtype=np.float32)
            q_emb /= np.linalg.norm(q_emb) + 1e-12
            mat = np.load(OLLAMA_VEC_PATH)
            sims = mat @ q_emb
            top_idx = np.argsort(-sims)[:40]
            rank = 0
            for idx in top_idx:
                cid = id_list[idx]
                if tipo and by_id[cid]["tipo"] != tipo:
                    continue
                rank += 1
                rrf[cid] = rrf.get(cid, 0.0) + 1.4 / (k_rrf + rank)
        except Exception:
            pass

    conn.close()

    ranked = sorted(rrf.items(), key=lambda kv: kv[1], reverse=True)[:top]
    results = []
    for cid, score in ranked:
        item = dict(by_id[cid])
        item["score"] = round(score, 5)
        results.append(item)
    return results


def main():
    parser = argparse.ArgumentParser(description="Buscar en la base RAG de Rio Cuarto")
    parser.add_argument("query", help="Pregunta o palabras clave")
    parser.add_argument("--tipo", choices=["fuente", "presupuesto", "territorio", "plan", "hallazgo", "extra"], default=None)
    parser.add_argument("--top", type=int, default=6)
    parser.add_argument("--json", action="store_true", dest="as_json")
    args = parser.parse_args()

    res = search(args.query, tipo=args.tipo, top=args.top)
    if args.as_json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return

    print(f"\nConsulta: {args.query!r} ({len(res)} resultados)\n")
    for i, r in enumerate(res, 1):
        snippet = r["contenido"].replace("\n", " ")[:320]
        print(f"{i}. [{r['tipo'].upper()}] {r['titulo']}  (score={r['score']})")
        print(f"   Fuente: {r['fuente']} · {r['ubicacion']}")
        print(f"   {snippet}...\n")


if __name__ == "__main__":
    main()
