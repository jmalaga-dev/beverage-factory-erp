-- =========================================================
-- MIGRACION 032: borrar la basura de punto flotante ya guardada
--
-- Que se arregla
-- --------------
-- Las columnas numericas son Numeric sin escala, asi que PostgreSQL guardaba
-- fielmente todos los decimales que le mandaran, y nadie recortaba nada. El
-- sintoma visible era el saldo de una billetera mostrandose con una cola de
-- ceros y un digito al final (algo como 500,0000000000007), pero la cola
-- estaba de verdad EN LA BASE, no en la pantalla.
--
-- Entraba por dos lados (los dos ya cerrados en el codigo, ver decimales.py):
--   * desde el navegador: la caja que acepta operaciones evaluaba "80/6" con el
--     float de JavaScript y mandaba 13.333333333333334;
--   * desde el backend: cada division sin cuantizar (el taxi por botella, el
--     costo por botella de un item de absorcion, las horas heredadas por
--     unidad, el reparto de un pliego) generaba colas de 28 digitos.
--
-- Y no se quedaba quieta: un saldo es un acumulado, y cuando una linea se parte
-- entre las dos billeteras el limite del reparto es ese saldo, asi que los dos
-- tramos nacian sucios. La basura se propagaba a movimientos nuevos.
--
-- Por que este UPDATE es seguro
-- -----------------------------
-- No redondea todo. Toca una fila solo si se cumplen LAS DOS condiciones:
--
--   1) al valor le sobran decimales: scale() es mayor que la escala que le
--      corresponde a esa columna;
--   2) lo que sobra es despreciable: la diferencia con el valor redondeado es
--      menor a 1e-6 en dinero y a 1e-9 en cantidades. Es decir, el valor ya ERA
--      ese numero y lo unico que sobra es el error de representacion.
--
-- La condicion (1) hace falta aparte de la (2) porque numeric conserva la
-- escala con la que se guardo: un saldo guardado como 0,0000000000000000000000000
-- es numericamente igual a 0, asi que una comparacion por valor no lo detecta,
-- pero en pantalla se ve como una fila de ceros. Es el otro sintoma del mismo
-- problema y se arregla en el mismo UPDATE.
--
-- La condicion (2) deja intactos los decimales que alguien quiso de verdad.
-- Ejemplo real: un precio unitario guardado como 13.333333333333334 (se tecleo
-- una division que no cierra) NO se toca, porque redondearlo a 2 decimales lo
-- moveria milesimas y eso si cambiaria el negocio. Solo desaparece lo que no
-- aporta informacion: un 15.500000000000002 se vuelve 15.50.
--
-- Escalas, las mismas que definen los tipos de columna en decimales.py:
--   DINERO   (2 decimales): montos que se mueven o se acumulan.
--   CANTIDAD (6 decimales): cantidades, horas y precios unitarios.
--
-- Al final hay una consulta de verificacion que no modifica nada.
-- =========================================================

BEGIN;

-- ---------------------------------------------------------
-- DINERO: a 2 decimales, solo si lo que sobra es menor a 1e-6
-- ---------------------------------------------------------
UPDATE "Balance" SET "Total_Efectivo" = round("Total_Efectivo", 2)
 WHERE "Total_Efectivo" IS NOT NULL
   AND scale("Total_Efectivo") > 2
   AND abs("Total_Efectivo" - round("Total_Efectivo", 2)) < 0.000001;
UPDATE "Balance" SET "Total_Inmuebles" = round("Total_Inmuebles", 2)
 WHERE "Total_Inmuebles" IS NOT NULL
   AND scale("Total_Inmuebles") > 2
   AND abs("Total_Inmuebles" - round("Total_Inmuebles", 2)) < 0.000001;
UPDATE "Balance" SET "Total_Equipos" = round("Total_Equipos", 2)
 WHERE "Total_Equipos" IS NOT NULL
   AND scale("Total_Equipos") > 2
   AND abs("Total_Equipos" - round("Total_Equipos", 2)) < 0.000001;
UPDATE "Balance" SET "Total_Otros_Activos" = round("Total_Otros_Activos", 2)
 WHERE "Total_Otros_Activos" IS NOT NULL
   AND scale("Total_Otros_Activos") > 2
   AND abs("Total_Otros_Activos" - round("Total_Otros_Activos", 2)) < 0.000001;
UPDATE "Balance" SET "Valor_Stock_Materia_Prima" = round("Valor_Stock_Materia_Prima", 2)
 WHERE "Valor_Stock_Materia_Prima" IS NOT NULL
   AND scale("Valor_Stock_Materia_Prima") > 2
   AND abs("Valor_Stock_Materia_Prima" - round("Valor_Stock_Materia_Prima", 2)) < 0.000001;
UPDATE "Balance" SET "Valor_Stock_Producto_Terminado" = round("Valor_Stock_Producto_Terminado", 2)
 WHERE "Valor_Stock_Producto_Terminado" IS NOT NULL
   AND scale("Valor_Stock_Producto_Terminado") > 2
   AND abs("Valor_Stock_Producto_Terminado" - round("Valor_Stock_Producto_Terminado", 2)) < 0.000001;
UPDATE "Balance" SET "Total_Deudas" = round("Total_Deudas", 2)
 WHERE "Total_Deudas" IS NOT NULL
   AND scale("Total_Deudas") > 2
   AND abs("Total_Deudas" - round("Total_Deudas", 2)) < 0.000001;
UPDATE "Balance" SET "Ventas_Semana" = round("Ventas_Semana", 2)
 WHERE "Ventas_Semana" IS NOT NULL
   AND scale("Ventas_Semana") > 2
   AND abs("Ventas_Semana" - round("Ventas_Semana", 2)) < 0.000001;
UPDATE "Balance" SET "Compras_Semana" = round("Compras_Semana", 2)
 WHERE "Compras_Semana" IS NOT NULL
   AND scale("Compras_Semana") > 2
   AND abs("Compras_Semana" - round("Compras_Semana", 2)) < 0.000001;
UPDATE "Balance" SET "Gastos_Semana" = round("Gastos_Semana", 2)
 WHERE "Gastos_Semana" IS NOT NULL
   AND scale("Gastos_Semana") > 2
   AND abs("Gastos_Semana" - round("Gastos_Semana", 2)) < 0.000001;
UPDATE "Balance" SET "Pagos_Semana" = round("Pagos_Semana", 2)
 WHERE "Pagos_Semana" IS NOT NULL
   AND scale("Pagos_Semana") > 2
   AND abs("Pagos_Semana" - round("Pagos_Semana", 2)) < 0.000001;
