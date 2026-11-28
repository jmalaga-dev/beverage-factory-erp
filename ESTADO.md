# Estado — Fábrica V2

Se reescribe entero en cada cierre de sesión. El detalle y el porqué de cada
punto están en `MEJORAS_FUTURAS.md` (por número) y `DECISIONES_DISENO.md`.
Uso de la app: `MANUAL.md`.

## Cómo está (28-11-2026)

- La app está en uso diario con el lanzador (`Fabrica V2.bat`, puerto 8010).
  Un cambio de código no se ve ahí hasta cerrar y volver a abrir el lanzador
  (se recompila solo).
- Última sesión: precios sospechosos en compras (5.2). Al final de Compras
  hay una sección con las compras cuyo precio unitario está 3 veces o más
  lejos de la mediana de esa materia (±12 meses), o en 0. Cada una se marca
  *Dudosa* (sale de la simulación, la comparación de proveedores y el precio
  sugerido) o *Correcta*, sin editar la compra ni tocar costos. Al cargar
  una compra nueva fuera de rango aparece un aviso y se pide confirmar.
  Revisión en la tabla nueva `Revision_Precio_Compra` (migración 034).
- Migraciones 033 y 034 aplicadas en `fabrica_V2` y `fabrica_V2_demo`
  (28-11, respaldo previo en `D:\Backups_BD_Fabrica`). Todo commiteado en
  local, sin push.
- Después de 5.2 se arreglaron dos bugs vistos en uso: Repetir venta pisaba
  el cliente ya elegido, y la tabla de varias compras no sugería cantidad y
  precio (faltaba la 034, y no tenía el respaldo de "última compra de la
  materia" del formulario simple).
- Respaldo: `backend/scripts/respaldar.bat`. Pruebas que escriben: siempre en
  la copia `fabrica_V2_pruebas`, nunca en la real. Para probar la pantalla
  contra la copia: `.claude/launch.json` tiene `backend-pruebas` (:8030) y
  `frontend-pruebas` (:5183). Para mirar el diseño sin tocar la real sirve la
  base `fabrica_V2_demo` (datos ficticios).

## Pendientes, en fichas

Cada ficha es una sesión propia. Prioridad: **A** alta, **M** media, **B** baja.

| # | Ficha | Prioridad | Modelo | Qué implica |
|---|---|---|---|---|
| 6.16 | Pago parcial externo en el gasto individual | B | Sonnet | Mismo campo que la tabla, dos registros. |
| 6.17 | Cambiar la fecha de una producción/cierre desde la app | B | Opus | Validar mes, prorrateo y fotos de balance. |
| 4.9 | Depreciación de activos fijos | B | Opus | Hoy los activos quedan a valor pleno. |
| 10.27 | Categoría por encima de los grupos de gasto | B | Sonnet | Una columna en el catálogo + drill-down en Power BI. |
| 8.1 | Power BI: terminar los dashboards | B | Sonnet | Conexión lista, dashboards documentados. |
| 8.2 | Google Maps: clientes en el mapa y ruta de venta | B | Opus | Ya se guardan latitud/longitud. |
| 7.1 | Códigos QR para etiquetar lotes | B | Sonnet | Generados en el backend, sin tabla nueva. |
| 1.2 | Costo de trabajo con el pago real (Camino 2) | B | Opus | Recalcular producciones cuando el pago difiere. |
| 8.7 | Uso desde otras PCs con túnel (self-hosting) | B | Opus | Usuarios y permisos antes de exponerlo. |
