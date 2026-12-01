# Proyecto 2: Mapa Interactivo Territorial de Río Cuarto

## Fuentes Oficiales Verificadas (en `datos_oficiales/` y `datos_procesados/`)

1. **IDECOR — Infraestructura de Datos Espaciales de Córdoba (WFS Mapas Córdoba)**
   - `vecinales_indicadores.geojson`: **63 Vecinales / Barrios oficiales** de Río Cuarto enriquecidos con indicadores verificables calculados espacialmente.
   - `salud_y_dispensarios.geojson`: **16 Dispensarios municipales + 20 Centros de Salud** (`riocuarto_disp_punto` + `Centros_Salud`).
   - `dispensarios_cobertura.geojson`: **17 áreas oficiales de cobertura sanitaria** (`riocuarto_disp_areacob`).
   - `escuelas.geojson`: **191 establecimientos educativos** (`establecimientos_educativos`).
   - `espacios_verdes.geojson`: **514 polígonos de espacios verdes públicos** (`riocuarto_ev`).
   - `planeamiento_urbano.geojson`: **53 polígonos de zonificación urbana** (`riocuarto_pu`).

2. **OpenStreetMap (Overpass API — Río Cuarto)**
   - `calles_sin_pavimentar.geojson`: **504 tramos viales sin pavimentar** (tierra, ripio, consolidado, arena) georreferenciados.
   - `calles_pavimentadas_y_principales.geojson`: **1.192 tramos pavimentados y corredores principales**.
   - `seguridad_comisarias_bomberos.geojson`: **6 comisarías/dependencias policiales + 4 cuarteles de bomberos**.
   - `cursos_agua.geojson`: **55 tramos del Río Cuarto (Chocancharava) y cursos hídricos**.

3. **Capa de Relevamiento Territorial Propio (Editable en la Web)**
   - Dado que no existe un dataset abierto oficial y completo de **delincuencia georreferenciada**, **estado puntual de baches/calles** ni **reclamos vecinales de falta de agua/cloacas/gas/alumbrado**, el mapa incorpora un **Editor de Relevamiento Propio** con:
     - Carga directa haciendo clic en cualquier punto del mapa (categoría, severidad, descripción, barrio automático, fecha y fuente).
     - Persistencia automática en `localStorage`.
     - Importación y exportación en **JSON / GeoJSON** y **CSV** para trabajar en equipo y compartir relevamientos sin perder datos.
     - Separación visual estricta entre capas oficiales verificadas y puntos de relevamiento propio.