UPDATE "Balance" SET "Servicios_Semana" = round("Servicios_Semana", 2)
 WHERE "Servicios_Semana" IS NOT NULL
   AND scale("Servicios_Semana") > 2
   AND abs("Servicios_Semana" - round("Servicios_Semana", 2)) < 0.000001;
UPDATE "Balance" SET "Escenario_A" = round("Escenario_A", 2)
 WHERE "Escenario_A" IS NOT NULL
   AND scale("Escenario_A") > 2
   AND abs("Escenario_A" - round("Escenario_A", 2)) < 0.000001;
UPDATE "Balance" SET "Escenario_B" = round("Escenario_B", 2)
 WHERE "Escenario_B" IS NOT NULL
   AND scale("Escenario_B") > 2
   AND abs("Escenario_B" - round("Escenario_B", 2)) < 0.000001;
UPDATE "Balance" SET "Escenario_C" = round("Escenario_C", 2)
 WHERE "Escenario_C" IS NOT NULL
   AND scale("Escenario_C") > 2
   AND abs("Escenario_C" - round("Escenario_C", 2)) < 0.000001;
UPDATE "Balance" SET "Patrimonio" = round("Patrimonio", 2)
 WHERE "Patrimonio" IS NOT NULL
   AND scale("Patrimonio") > 2
   AND abs("Patrimonio" - round("Patrimonio", 2)) < 0.000001;
UPDATE "Balance" SET "Valor_Stock_Intermedio" = round("Valor_Stock_Intermedio", 2)
 WHERE "Valor_Stock_Intermedio" IS NOT NULL
   AND scale("Valor_Stock_Intermedio") > 2
   AND abs("Valor_Stock_Intermedio" - round("Valor_Stock_Intermedio", 2)) < 0.000001;
UPDATE "Balance" SET "Valor_Horas_Standby" = round("Valor_Horas_Standby", 2)
 WHERE "Valor_Horas_Standby" IS NOT NULL
   AND scale("Valor_Horas_Standby") > 2
   AND abs("Valor_Horas_Standby" - round("Valor_Horas_Standby", 2)) < 0.000001;
UPDATE "Balance" SET "Valor_Stock_Producto_Terminado_Conservador" = round("Valor_Stock_Producto_Terminado_Conservador", 2)
 WHERE "Valor_Stock_Producto_Terminado_Conservador" IS NOT NULL
   AND scale("Valor_Stock_Producto_Terminado_Conservador") > 2
   AND abs("Valor_Stock_Producto_Terminado_Conservador" - round("Valor_Stock_Producto_Terminado_Conservador", 2)) < 0.000001;
UPDATE "Balance" SET "Valor_Utensilios_Sin_Absorber" = round("Valor_Utensilios_Sin_Absorber", 2)
 WHERE "Valor_Utensilios_Sin_Absorber" IS NOT NULL
   AND scale("Valor_Utensilios_Sin_Absorber") > 2
   AND abs("Valor_Utensilios_Sin_Absorber" - round("Valor_Utensilios_Sin_Absorber", 2)) < 0.000001;
UPDATE "Cuenta" SET "Saldo_Actual_Cuenta" = round("Saldo_Actual_Cuenta", 2)
 WHERE "Saldo_Actual_Cuenta" IS NOT NULL
   AND scale("Saldo_Actual_Cuenta") > 2
   AND abs("Saldo_Actual_Cuenta" - round("Saldo_Actual_Cuenta", 2)) < 0.000001;
UPDATE "Gasto_Extra" SET "Precio_Mensual_Gasto_Extra" = round("Precio_Mensual_Gasto_Extra", 2)
 WHERE "Precio_Mensual_Gasto_Extra" IS NOT NULL
   AND scale("Precio_Mensual_Gasto_Extra") > 2
   AND abs("Precio_Mensual_Gasto_Extra" - round("Precio_Mensual_Gasto_Extra", 2)) < 0.000001;
UPDATE "Item_Absorcion" SET "Costo_Item_Absorcion" = round("Costo_Item_Absorcion", 2)
 WHERE "Costo_Item_Absorcion" IS NOT NULL
   AND scale("Costo_Item_Absorcion") > 2
   AND abs("Costo_Item_Absorcion" - round("Costo_Item_Absorcion", 2)) < 0.000001;
UPDATE "Producto_Terminado" SET "Precio_Venta_Recomendado_Producto_Terminado" = round("Precio_Venta_Recomendado_Producto_Terminado", 2)
 WHERE "Precio_Venta_Recomendado_Producto_Terminado" IS NOT NULL
   AND scale("Precio_Venta_Recomendado_Producto_Terminado") > 2
   AND abs("Precio_Venta_Recomendado_Producto_Terminado" - round("Precio_Venta_Recomendado_Producto_Terminado", 2)) < 0.000001;
UPDATE "Trabajador" SET "Pago_Trabajador" = round("Pago_Trabajador", 2)
 WHERE "Pago_Trabajador" IS NOT NULL
   AND scale("Pago_Trabajador") > 2
   AND abs("Pago_Trabajador" - round("Pago_Trabajador", 2)) < 0.000001;
UPDATE "Activo" SET "Valor_Activo" = round("Valor_Activo", 2)
 WHERE "Valor_Activo" IS NOT NULL
   AND scale("Valor_Activo") > 2
   AND abs("Valor_Activo" - round("Valor_Activo", 2)) < 0.000001;
UPDATE "Balance_Detalle" SET "Valor_Balance_Detalle" = round("Valor_Balance_Detalle", 2)
 WHERE "Valor_Balance_Detalle" IS NOT NULL
   AND scale("Valor_Balance_Detalle") > 2
   AND abs("Valor_Balance_Detalle" - round("Valor_Balance_Detalle", 2)) < 0.000001;
UPDATE "Deuda" SET "Saldo_Actual_Deuda" = round("Saldo_Actual_Deuda", 2)
 WHERE "Saldo_Actual_Deuda" IS NOT NULL
   AND scale("Saldo_Actual_Deuda") > 2
   AND abs("Saldo_Actual_Deuda" - round("Saldo_Actual_Deuda", 2)) < 0.000001;
UPDATE "Movimiento" SET "Monto_Movimiento" = round("Monto_Movimiento", 2)
 WHERE "Monto_Movimiento" IS NOT NULL
   AND scale("Monto_Movimiento") > 2
   AND abs("Monto_Movimiento" - round("Monto_Movimiento", 2)) < 0.000001;
UPDATE "Absorcion_Produccion" SET "Monto_Absorbido" = round("Monto_Absorbido", 2)
 WHERE "Monto_Absorbido" IS NOT NULL
   AND scale("Monto_Absorbido") > 2
   AND abs("Monto_Absorbido" - round("Monto_Absorbido", 2)) < 0.000001;
