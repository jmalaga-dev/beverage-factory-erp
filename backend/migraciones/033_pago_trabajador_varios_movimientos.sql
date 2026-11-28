-- =========================================================
-- MIGRACION 033: un pago a trabajador puede salir de VARIAS cuentas (mejora 2C)
--
-- Hasta ahora Pago_Trabajador enlazaba UN solo Id_Movimiento. Para pagar por
-- prioridad de cuentas (Fabrica -> Casa, como ya hacen compras y gastos), el
-- pago que cruza el limite de la primera billetera se parte en dos SALIDA.
-- Con una sola columna, la segunda SALIDA quedaba suelta: el balance, el
-- historial de gastos y Power BI definen "gasto" POR DESCARTE (toda SALIDA
-- que no sea compra, pago ni servicio), asi que esa mitad se contaba como
-- gasto ademas de como pago.
--
-- Se reemplaza la columna por una tabla puente: una fila por movimiento del
-- pago. El Id_Movimiento es la llave primaria, asi que un movimiento
-- pertenece a lo sumo a un pago. Un pago de una sola cuenta tiene una fila,
-- uno partido tiene dos, y los migrados del Excel (Id_Movimiento NULL, ver
-- 022) no tienen ninguna -- igual que antes, no restan nada de las cuentas.
--
-- La columna vieja se elimina en vez de convivir con la tabla: dos lugares
-- para el mismo dato terminan desincronizandose.
-- =========================================================

BEGIN;

CREATE TABLE "Pago_Trabajador_Movimiento" (
  "Id_Movimiento" integer PRIMARY KEY,
  "Id_Pago_Trabajador" integer NOT NULL,
  FOREIGN KEY ("Id_Movimiento") REFERENCES "Movimiento" ("Id_Movimiento"),
  FOREIGN KEY ("Id_Pago_Trabajador") REFERENCES "Pago_Trabajador" ("Id_Pago_Trabajador")
);

CREATE INDEX ON "Pago_Trabajador_Movimiento" ("Id_Pago_Trabajador");

-- Los enlaces que ya existen pasan tal cual (un pago, un movimiento).
INSERT INTO "Pago_Trabajador_Movimiento" ("Id_Movimiento", "Id_Pago_Trabajador")
SELECT "Id_Movimiento", "Id_Pago_Trabajador"
  FROM "Pago_Trabajador"
 WHERE "Id_Movimiento" IS NOT NULL;

ALTER TABLE "Pago_Trabajador" DROP COLUMN "Id_Movimiento";

COMMIT;
