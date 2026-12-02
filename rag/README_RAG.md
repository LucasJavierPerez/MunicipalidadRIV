# Base de Conocimiento RAG — Municipalidad de Río Cuarto

Índice híbrido local (`SQLite FTS5 BM25` + `TF-IDF coseno` + soporte opcional para embeddings locales en `Ollama`) construido sobre todas las fuentes oficiales, notas del Vault de Obsidian, programas presupuestarios y microsectores territoriales.

## Cómo consultar

```bash
python3 rag/buscar.py "cuanto se gasta en vigilancia privada y publicidad"
python3 rag/buscar.py "barrios sin cloacas y gas" --tipo territorio --top 8
python3 rag/buscar.py "Letras del Tesoro FOP FIX SCR" --tipo fuente
python3 rag/buscar.py "higiene urbana" --json
```

## Cómo sumar documentos nuevos (ordenanzas, Código Tributario, relevamientos)

1. Copiá cualquier `.pdf`, `.md` o `.txt` dentro de `rag/documentos_extra/` (o editá/creá notas en `conocimiento/04_Plan_de_Gobierno/`).
2. Re-indexá todo en un comando:

```bash
python3 conocimiento/scripts/build_vault.py
python3 rag/ingestar.py
```

3. *(Opcional)* Si querés sumar embeddings densos locales con Ollama:

```bash
ollama pull nomic-embed-text
python3 rag/ingestar.py --ollama-embed nomic-embed-text
```