UPDATE "Compra" SET "Precio_Compra" = round("Precio_Compra", 2)
 WHERE "Precio_Compra" IS NOT NULL
   AND scale("Precio_Compra") > 2
   AND abs("Precio_Compra" - round("Precio_Compra", 2)) < 0.000001;
UPDATE "Gasto_Cierre_Produccion" SET "Monto_Asignado" = round("Monto_Asignado", 2)
 WHERE "Monto_Asignado" IS NOT NULL
   AND scale("Monto_Asignado") > 2
   AND abs("Monto_Asignado" - round("Monto_Asignado", 2)) < 0.000001;
UPDATE "Gasto_Extra_Mes" SET "Monto_Gasto_Extra_Mes" = round("Monto_Gasto_Extra_Mes", 2)
 WHERE "Monto_Gasto_Extra_Mes" IS NOT NULL
   AND scale("Monto_Gasto_Extra_Mes") > 2
   AND abs("Monto_Gasto_Extra_Mes" - round("Monto_Gasto_Extra_Mes", 2)) < 0.000001;
UPDATE "Movimiento_Deuda" SET "Monto_Movimiento_Deuda" = round("Monto_Movimiento_Deuda", 2)
 WHERE "Monto_Movimiento_Deuda" IS NOT NULL
   AND scale("Monto_Movimiento_Deuda") > 2
   AND abs("Monto_Movimiento_Deuda" - round("Monto_Movimiento_Deuda", 2)) < 0.000001;
UPDATE "Pago_Trabajador" SET "Monto_Sugerido_Pago" = round("Monto_Sugerido_Pago", 2)
 WHERE "Monto_Sugerido_Pago" IS NOT NULL
   AND scale("Monto_Sugerido_Pago") > 2
   AND abs("Monto_Sugerido_Pago" - round("Monto_Sugerido_Pago", 2)) < 0.000001;
UPDATE "Pago_Trabajador" SET "Monto_Real_Pago" = round("Monto_Real_Pago", 2)
 WHERE "Monto_Real_Pago" IS NOT NULL
   AND scale("Monto_Real_Pago") > 2
   AND abs("Monto_Real_Pago" - round("Monto_Real_Pago", 2)) < 0.000001;
UPDATE "Venta" SET "Taxi_Venta" = round("Taxi_Venta", 2)
 WHERE "Taxi_Venta" IS NOT NULL
   AND scale("Taxi_Venta") > 2
   AND abs("Taxi_Venta" - round("Taxi_Venta", 2)) < 0.000001;

-- ---------------------------------------------------------
-- CANTIDAD: a 6 decimales, solo si lo que sobra es menor a 1e-9
-- ---------------------------------------------------------
UPDATE "Item_Absorcion" SET "Botellas_Estimadas_Item_Absorcion" = round("Botellas_Estimadas_Item_Absorcion", 6)
 WHERE "Botellas_Estimadas_Item_Absorcion" IS NOT NULL
   AND scale("Botellas_Estimadas_Item_Absorcion") > 6
   AND abs("Botellas_Estimadas_Item_Absorcion" - round("Botellas_Estimadas_Item_Absorcion", 6)) < 0.000000001;
UPDATE "Item_Absorcion" SET "Botellas_Restantes_Item_Absorcion" = round("Botellas_Restantes_Item_Absorcion", 6)
 WHERE "Botellas_Restantes_Item_Absorcion" IS NOT NULL
   AND scale("Botellas_Restantes_Item_Absorcion") > 6
   AND abs("Botellas_Restantes_Item_Absorcion" - round("Botellas_Restantes_Item_Absorcion", 6)) < 0.000000001;
UPDATE "Producto_Intermedio" SET "Litros_Botella_Final" = round("Litros_Botella_Final", 6)
 WHERE "Litros_Botella_Final" IS NOT NULL
   AND scale("Litros_Botella_Final") > 6
   AND abs("Litros_Botella_Final" - round("Litros_Botella_Final", 6)) < 0.000000001;
UPDATE "Trabajador" SET "Horas_Base_Trabajador" = round("Horas_Base_Trabajador", 6)
 WHERE "Horas_Base_Trabajador" IS NOT NULL
   AND scale("Horas_Base_Trabajador") > 6
   AND abs("Horas_Base_Trabajador" - round("Horas_Base_Trabajador", 6)) < 0.000000001;
UPDATE "Balance_Detalle" SET "Cantidad_Balance_Detalle" = round("Cantidad_Balance_Detalle", 6)
 WHERE "Cantidad_Balance_Detalle" IS NOT NULL
   AND scale("Cantidad_Balance_Detalle") > 6
   AND abs("Cantidad_Balance_Detalle" - round("Cantidad_Balance_Detalle", 6)) < 0.000000001;
UPDATE "Horas_Producto_Mes" SET "Horas_Producto_Mes" = round("Horas_Producto_Mes", 6)
 WHERE "Horas_Producto_Mes" IS NOT NULL
   AND scale("Horas_Producto_Mes") > 6
   AND abs("Horas_Producto_Mes" - round("Horas_Producto_Mes", 6)) < 0.000000001;
UPDATE "Produccion" SET "Cantidad_Producida_Produccion" = round("Cantidad_Producida_Produccion", 6)
 WHERE "Cantidad_Producida_Produccion" IS NOT NULL
   AND scale("Cantidad_Producida_Produccion") > 6
   AND abs("Cantidad_Producida_Produccion" - round("Cantidad_Producida_Produccion", 6)) < 0.000000001;
UPDATE "Produccion" SET "Precio_Unitario_Producto_Terminado" = round("Precio_Unitario_Producto_Terminado", 6)
 WHERE "Precio_Unitario_Producto_Terminado" IS NOT NULL
   AND scale("Precio_Unitario_Producto_Terminado") > 6
   AND abs("Precio_Unitario_Producto_Terminado" - round("Precio_Unitario_Producto_Terminado", 6)) < 0.000000001;
UPDATE "Produccion" SET "Cantidad_Restante_Produccion" = round("Cantidad_Restante_Produccion", 6)
 WHERE "Cantidad_Restante_Produccion" IS NOT NULL
   AND scale("Cantidad_Restante_Produccion") > 6
   AND abs("Cantidad_Restante_Produccion" - round("Cantidad_Restante_Produccion", 6)) < 0.000000001;
UPDATE "Produccion" SET "Horas_Acumuladas" = round("Horas_Acumuladas", 6)
 WHERE "Horas_Acumuladas" IS NOT NULL
   AND scale("Horas_Acumuladas") > 6
   AND abs("Horas_Acumuladas" - round("Horas_Acumuladas", 6)) < 0.000000001;
