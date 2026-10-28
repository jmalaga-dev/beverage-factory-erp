# Estado — Fábrica V2

Se reescribe entero en cada cierre de sesión. El detalle y el porqué de cada
punto están en `MEJORAS_FUTURAS.md` (por número) y `DECISIONES_DISENO.md`.
Uso de la app: `MANUAL.md`.

## Cómo está (28-10-2026)

- La app está en uso diario con el lanzador (`Fabrica V2.bat`, puerto 8010).
  Un cambio de código no se ve ahí hasta cerrar y volver a abrir el lanzador
  (se recompila solo).
- Última sesión: rediseño visual (6.9). Logo en el encabezado, un color por
  grupo del menú que tiñe cada pantalla, tablas con filas alternadas y
  números a la derecha, formularios en tarjetas con el botón de guardar
  destacado. Los colores viven en tokens de `frontend/src/index.css` (claro y
  oscuro); los estilos, en `frontend/src/App.css`.
- Respaldo: `backend/scripts/respaldar.bat`. Pruebas que escriben: siempre en
  la copia `fabrica_V2_pruebas`, nunca en la real. Para mirar el diseño sin
  tocar la real sirve la base `fabrica_V2_demo` (datos ficticios).

## Pendientes, en fichas

Cada ficha es una sesión propia. Prioridad: **A** alta, **M** media, **B** baja.

| # | Ficha | Prioridad | Modelo | Qué implica |
|---|---|---|---|---|
| 2C | Pagos a trabajadores por prioridad de cuentas | M | Opus | Cambio de modelo: `Pago_Trabajador` enlaza un solo movimiento. |
| 5.2 | Detectar precios sospechosos en compras | M | Opus | Errores de carga heredados del Excel; afectan costos y simulación. |
| 6.16 | Pago parcial externo en el gasto individual | B | Sonnet | Mismo campo que la tabla, dos registros. |
| 6.17 | Cambiar la fecha de una producción/cierre desde la app | B | Opus | Validar mes, prorrateo y fotos de balance. |
| 4.9 | Depreciación de activos fijos | B | Opus | Hoy los activos quedan a valor pleno. |
| 10.27 | Categoría por encima de los grupos de gasto | B | Sonnet | Una columna en el catálogo + drill-down en Power BI. |
| 8.1 | Power BI: terminar los dashboards | B | Sonnet | Conexión lista, dashboards documentados. |
| 8.2 | Google Maps: clientes en el mapa y ruta de venta | B | Opus | Ya se guardan latitud/longitud. |
| 7.1 | Códigos QR para etiquetar lotes | B | Sonnet | Generados en el backend, sin tabla nueva. |
| 1.2 | Costo de trabajo con el pago real (Camino 2) | B | Opus | Recalcular producciones cuando el pago difiere. |
| 8.7 | Uso desde otras PCs con túnel (self-hosting) | B | Opus | Usuarios y permisos antes de exponerlo. |
