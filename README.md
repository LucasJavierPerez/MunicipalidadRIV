# Río Cuarto — Plataforma de Presupuesto y Territorio

Dos proyectos independientes integrados en una única aplicación web estática lista para **GitHub Pages**:

1. **[Presupuesto Municipal 2026 y Simulador de Autosuficiencia](presupuesto/analisis_presupuesto_2026.md)** (`#/presupuesto`): auditoría reconciliada a `$0,00` del Presupuesto 2026 y Ejecución 3T 2026 + simulador interactivo de reasignación de gasto y financiamiento de obra pública propia.
2. **[Mapa Interactivo de Río Cuarto](mapa/README_MAPA.md)** (`#/mapa`): cartografía real con MapLibre GL JS por lentes temáticos sobre las 63 vecinales oficiales (IDECOR + OpenStreetMap) + capa editable para cargar delincuencia, estado de calles y falta de servicios.

## Estructura del Repositorio

- `presupuesto/`: fuentes oficiales PDF descargadas, scripts de extracción/reconciliación y datos procesados (`presupuesto_web.json`).
- `mapa/`: capas GeoJSON oficiales de IDECOR/OSM, script de cálculo territorial y capas procesadas.
- `web/`: aplicación estática React + TypeScript + Tailwind + Recharts + MapLibre GL JS (con `.github/workflows/deploy.yml` listo para GitHub Pages).

## Desarrollo Local

```bash
cd web
npm install
npm run dev
```

## Publicar en GitHub Pages

1. En GitHub → **Settings → Pages → Build and deployment**, elegir **GitHub Actions**.
2. Al hacer push a `main`, [.github/workflows/deploy.yml](.github/workflows/deploy.yml) compila `web/` y publica automáticamente ambos módulos separados (`#/presupuesto` y `#/mapa`) en `https://lucasjavierperez.github.io/MunicipalidadRIV/`.