UPDATE "Produccion_Intermedio" SET "Cantidad_Producida" = round("Cantidad_Producida", 6)
 WHERE "Cantidad_Producida" IS NOT NULL
   AND scale("Cantidad_Producida") > 6
   AND abs("Cantidad_Producida" - round("Cantidad_Producida", 6)) < 0.000000001;
UPDATE "Produccion_Intermedio" SET "Cantidad_Restante_Producida" = round("Cantidad_Restante_Producida", 6)
 WHERE "Cantidad_Restante_Producida" IS NOT NULL
   AND scale("Cantidad_Restante_Producida") > 6
   AND abs("Cantidad_Restante_Producida" - round("Cantidad_Restante_Producida", 6)) < 0.000000001;
UPDATE "Produccion_Intermedio" SET "Costo_Unitario_Produccion_Intermedio" = round("Costo_Unitario_Produccion_Intermedio", 6)
 WHERE "Costo_Unitario_Produccion_Intermedio" IS NOT NULL
   AND scale("Costo_Unitario_Produccion_Intermedio") > 6
   AND abs("Costo_Unitario_Produccion_Intermedio" - round("Costo_Unitario_Produccion_Intermedio", 6)) < 0.000000001;
UPDATE "Produccion_Intermedio" SET "Horas_Acumuladas" = round("Horas_Acumuladas", 6)
 WHERE "Horas_Acumuladas" IS NOT NULL
   AND scale("Horas_Acumuladas") > 6
   AND abs("Horas_Acumuladas" - round("Horas_Acumuladas", 6)) < 0.000000001;
UPDATE "Receta" SET "Rendimiento_Receta" = round("Rendimiento_Receta", 6)
 WHERE "Rendimiento_Receta" IS NOT NULL
   AND scale("Rendimiento_Receta") > 6
   AND abs("Rendimiento_Receta" - round("Rendimiento_Receta", 6)) < 0.000000001;
UPDATE "Absorcion_Produccion" SET "Botellas_Absorbidas" = round("Botellas_Absorbidas", 6)
 WHERE "Botellas_Absorbidas" IS NOT NULL
   AND scale("Botellas_Absorbidas") > 6
   AND abs("Botellas_Absorbidas" - round("Botellas_Absorbidas", 6)) < 0.000000001;
UPDATE "Compra" SET "Cantidad_Compra" = round("Cantidad_Compra", 6)
 WHERE "Cantidad_Compra" IS NOT NULL
   AND scale("Cantidad_Compra") > 6
   AND abs("Cantidad_Compra" - round("Cantidad_Compra", 6)) < 0.000000001;
UPDATE "Compra" SET "Cantidad_Restante_Compra" = round("Cantidad_Restante_Compra", 6)
 WHERE "Cantidad_Restante_Compra" IS NOT NULL
   AND scale("Cantidad_Restante_Compra") > 6
   AND abs("Cantidad_Restante_Compra" - round("Cantidad_Restante_Compra", 6)) < 0.000000001;
UPDATE "Detalle_PI_Intermedio" SET "Cantidad_Usada" = round("Cantidad_Usada", 6)
 WHERE "Cantidad_Usada" IS NOT NULL
   AND scale("Cantidad_Usada") > 6
   AND abs("Cantidad_Usada" - round("Cantidad_Usada", 6)) < 0.000000001;
UPDATE "Detalle_Prod_Intermedio" SET "Cantidad_Usada" = round("Cantidad_Usada", 6)
 WHERE "Cantidad_Usada" IS NOT NULL
   AND scale("Cantidad_Usada") > 6
   AND abs("Cantidad_Usada" - round("Cantidad_Usada", 6)) < 0.000000001;
UPDATE "Prorrateo_Mensual" SET "Gasto_Extra_Asignado" = round("Gasto_Extra_Asignado", 6)
 WHERE "Gasto_Extra_Asignado" IS NOT NULL
   AND scale("Gasto_Extra_Asignado") > 6
   AND abs("Gasto_Extra_Asignado" - round("Gasto_Extra_Asignado", 6)) < 0.000000001;
UPDATE "Receta_Detalle" SET "Cantidad_Receta" = round("Cantidad_Receta", 6)
 WHERE "Cantidad_Receta" IS NOT NULL
   AND scale("Cantidad_Receta") > 6
   AND abs("Cantidad_Receta" - round("Cantidad_Receta", 6)) < 0.000000001;
UPDATE "Detalle_PI_Materia_Prima" SET "Cantidad_Usada" = round("Cantidad_Usada", 6)
 WHERE "Cantidad_Usada" IS NOT NULL
   AND scale("Cantidad_Usada") > 6
   AND abs("Cantidad_Usada" - round("Cantidad_Usada", 6)) < 0.000000001;
UPDATE "Detalle_Prod_Materia_Prima" SET "Cantidad_Usada" = round("Cantidad_Usada", 6)
 WHERE "Cantidad_Usada" IS NOT NULL
   AND scale("Cantidad_Usada") > 6
   AND abs("Cantidad_Usada" - round("Cantidad_Usada", 6)) < 0.000000001;
UPDATE "Detalle_Venta" SET "Cantidad_Venta" = round("Cantidad_Venta", 6)
 WHERE "Cantidad_Venta" IS NOT NULL
   AND scale("Cantidad_Venta") > 6
   AND abs("Cantidad_Venta" - round("Cantidad_Venta", 6)) < 0.000000001;
UPDATE "Detalle_Venta" SET "Precio_Venta_Real" = round("Precio_Venta_Real", 6)
 WHERE "Precio_Venta_Real" IS NOT NULL
   AND scale("Precio_Venta_Real") > 6
   AND abs("Precio_Venta_Real" - round("Precio_Venta_Real", 6)) < 0.000000001;
UPDATE "Movimiento_Inventario" SET "Cantidad_Movimiento_Inventario" = round("Cantidad_Movimiento_Inventario", 6)
 WHERE "Cantidad_Movimiento_Inventario" IS NOT NULL
   AND scale("Cantidad_Movimiento_Inventario") > 6
   AND abs("Cantidad_Movimiento_Inventario" - round("Cantidad_Movimiento_Inventario", 6)) < 0.000000001;
UPDATE "Registro_Trabajador" SET "Horas_Registro_Trabajador" = round("Horas_Registro_Trabajador", 6)
 WHERE "Horas_Registro_Trabajador" IS NOT NULL
   AND scale("Horas_Registro_Trabajador") > 6
   AND abs("Horas_Registro_Trabajador" - round("Horas_Registro_Trabajador", 6)) < 0.000000001;
