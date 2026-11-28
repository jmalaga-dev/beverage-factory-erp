-- =========================================================
-- MIGRACION 034: revision de compras con precio sospechoso (mejora 5.2)
--
-- Hay compras del historico migrado cuyo precio unitario esta varias veces
-- por encima o por debajo del resto de esa materia prima: una cantidad o un
-- precio mal tipeado en el Excel. Corregirlas hacia atras cambiaria costos de
-- producciones ya cerradas (su lote ya se consumio), asi que la compra NO se
-- edita: se le anota una revision al costado.
--
--   DUDOSA   = dato de carga erroneo. La compra sigue intacta (stock, dinero
--              y costos no cambian), pero sale de las estadisticas de precio:
--              simulacion, comparacion de proveedores, precio sugerido y la
--              mediana del propio detector.
--   CORRECTA = se miro y el precio es real (ej. una oferta). Sigue contando
--              en las estadisticas y deja de aparecer como pendiente.
--
-- Tabla aparte y no columnas en Compra: la revision es una opinion sobre la
-- compra, no parte de ella, y Compra queda igual que siempre. Una fila por
-- compra a lo sumo (Id_Compra es la llave). Sin fila = sin revisar.
-- =========================================================

BEGIN;

CREATE TABLE "Revision_Precio_Compra" (
  "Id_Compra" integer PRIMARY KEY,
  "Estado_Revision" varchar NOT NULL,
  "Nota_Revision" varchar,
  "Fecha_Revision" date NOT NULL DEFAULT CURRENT_DATE,
  FOREIGN KEY ("Id_Compra") REFERENCES "Compra" ("Id_Compra"),
  CHECK ("Estado_Revision" IN ('DUDOSA', 'CORRECTA'))
);

COMMIT;