UPDATE "Registro_Trabajador" SET "Horas_Restante_Registro_Trabajador" = round("Horas_Restante_Registro_Trabajador", 6)
 WHERE "Horas_Restante_Registro_Trabajador" IS NOT NULL
   AND scale("Horas_Restante_Registro_Trabajador") > 6
   AND abs("Horas_Restante_Registro_Trabajador" - round("Horas_Restante_Registro_Trabajador", 6)) < 0.000000001;
UPDATE "Detalle_PI_Trabajo" SET "Horas_Usadas" = round("Horas_Usadas", 6)
 WHERE "Horas_Usadas" IS NOT NULL
   AND scale("Horas_Usadas") > 6
   AND abs("Horas_Usadas" - round("Horas_Usadas", 6)) < 0.000000001;
UPDATE "Detalle_Prod_Trabajador" SET "Horas_Usadas" = round("Horas_Usadas", 6)
 WHERE "Horas_Usadas" IS NOT NULL
   AND scale("Horas_Usadas") > 6
   AND abs("Horas_Usadas" - round("Horas_Usadas", 6)) < 0.000000001;

COMMIT;

-- ---------------------------------------------------------
-- VERIFICACION (solo lectura, no cambia nada)
--
-- Cuantos valores quedan con basura despues de la limpieza, columna por
-- columna. Tiene que devolver CERO FILAS: si devuelve alguna, quedo un valor
-- al que le sobran decimales y cuya cola es despreciable, o sea uno que este
-- UPDATE deberia haber tocado y no toco.
--
-- Lo que NO se puede usar como verificacion: comparar el saldo de cada cuenta
-- contra la suma de sus movimientos. En esta base no cuadra ni antes ni despues
-- de la migracion, y no por un error: el historico que se migro del Excel no
-- trajo un movimiento por cada cambio de saldo. Esa comparacion daria una
-- diferencia enorme y haria pensar que la limpieza rompio algo.
-- ---------------------------------------------------------
SELECT * FROM (
SELECT 'Balance' AS tabla, 'Total_Efectivo' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Total_Efectivo" IS NOT NULL AND scale("Total_Efectivo") > 2
   AND abs("Total_Efectivo" - round("Total_Efectivo", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Total_Inmuebles' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Total_Inmuebles" IS NOT NULL AND scale("Total_Inmuebles") > 2
   AND abs("Total_Inmuebles" - round("Total_Inmuebles", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Total_Equipos' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Total_Equipos" IS NOT NULL AND scale("Total_Equipos") > 2
   AND abs("Total_Equipos" - round("Total_Equipos", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Total_Otros_Activos' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Total_Otros_Activos" IS NOT NULL AND scale("Total_Otros_Activos") > 2
   AND abs("Total_Otros_Activos" - round("Total_Otros_Activos", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Valor_Stock_Materia_Prima' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Valor_Stock_Materia_Prima" IS NOT NULL AND scale("Valor_Stock_Materia_Prima") > 2
   AND abs("Valor_Stock_Materia_Prima" - round("Valor_Stock_Materia_Prima", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Valor_Stock_Producto_Terminado' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Valor_Stock_Producto_Terminado" IS NOT NULL AND scale("Valor_Stock_Producto_Terminado") > 2
   AND abs("Valor_Stock_Producto_Terminado" - round("Valor_Stock_Producto_Terminado", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Total_Deudas' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Total_Deudas" IS NOT NULL AND scale("Total_Deudas") > 2
   AND abs("Total_Deudas" - round("Total_Deudas", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Ventas_Semana' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Ventas_Semana" IS NOT NULL AND scale("Ventas_Semana") > 2
   AND abs("Ventas_Semana" - round("Ventas_Semana", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Compras_Semana' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Compras_Semana" IS NOT NULL AND scale("Compras_Semana") > 2
   AND abs("Compras_Semana" - round("Compras_Semana", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Gastos_Semana' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Gastos_Semana" IS NOT NULL AND scale("Gastos_Semana") > 2
   AND abs("Gastos_Semana" - round("Gastos_Semana", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Pagos_Semana' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Pagos_Semana" IS NOT NULL AND scale("Pagos_Semana") > 2
   AND abs("Pagos_Semana" - round("Pagos_Semana", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Servicios_Semana' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Servicios_Semana" IS NOT NULL AND scale("Servicios_Semana") > 2
   AND abs("Servicios_Semana" - round("Servicios_Semana", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Escenario_A' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Escenario_A" IS NOT NULL AND scale("Escenario_A") > 2
   AND abs("Escenario_A" - round("Escenario_A", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Escenario_B' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Escenario_B" IS NOT NULL AND scale("Escenario_B") > 2
   AND abs("Escenario_B" - round("Escenario_B", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Escenario_C' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Escenario_C" IS NOT NULL AND scale("Escenario_C") > 2
   AND abs("Escenario_C" - round("Escenario_C", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Patrimonio' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Patrimonio" IS NOT NULL AND scale("Patrimonio") > 2
   AND abs("Patrimonio" - round("Patrimonio", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Valor_Stock_Intermedio' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Valor_Stock_Intermedio" IS NOT NULL AND scale("Valor_Stock_Intermedio") > 2
   AND abs("Valor_Stock_Intermedio" - round("Valor_Stock_Intermedio", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Valor_Horas_Standby' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Valor_Horas_Standby" IS NOT NULL AND scale("Valor_Horas_Standby") > 2
   AND abs("Valor_Horas_Standby" - round("Valor_Horas_Standby", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Valor_Stock_Producto_Terminado_Conservador' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Valor_Stock_Producto_Terminado_Conservador" IS NOT NULL AND scale("Valor_Stock_Producto_Terminado_Conservador") > 2
   AND abs("Valor_Stock_Producto_Terminado_Conservador" - round("Valor_Stock_Producto_Terminado_Conservador", 2)) < 0.000001
UNION ALL
SELECT 'Balance' AS tabla, 'Valor_Utensilios_Sin_Absorber' AS columna, count(*) AS quedan
  FROM "Balance" WHERE "Valor_Utensilios_Sin_Absorber" IS NOT NULL AND scale("Valor_Utensilios_Sin_Absorber") > 2
   AND abs("Valor_Utensilios_Sin_Absorber" - round("Valor_Utensilios_Sin_Absorber", 2)) < 0.000001
UNION ALL
SELECT 'Cuenta' AS tabla, 'Saldo_Actual_Cuenta' AS columna, count(*) AS quedan
  FROM "Cuenta" WHERE "Saldo_Actual_Cuenta" IS NOT NULL AND scale("Saldo_Actual_Cuenta") > 2
   AND abs("Saldo_Actual_Cuenta" - round("Saldo_Actual_Cuenta", 2)) < 0.000001
UNION ALL
SELECT 'Gasto_Extra' AS tabla, 'Precio_Mensual_Gasto_Extra' AS columna, count(*) AS quedan
  FROM "Gasto_Extra" WHERE "Precio_Mensual_Gasto_Extra" IS NOT NULL AND scale("Precio_Mensual_Gasto_Extra") > 2
   AND abs("Precio_Mensual_Gasto_Extra" - round("Precio_Mensual_Gasto_Extra", 2)) < 0.000001
UNION ALL
SELECT 'Item_Absorcion' AS tabla, 'Costo_Item_Absorcion' AS columna, count(*) AS quedan
  FROM "Item_Absorcion" WHERE "Costo_Item_Absorcion" IS NOT NULL AND scale("Costo_Item_Absorcion") > 2
   AND abs("Costo_Item_Absorcion" - round("Costo_Item_Absorcion", 2)) < 0.000001
UNION ALL
SELECT 'Producto_Terminado' AS tabla, 'Precio_Venta_Recomendado_Producto_Terminado' AS columna, count(*) AS quedan
  FROM "Producto_Terminado" WHERE "Precio_Venta_Recomendado_Producto_Terminado" IS NOT NULL AND scale("Precio_Venta_Recomendado_Producto_Terminado") > 2
   AND abs("Precio_Venta_Recomendado_Producto_Terminado" - round("Precio_Venta_Recomendado_Producto_Terminado", 2)) < 0.000001
UNION ALL
SELECT 'Trabajador' AS tabla, 'Pago_Trabajador' AS columna, count(*) AS quedan
  FROM "Trabajador" WHERE "Pago_Trabajador" IS NOT NULL AND scale("Pago_Trabajador") > 2
   AND abs("Pago_Trabajador" - round("Pago_Trabajador", 2)) < 0.000001
UNION ALL
SELECT 'Activo' AS tabla, 'Valor_Activo' AS columna, count(*) AS quedan
  FROM "Activo" WHERE "Valor_Activo" IS NOT NULL AND scale("Valor_Activo") > 2
   AND abs("Valor_Activo" - round("Valor_Activo", 2)) < 0.000001
UNION ALL
SELECT 'Balance_Detalle' AS tabla, 'Valor_Balance_Detalle' AS columna, count(*) AS quedan
  FROM "Balance_Detalle" WHERE "Valor_Balance_Detalle" IS NOT NULL AND scale("Valor_Balance_Detalle") > 2
   AND abs("Valor_Balance_Detalle" - round("Valor_Balance_Detalle", 2)) < 0.000001
UNION ALL
SELECT 'Deuda' AS tabla, 'Saldo_Actual_Deuda' AS columna, count(*) AS quedan
  FROM "Deuda" WHERE "Saldo_Actual_Deuda" IS NOT NULL AND scale("Saldo_Actual_Deuda") > 2
   AND abs("Saldo_Actual_Deuda" - round("Saldo_Actual_Deuda", 2)) < 0.000001
UNION ALL
SELECT 'Movimiento' AS tabla, 'Monto_Movimiento' AS columna, count(*) AS quedan
  FROM "Movimiento" WHERE "Monto_Movimiento" IS NOT NULL AND scale("Monto_Movimiento") > 2
   AND abs("Monto_Movimiento" - round("Monto_Movimiento", 2)) < 0.000001
UNION ALL
SELECT 'Absorcion_Produccion' AS tabla, 'Monto_Absorbido' AS columna, count(*) AS quedan
  FROM "Absorcion_Produccion" WHERE "Monto_Absorbido" IS NOT NULL AND scale("Monto_Absorbido") > 2
   AND abs("Monto_Absorbido" - round("Monto_Absorbido", 2)) < 0.000001
UNION ALL
SELECT 'Compra' AS tabla, 'Precio_Compra' AS columna, count(*) AS quedan
  FROM "Compra" WHERE "Precio_Compra" IS NOT NULL AND scale("Precio_Compra") > 2
   AND abs("Precio_Compra" - round("Precio_Compra", 2)) < 0.000001
UNION ALL
SELECT 'Gasto_Cierre_Produccion' AS tabla, 'Monto_Asignado' AS columna, count(*) AS quedan
  FROM "Gasto_Cierre_Produccion" WHERE "Monto_Asignado" IS NOT NULL AND scale("Monto_Asignado") > 2
   AND abs("Monto_Asignado" - round("Monto_Asignado", 2)) < 0.000001
UNION ALL
SELECT 'Gasto_Extra_Mes' AS tabla, 'Monto_Gasto_Extra_Mes' AS columna, count(*) AS quedan
  FROM "Gasto_Extra_Mes" WHERE "Monto_Gasto_Extra_Mes" IS NOT NULL AND scale("Monto_Gasto_Extra_Mes") > 2
   AND abs("Monto_Gasto_Extra_Mes" - round("Monto_Gasto_Extra_Mes", 2)) < 0.000001
UNION ALL
SELECT 'Movimiento_Deuda' AS tabla, 'Monto_Movimiento_Deuda' AS columna, count(*) AS quedan
  FROM "Movimiento_Deuda" WHERE "Monto_Movimiento_Deuda" IS NOT NULL AND scale("Monto_Movimiento_Deuda") > 2
   AND abs("Monto_Movimiento_Deuda" - round("Monto_Movimiento_Deuda", 2)) < 0.000001
UNION ALL
SELECT 'Pago_Trabajador' AS tabla, 'Monto_Sugerido_Pago' AS columna, count(*) AS quedan
  FROM "Pago_Trabajador" WHERE "Monto_Sugerido_Pago" IS NOT NULL AND scale("Monto_Sugerido_Pago") > 2
   AND abs("Monto_Sugerido_Pago" - round("Monto_Sugerido_Pago", 2)) < 0.000001
UNION ALL
SELECT 'Pago_Trabajador' AS tabla, 'Monto_Real_Pago' AS columna, count(*) AS quedan
  FROM "Pago_Trabajador" WHERE "Monto_Real_Pago" IS NOT NULL AND scale("Monto_Real_Pago") > 2
   AND abs("Monto_Real_Pago" - round("Monto_Real_Pago", 2)) < 0.000001
UNION ALL
SELECT 'Venta' AS tabla, 'Taxi_Venta' AS columna, count(*) AS quedan
  FROM "Venta" WHERE "Taxi_Venta" IS NOT NULL AND scale("Taxi_Venta") > 2
   AND abs("Taxi_Venta" - round("Taxi_Venta", 2)) < 0.000001
UNION ALL
SELECT 'Item_Absorcion' AS tabla, 'Botellas_Estimadas_Item_Absorcion' AS columna, count(*) AS quedan
  FROM "Item_Absorcion" WHERE "Botellas_Estimadas_Item_Absorcion" IS NOT NULL AND scale("Botellas_Estimadas_Item_Absorcion") > 6
   AND abs("Botellas_Estimadas_Item_Absorcion" - round("Botellas_Estimadas_Item_Absorcion", 6)) < 0.000000001
UNION ALL
SELECT 'Item_Absorcion' AS tabla, 'Botellas_Restantes_Item_Absorcion' AS columna, count(*) AS quedan
  FROM "Item_Absorcion" WHERE "Botellas_Restantes_Item_Absorcion" IS NOT NULL AND scale("Botellas_Restantes_Item_Absorcion") > 6
   AND abs("Botellas_Restantes_Item_Absorcion" - round("Botellas_Restantes_Item_Absorcion", 6)) < 0.000000001
UNION ALL
SELECT 'Producto_Intermedio' AS tabla, 'Litros_Botella_Final' AS columna, count(*) AS quedan
  FROM "Producto_Intermedio" WHERE "Litros_Botella_Final" IS NOT NULL AND scale("Litros_Botella_Final") > 6
   AND abs("Litros_Botella_Final" - round("Litros_Botella_Final", 6)) < 0.000000001
UNION ALL
SELECT 'Trabajador' AS tabla, 'Horas_Base_Trabajador' AS columna, count(*) AS quedan
  FROM "Trabajador" WHERE "Horas_Base_Trabajador" IS NOT NULL AND scale("Horas_Base_Trabajador") > 6
   AND abs("Horas_Base_Trabajador" - round("Horas_Base_Trabajador", 6)) < 0.000000001
UNION ALL
SELECT 'Balance_Detalle' AS tabla, 'Cantidad_Balance_Detalle' AS columna, count(*) AS quedan
  FROM "Balance_Detalle" WHERE "Cantidad_Balance_Detalle" IS NOT NULL AND scale("Cantidad_Balance_Detalle") > 6
   AND abs("Cantidad_Balance_Detalle" - round("Cantidad_Balance_Detalle", 6)) < 0.000000001
UNION ALL
SELECT 'Horas_Producto_Mes' AS tabla, 'Horas_Producto_Mes' AS columna, count(*) AS quedan
  FROM "Horas_Producto_Mes" WHERE "Horas_Producto_Mes" IS NOT NULL AND scale("Horas_Producto_Mes") > 6
   AND abs("Horas_Producto_Mes" - round("Horas_Producto_Mes", 6)) < 0.000000001
UNION ALL
SELECT 'Produccion' AS tabla, 'Cantidad_Producida_Produccion' AS columna, count(*) AS quedan
  FROM "Produccion" WHERE "Cantidad_Producida_Produccion" IS NOT NULL AND scale("Cantidad_Producida_Produccion") > 6
   AND abs("Cantidad_Producida_Produccion" - round("Cantidad_Producida_Produccion", 6)) < 0.000000001
UNION ALL
SELECT 'Produccion' AS tabla, 'Precio_Unitario_Producto_Terminado' AS columna, count(*) AS quedan
  FROM "Produccion" WHERE "Precio_Unitario_Producto_Terminado" IS NOT NULL AND scale("Precio_Unitario_Producto_Terminado") > 6
   AND abs("Precio_Unitario_Producto_Terminado" - round("Precio_Unitario_Producto_Terminado", 6)) < 0.000000001
UNION ALL
SELECT 'Produccion' AS tabla, 'Cantidad_Restante_Produccion' AS columna, count(*) AS quedan
  FROM "Produccion" WHERE "Cantidad_Restante_Produccion" IS NOT NULL AND scale("Cantidad_Restante_Produccion") > 6
   AND abs("Cantidad_Restante_Produccion" - round("Cantidad_Restante_Produccion", 6)) < 0.000000001
UNION ALL
SELECT 'Produccion' AS tabla, 'Horas_Acumuladas' AS columna, count(*) AS quedan
  FROM "Produccion" WHERE "Horas_Acumuladas" IS NOT NULL AND scale("Horas_Acumuladas") > 6
   AND abs("Horas_Acumuladas" - round("Horas_Acumuladas", 6)) < 0.000000001
UNION ALL
SELECT 'Produccion_Intermedio' AS tabla, 'Cantidad_Producida' AS columna, count(*) AS quedan
  FROM "Produccion_Intermedio" WHERE "Cantidad_Producida" IS NOT NULL AND scale("Cantidad_Producida") > 6
   AND abs("Cantidad_Producida" - round("Cantidad_Producida", 6)) < 0.000000001
UNION ALL
SELECT 'Produccion_Intermedio' AS tabla, 'Cantidad_Restante_Producida' AS columna, count(*) AS quedan
  FROM "Produccion_Intermedio" WHERE "Cantidad_Restante_Producida" IS NOT NULL AND scale("Cantidad_Restante_Producida") > 6
   AND abs("Cantidad_Restante_Producida" - round("Cantidad_Restante_Producida", 6)) < 0.000000001
UNION ALL
SELECT 'Produccion_Intermedio' AS tabla, 'Costo_Unitario_Produccion_Intermedio' AS columna, count(*) AS quedan
  FROM "Produccion_Intermedio" WHERE "Costo_Unitario_Produccion_Intermedio" IS NOT NULL AND scale("Costo_Unitario_Produccion_Intermedio") > 6
   AND abs("Costo_Unitario_Produccion_Intermedio" - round("Costo_Unitario_Produccion_Intermedio", 6)) < 0.000000001
UNION ALL
SELECT 'Produccion_Intermedio' AS tabla, 'Horas_Acumuladas' AS columna, count(*) AS quedan
  FROM "Produccion_Intermedio" WHERE "Horas_Acumuladas" IS NOT NULL AND scale("Horas_Acumuladas") > 6
   AND abs("Horas_Acumuladas" - round("Horas_Acumuladas", 6)) < 0.000000001
UNION ALL
SELECT 'Receta' AS tabla, 'Rendimiento_Receta' AS columna, count(*) AS quedan
  FROM "Receta" WHERE "Rendimiento_Receta" IS NOT NULL AND scale("Rendimiento_Receta") > 6
   AND abs("Rendimiento_Receta" - round("Rendimiento_Receta", 6)) < 0.000000001
UNION ALL
SELECT 'Absorcion_Produccion' AS tabla, 'Botellas_Absorbidas' AS columna, count(*) AS quedan
  FROM "Absorcion_Produccion" WHERE "Botellas_Absorbidas" IS NOT NULL AND scale("Botellas_Absorbidas") > 6
   AND abs("Botellas_Absorbidas" - round("Botellas_Absorbidas", 6)) < 0.000000001
UNION ALL
SELECT 'Compra' AS tabla, 'Cantidad_Compra' AS columna, count(*) AS quedan
  FROM "Compra" WHERE "Cantidad_Compra" IS NOT NULL AND scale("Cantidad_Compra") > 6
   AND abs("Cantidad_Compra" - round("Cantidad_Compra", 6)) < 0.000000001
UNION ALL
SELECT 'Compra' AS tabla, 'Cantidad_Restante_Compra' AS columna, count(*) AS quedan
  FROM "Compra" WHERE "Cantidad_Restante_Compra" IS NOT NULL AND scale("Cantidad_Restante_Compra") > 6
   AND abs("Cantidad_Restante_Compra" - round("Cantidad_Restante_Compra", 6)) < 0.000000001
UNION ALL
SELECT 'Detalle_PI_Intermedio' AS tabla, 'Cantidad_Usada' AS columna, count(*) AS quedan
  FROM "Detalle_PI_Intermedio" WHERE "Cantidad_Usada" IS NOT NULL AND scale("Cantidad_Usada") > 6
   AND abs("Cantidad_Usada" - round("Cantidad_Usada", 6)) < 0.000000001
UNION ALL
SELECT 'Detalle_Prod_Intermedio' AS tabla, 'Cantidad_Usada' AS columna, count(*) AS quedan
  FROM "Detalle_Prod_Intermedio" WHERE "Cantidad_Usada" IS NOT NULL AND scale("Cantidad_Usada") > 6
   AND abs("Cantidad_Usada" - round("Cantidad_Usada", 6)) < 0.000000001
UNION ALL
SELECT 'Prorrateo_Mensual' AS tabla, 'Gasto_Extra_Asignado' AS columna, count(*) AS quedan
  FROM "Prorrateo_Mensual" WHERE "Gasto_Extra_Asignado" IS NOT NULL AND scale("Gasto_Extra_Asignado") > 6
   AND abs("Gasto_Extra_Asignado" - round("Gasto_Extra_Asignado", 6)) < 0.000000001
UNION ALL
SELECT 'Receta_Detalle' AS tabla, 'Cantidad_Receta' AS columna, count(*) AS quedan
  FROM "Receta_Detalle" WHERE "Cantidad_Receta" IS NOT NULL AND scale("Cantidad_Receta") > 6
   AND abs("Cantidad_Receta" - round("Cantidad_Receta", 6)) < 0.000000001
UNION ALL
SELECT 'Detalle_PI_Materia_Prima' AS tabla, 'Cantidad_Usada' AS columna, count(*) AS quedan
  FROM "Detalle_PI_Materia_Prima" WHERE "Cantidad_Usada" IS NOT NULL AND scale("Cantidad_Usada") > 6
   AND abs("Cantidad_Usada" - round("Cantidad_Usada", 6)) < 0.000000001
UNION ALL
SELECT 'Detalle_Prod_Materia_Prima' AS tabla, 'Cantidad_Usada' AS columna, count(*) AS quedan
  FROM "Detalle_Prod_Materia_Prima" WHERE "Cantidad_Usada" IS NOT NULL AND scale("Cantidad_Usada") > 6
   AND abs("Cantidad_Usada" - round("Cantidad_Usada", 6)) < 0.000000001
UNION ALL
SELECT 'Detalle_Venta' AS tabla, 'Cantidad_Venta' AS columna, count(*) AS quedan
  FROM "Detalle_Venta" WHERE "Cantidad_Venta" IS NOT NULL AND scale("Cantidad_Venta") > 6
   AND abs("Cantidad_Venta" - round("Cantidad_Venta", 6)) < 0.000000001
UNION ALL
SELECT 'Detalle_Venta' AS tabla, 'Precio_Venta_Real' AS columna, count(*) AS quedan
  FROM "Detalle_Venta" WHERE "Precio_Venta_Real" IS NOT NULL AND scale("Precio_Venta_Real") > 6
   AND abs("Precio_Venta_Real" - round("Precio_Venta_Real", 6)) < 0.000000001
UNION ALL
SELECT 'Movimiento_Inventario' AS tabla, 'Cantidad_Movimiento_Inventario' AS columna, count(*) AS quedan
  FROM "Movimiento_Inventario" WHERE "Cantidad_Movimiento_Inventario" IS NOT NULL AND scale("Cantidad_Movimiento_Inventario") > 6
   AND abs("Cantidad_Movimiento_Inventario" - round("Cantidad_Movimiento_Inventario", 6)) < 0.000000001
UNION ALL
SELECT 'Registro_Trabajador' AS tabla, 'Horas_Registro_Trabajador' AS columna, count(*) AS quedan
  FROM "Registro_Trabajador" WHERE "Horas_Registro_Trabajador" IS NOT NULL AND scale("Horas_Registro_Trabajador") > 6
   AND abs("Horas_Registro_Trabajador" - round("Horas_Registro_Trabajador", 6)) < 0.000000001
UNION ALL
SELECT 'Registro_Trabajador' AS tabla, 'Horas_Restante_Registro_Trabajador' AS columna, count(*) AS quedan
  FROM "Registro_Trabajador" WHERE "Horas_Restante_Registro_Trabajador" IS NOT NULL AND scale("Horas_Restante_Registro_Trabajador") > 6
   AND abs("Horas_Restante_Registro_Trabajador" - round("Horas_Restante_Registro_Trabajador", 6)) < 0.000000001
UNION ALL
SELECT 'Detalle_PI_Trabajo' AS tabla, 'Horas_Usadas' AS columna, count(*) AS quedan
  FROM "Detalle_PI_Trabajo" WHERE "Horas_Usadas" IS NOT NULL AND scale("Horas_Usadas") > 6
   AND abs("Horas_Usadas" - round("Horas_Usadas", 6)) < 0.000000001
UNION ALL
SELECT 'Detalle_Prod_Trabajador' AS tabla, 'Horas_Usadas' AS columna, count(*) AS quedan
  FROM "Detalle_Prod_Trabajador" WHERE "Horas_Usadas" IS NOT NULL AND scale("Horas_Usadas") > 6
   AND abs("Horas_Usadas" - round("Horas_Usadas", 6)) < 0.000000001
) r WHERE quedan > 0 ORDER BY quedan DESC;
