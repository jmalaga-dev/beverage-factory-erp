# Decisiones de diseño — Fábrica V2 (MVP)

Este documento registra las decisiones de diseño y arquitectura del MVP: qué se
construyó y por qué. Las mejoras y funcionalidades pospuestas para versiones
futuras están en un documento aparte: `MEJORAS_FUTURAS.md`.

---

## 1. STACK Y ARQUITECTURA

- **Base de datos:** PostgreSQL. Elegido sobre Access por escalabilidad,
  integridad referencial y valor profesional.
- **Backend:** Python con SQLAlchemy (ORM) + FastAPI (API REST).
- **Frontend:** React con Vite (JavaScript, no TypeScript, para el MVP).
- **Reportería (futuro):** Power BI conectado a PostgreSQL.
- Arquitectura por capas: Frontend (React) → API (FastAPI) → Servicios (lógica de
  negocio) → Base de datos. Los servicios son el corazón estable; hoy los llaman
  los endpoints, y son reutilizables entre distintos clientes (web, móvil, BI).
- **Rutas por dominio:** los endpoints se organizan en `app/rutas/` (un router
  por área: clientes, compras, ventas, etc.), espejando `app/servicios/`;
  `main.py` solo los ensambla. Mismo principio de capas aplicado a la API:
  fácil de navegar y sin endpoints duplicados.
- **Acceso centralizado al backend en el frontend:** el frontend solo llama a
  la API a través de `src/api.js` (URL base única + helpers `apiGet`/
  `apiPost`/`apiPatch` con manejo de errores). Evita repetir la URL y el
  parseo de errores en cada pantalla; si cambia el puerto o el dominio al
  desplegar, se edita un solo lugar.
- **Editar, deshabilitar y borrar en catálogos (mejora 6.1):** los 9
  catálogos que solo tenían POST/GET ganaron el juego completo. Tres reglas,
  cada una derivada de un principio ya existente:
  - **Editar es seguro y sin guardrail.** Como las relaciones son por Id (no
    por texto), renombrar un catálogo no corrompe el historial que lo
    referencia. Editar la tarifa de un trabajador solo afecta producciones
    futuras (el costo de las hechas quedó congelado, Camino 1). Excepción: el
    `Saldo_Actual_Cuenta` no se edita a mano — se deriva de los movimientos
    (libro de movimientos único); de Cuenta solo se edita el nombre y el rol.
    Por el mismo principio, crear una Cuenta (mejora 10.10) siempre la deja en
    saldo 0 — el saldo real se carga aparte con *Transferencias > Ingreso
    externo*, nunca como valor inicial del alta. FABRICA y CASA son roles
    únicos: crear una segunda cuenta habilitada con ese rol se bloquea (mismo
    requisito que ya exigía `cuenta_unica_de_rol` para el reparto).
  - **Deshabilitar en vez de borrar.** Se extendió el `Habilitado_*` de
    Trabajador (6.5) a los otros 8 catálogos (migración 008). Un item
    deshabilitado desaparece de los desplegables de operaciones nuevas pero
    sigue existiendo; su historial queda intacto. El frontend filtra por
    `habilitado` en el punto del desplegable (no en el estado global), para
    que las tablas de historial sigan resolviendo el nombre de un item
    deshabilitado. Único que muestra deshabilitados a propósito: el
    desplegable de trabajadores en Pagos (para cerrar cuentas pendientes, ya
    decidido en 6.5).
  - **Borrar solo si no hay historial.** El DELETE es un borrado real y se
    permite únicamente si nada referencia al item (`en_uso == false`, que
    cada GET calcula recorriendo las FK que lo apuntan); si tiene historial,
    se bloquea con 400 y se sugiere deshabilitar. Mismo guardrail "intacta"
    de jornadas (3.4), generalizado. Así se respeta la inmutabilidad del
    histórico.

  El primer PATCH de la API (`/trabajadores/{id}/habilitado`) inauguró el
  criterio de "un endpoint por campo/acción" en vez de un PUT de objeto
  completo; 6.1 lo mantiene: por entidad hay un PATCH de edición de campos
  descriptivos, un PATCH `.../habilitado` y un DELETE, no un PUT genérico.
- **Constantes de negocio centralizadas:** valores ajustables como
  `UMBRAL_STOCK_MINIMO` viven en `app/config.py`, no repartidos por el
  código, para poder ajustarlos en un solo lugar sin buscar cada uso.
- Migración desde una herramienta previa en Excel/VBA que se volvió lenta e
  inescalable por mezclar frontend, lógica y datos en hojas de cálculo.

---

## 2. DISEÑO DE BASE DE DATOS

Principios aplicados en las 31 tablas:

- **Trazabilidad por lote** en toda la cadena: compra → producto intermedio →
  producto terminado → venta. Permite rastrear qué se produjo y vendió con cada
  lote de insumo (clave en alimentos/bebidas).
- **Libro de movimientos único** para el flujo de caja: los saldos se derivan de
  los movimientos registrados, no se guardan sueltos. Garantiza consistencia y
  auditabilidad (como funciona un banco).
- **Inmutabilidad del histórico:** mermas, ajustes, devoluciones y reprocesos se
  registran como eventos nuevos, nunca se borra ni sobrescribe.
- **Deshabilitar en vez de borrar:** los catálogos que ya tienen historial
  encima (ej. `Trabajador`, con jornadas y pagos vinculados) no se borran —
  se marcan `Habilitado_*` en `false`. Extiende el mismo principio de
  inmutabilidad: nunca se pierde a quién le pagaste o qué produjo, solo deja
  de ofrecerse para trabajo nuevo.
- **Sin datos duplicados:** los datos derivados (totales, márgenes) se calculan
  vía JOIN o al vuelo, no se almacenan.
- **Eventos vs. stock — qué se recalcula y qué se congela:** los movimientos
  con fecha (compras, ventas, pagos, gastos) son inmutables una vez ocurridos,
  así que sus totales por período se calculan siempre al vuelo con una query
  (nunca se guardan aparte, excepto dentro de una foto de Balance). El stock,
  en cambio, cambia con el tiempo — se vende, se consume — así que su
  composición en un momento dado solo se puede conocer si se congela en ese
  momento (ver Balance y Balance_Detalle_Producto); después ya no se puede
  reconstruir con una query.
- **Relaciones por Id**, no por código.
- **Tipos `numeric`** para cantidades y dinero (precisión exacta; evita el error
  de punto flotante como el 1.4e-17). SQLAlchemy los maneja como `Decimal`.
- **Celulares como varchar** (texto), no número.
- Códigos QR se generan en el backend cuando se necesiten, no se guardan en BD.

---

## 3. COSTEO

### 3.1 Materia prima — Filosofía B (costo real del lote)
El costo de la materia prima se toma al **precio real del lote** de compra
(`Precio_Compra / Cantidad_Compra`). Si se corrige un lote, se recalcula, porque
el dato es directo y conocido al producir.

### 3.2 Trabajo — tarifa pactada al producir (Camino 1)
El costo del trabajo en una producción se calcula con la **tarifa pactada** del
trabajador, no con el pago real semanal.

**Tarifa/hora derivada del sueldo (mejora: pago semanal).** El sueldo NO se
carga como Bs/hora sino como **sueldo del periodo** (`Pago_Trabajador` = sueldo
semanal) sobre las **horas de ese periodo** (`Horas_Base_Trabajador` = horas por
semana). La tarifa/hora es `Pago_Trabajador / Horas_Base_Trabajador`: ej. un
sueldo semanal S por H horas → S/H por hora, y 8 h valen (S/H)×8 (no S×8). El motivo: el usuario
piensa el pago en términos semanales, no por hora, y calcular la tarifa a mano
era fuente de errores. Toda la app deriva la tarifa por un único helper,
`servicios/trabajadores.tarifa_hora(trabajador)`, para que ningún cálculo
(pago sugerido, costo de producción, valorización de horas standby en balance)
use el sueldo semanal como si fuera Bs/hora. Si no hay horas base cargadas, el
helper devuelve 0 (no inventa costo); por eso el catálogo obliga a cargar las
horas por semana.

Razones:
- La tarifa pactada existe y es conocida al momento de producir.
- El pago real ocurre después (semanalmente) y puede diferir.
- Da un costo unitario inmediato y completo al producir, sin esperar al pago.
- Las diferencias entre estimado y real se tratan como ajuste a nivel de flujo de
  caja general, NO se reparten producto por producto.

Consecuencia: el costo de producción es un estimado estable, suficiente para
decidir rentabilidad entre productos, que es el objetivo principal.

(El recálculo fiel — "Camino 2" — está documentado en MEJORAS_FUTURAS.md.)

### 3.3 Costeo en cadena
El costo se propaga a lo largo de la cadena: un producto intermedio guarda su
`Costo_Unitario`, y cuando otro intermedio o un terminado lo consume, hereda ese
costo (cantidad × costo unitario). Así el costo del terminado refleja todos sus
insumos: materia prima (precio de lote) + trabajo (tarifa pactada) + intermedios
(su costo unitario).

### 3.4 Valoración de stock — promedio ponderado
Cuando hay varios lotes del mismo producto con distinto costo, el stock
consolidado se valora con **promedio ponderado** (suma de cantidad×costo de cada
lote, dividido entre el total). Refleja el costo real mezclado, no un promedio
simple.

### 3.5 Umbral de stock mínimo
Un lote con menos de `UMBRAL_STOCK_MINIMO` (0.0001, en `app/config.py`) se
considera agotado: deja de listarse como disponible y de contar en el
balance, aunque la fila siga con su resto positivo en la BD. No es basura de
punto flotante (`Decimal` ya la evita) sino un remanente real demasiado chico
para usarse. Limpiar esas filas de verdad (con una merma automática) queda
pendiente, ver 3.5 en MEJORAS_FUTURAS.md.

### 3.6 Patrimonio contable — costo o mercado, el menor (mejora 4.3)
`Patrimonio` en `Balance` era un alias de Escenario A (efectivo + stocks
valorizados + activos fijos - deudas), y ahí el stock de producto terminado
se valoraba a `Precio_Venta_Recomendado_Producto_Terminado`, es decir,
reconociendo la ganancia de lo que todavía no se vendió — correcto para una
vista de liquidez ("cuánto tendría si liquido hoy"), pero no para un
patrimonio contable.

Se separaron los dos conceptos: los Escenarios A/B/C siguen siendo la vista
de liquidez sin cambios; Patrimonio ahora valoriza el producto terminado al
**menor entre costo de producción y precio de venta** (criterio "costo o
mercado, el menor"), usando el costo real que ya guarda cada lote
(`Produccion.Precio_Unitario_Producto_Terminado`, pese al nombre es el costo
unitario de producción, no un precio de venta). Migración 007 agrega
`Valor_Stock_Producto_Terminado_Conservador` a `Balance` para que la foto
histórica deje ver por qué Patrimonio difiere de Escenario A (mismo
principio de transparencia que 4.2 con Inmuebles/Equipos/Otros). Como el
histórico es inmutable, las fotos tomadas antes de esta mejora conservan su
Patrimonio calculado con la fórmula vieja.

### 3.7 Comparar dos fotos de balance del pasado (mejora 4.4)
La pantalla de Balance ya compara "estado actual (en vivo) vs. última foto
guardada" — siempre contra el *ahora*, y solo contra la foto más reciente. Como
las fotos son inmutables y se acumulan, faltaba poder comparar **dos cierres del
pasado** entre sí (p. ej. junio vs. julio) para ver la evolución. No requirió
migración: la foto ya guarda todo lo comparable. Solo se expuso el histórico
(`GET /balances`, todas las fotos serializadas) y se compara en el cliente. Para
no duplicar la forma de los datos, la lógica que arma el dict de una foto se
extrajo a `serializar_balance()` y la reusan la última foto y el listado. La
comparativa vive en pantalla aparte (`Comparar cierres`) a propósito: mezclar
"vs. ahora" con "cierre vs. cierre" confunde qué se está mirando. Las fotos se
identifican por `#id — fecha` porque varias pueden compartir fecha (se pueden
tomar varias el mismo día). Un campo ausente en una de las dos fotos (columna
agregada después, histórico inmutable) se muestra "—", no se resta contra cero.

**Impresión física (PDF):** el informe comparativo y el reporte de Balance se
imprimen con `window.print()` del navegador (sin librerías) + un bloque
`@media print` en `App.css` que oculta el menú y los controles `.no-imprimir`
(selectores, botones) y deja solo la tabla en negro sobre blanco. Se eligió la
impresión nativa del navegador (que ya ofrece "Guardar como PDF") en vez de
generar el PDF en el backend: cero dependencias nuevas y el usuario controla
formato/márgenes desde el diálogo del sistema.

### 3.8 Absorción de costos indirectos por botella (mejora 1.4)
Costos que no son insumo directo (utensilios/equipos, feriados, mermas) se
reparten entre las botellas producidas después, como una línea de costo más
en cada producción, hasta saldar el ítem (`Item_Absorcion`, con botellas
estimadas y restantes). Dos decisiones:
- **Un solo camino por compra:** un utensilio va SOLO a absorción, nunca
  también a Activo fijo — si fuera ambos, su costo se contaría dos veces
  (una en el patrimonio como activo, otra capitalizado en el stock vía
  absorción). Se descartó la alternativa "activo con depreciación" por
  complejidad.
- **La absorción capitaliza el costo en el stock terminado:** al sumarse al
  `Precio_Unitario_Producto_Terminado`, el costo indirecto entra al valor
  del stock. Es intencional (que el precio de venta cubra estos gastos, como
  en el Excel). Efecto en el balance: el costo pendiente de absorber baja el
  patrimonio al comprarse (el utensilio no es activo), y se recupera a
  medida que las producciones lo trasladan al stock. Es costeo gerencial,
  no una merma de patrimonio permanente.

### 3.9 Precio sugerido y taxi en la venta (mejora 6.12)
- **Precio sugerido de un lote** = el mayor entre el precio recomendado del
  catálogo y `costo_del_lote / (1 − margen)`, redondeado a 2 decimales. El
  **margen es una caja editable en la propia pantalla de venta** (default
  35%), no una constante del backend: puede cambiar seguido y el usuario no
  debería tocar código para ajustarlo. Por eso el cálculo se hace en el
  frontend (el backend solo entrega costo y recomendado por lote); al cambiar
  la caja, el precio sugerido se recalcula en vivo para el autocompletado y el
  FIFO. El margen se define **sobre el precio de venta** (no sobre el costo)
  para que coincida con el "% de ganancia" que muestra la pantalla:
  `ganancia / ingreso`. Es solo una sugerencia: el precio de cada línea es
  **editable en la tabla** (sin quitar y re-agregar), y un aviso rojo marca si
  queda bajo el costo del lote, pero no bloquea.
  - **Margen vs. markup (mejora 10.35):** la pantalla muestra las dos métricas
    lado a lado, **Margen %** (`ganancia / ingreso`, la de arriba) y
    **Markup %** (`ganancia / costo`), por línea y en el total ponderado.
    Motivo: son respuestas a preguntas distintas ("¿qué % del precio es
    ganancia?" vs. "¿cuánto multipliqué el costo?") y el usuario ya
    trabajaba con markup en otro lado, así que no alcanzaba con una sola.
- **FIFO reconciliado con lo ya cargado:** al resolver un producto por FIFO se
  descuenta lo que ya está comprometido en las líneas actuales, así resolver
  el mismo producto dos veces no vuelve a meter lotes agotados ni pasa del
  stock. El backend igual lo valida al registrar (suma por lote), pero se
  evita en pantalla para no descubrir el error recién al confirmar.
- **Taxi/delivery = baja el ingreso neto (mejora 8, revisado).** *Decisión
  original (3.9):* el taxi era solo cálculo en pantalla, no movía caja, y si se
  pagaba se registraba como un Gasto aparte. *Decisión revisada:* el taxi **no
  es una salida extra** — sale de esas mismas botellas, así que lo que entra y
  se reparte 70/30 es el **neto** (bruto − taxi), no el bruto. Se prorratea
  uniforme por botella (`taxi / total_botellas`) y se persiste en la venta
  (`Venta.Taxi_Venta`, migración 027, default 0 → las ventas históricas no
  cambian). El **precio por línea (`Detalle_Venta.Precio_Venta_Real`) sigue
  siendo el bruto** que pagó el cliente: así se puede analizar el margen real
  (precio cobrado vs taxi vs neto) y una devolución reembolsa lo que el cliente
  pagó. El motivo del cambio: el usuario quiere ver cuándo un cliente lejano
  deja de ser rentable, y para eso el ingreso registrado por botella tiene que
  ser el neto real. Consecuencias: `saldo_producto._ingresos_por_producto`
  cuenta el **neto** (resta la parte de taxi de cada venta) para que la
  recuperación de inversión y el 70/30 sean coherentes con lo que entró; el
  balance semanal (ventas = ENTRADA) ya refleja el neto sin registrar un gasto
  de taxi aparte. Guard: si el taxi por botella supera el precio de una línea
  (esa botella perdería plata), se bloquea con aviso en vez de dejar un neto
  negativo.
- **Al mostrar una venta, el total es lo que entró; el taxi va al lado, no
  restado.** En el historial de ventas la columna se llama **"Ingreso"** (neto)
  y tiene una columna **"Taxi"** al lado (guion cuando no hubo); en la
  cronología del balance el total del evento también es el neto, con
  `(cobrado X − taxi Y)` cuando corresponde. El criterio: el número principal
  tiene que **coincidir con los movimientos de caja** de esa venta —que suman el
  neto—, y lo cobrado se obtiene **sumando** el taxi, nunca restándolo, para no
  rehacer la resta cada vez que se consulta. El endpoint devuelve los tres
  (`total` neto, `taxi`, `bruto`) para que cada pantalla elija: la de
  **devoluciones muestra el bruto**, porque ahí el número útil es lo que pagó el
  cliente, que es lo que se le reembolsa (el taxi ya se pagó y no vuelve).

### 3.10 Devolución y reproceso (mejora 3.3)
- **La devolución es una sola operación atómica que compone tres cosas:** el
  reembolso (SALIDA de dinero de una cuenta), la vuelta del producto al stock
  del lote original (`DEVOLUCION` ENTRADA), y —según el destino elegido— nada
  más (STOCK), una merma (`MERMA` SALIDA + absorción del costo, 1.4) o un
  reproceso. Decisión clave: **el producto SIEMPRE vuelve primero al stock y
  luego, si corresponde, se merma o reprocesa** (entra y sale). No es un rodeo:
  deja en inventario el rastro real de lo que pasó (volvió, y después se
  desechó/reprocesó), en vez de un salto contable sin traza.
- **El reembolso y el costo van por caminos separados.** El dinero que se
  devuelve es el PRECIO que pagó el cliente (lo elige el usuario, o se
  autocompleta desde la venta vinculada); el efecto en inventario/costo usa el
  COSTO del lote. Son magnitudes distintas y no se mezclan.
- **Vínculo con la venta = opcional.** Si se indica `id_venta`, se valida que
  ese lote se haya vendido en esa venta y que no se devuelva más de lo vendido,
  y el frontend autocompleta el reembolso (precio real × cantidad). Sin
  vínculo, se elige el lote y el monto a mano (devoluciones viejas, negociadas,
  o cuando no importa rastrear la venta exacta).
- **Reproceso = terminado → mismo producto, arrastrando su costo.** Consume una
  cantidad PARCIAL de un lote y crea un lote NUEVO del mismo producto; su costo
  = *(costo unitario del origen × cantidad)* + insumos nuevos (tapas=MP +
  trabajo). Se enlazan por `Ref_Reproceso` (el movimiento de SALIDA del origen
  apunta al lote nuevo). **No corre absorción de indirectos (1.4):** esas
  botellas ya absorbieron su parte al producirse; volver a absorber las cobraría
  doble. La `cantidad_producida` puede ser ≤ a la consumida (algunas se rompen
  del todo); nunca mayor (no se crea producto de la nada). Se puede reprocesar
  también sin devolución (rotura en depósito), misma lógica.
- **Un core de inventario sin commit para poder componer.** Se separó
  `_aplicar_movimiento_inventario` (valida, mueve stock, absorbe; sin commit)
  de `registrar_movimiento_inventario` (lo envuelve y hace commit). Así la
  devolución encadena reembolso + entrada + merma/reproceso en UNA transacción
  (todo o nada), reutilizando la lógica de merma/absorción ya probada.

### 3.11 Compra dividida por proporción (mejora 3.8)
- **No hay tabla "compra madre".** El pliego se reparte y el resultado son N
  filas `Compra` normales (una por materia prima), indistinguibles de una
  compra suelta salvo por haberse creado en el mismo lote de la transacción.
  No hacía falta modelar el vínculo entre ellas: nada en el negocio necesita
  "deshacer el pliego completo" después, cada materia prima vive su vida como
  cualquier otro lote (FIFO, mermas, etc. no necesitan saber que vino de un
  reparto).
- **Factor genérico, no "área" a secas — y el reparto es SOLO por factor.**
  Cada línea tiene un `factor` cualquiera (área total que ocupa esa materia en
  el pliego es el caso típico del Excel, pero puede ser peso, volumen, o
  cualquier número proporcional); la parte del precio de una línea es
  `factor_línea / factor_total`. **La cantidad NO participa del reparto** —
  solo se usa para registrar `Cantidad_Compra` del lote y calcular el precio
  unitario resultante (`precio_asignado / cantidad`). Se probó explícitamente
  que una cantidad grande (500) junto a un factor chico no infla el % de esa
  línea: el peso de mezclar ambos en el reparto rompía casos reales donde
  cantidad y factor no son proporcionales entre sí.
- **La última línea absorbe el redondeo.** Repartir con `round(..., 2)` línea
  por línea puede dejar un resto de centavos que no cierra contra el total; en
  vez de eso, todas las líneas salvo la última usan la proporción redondeada,
  y la última toma "lo que falta" (`precio_total − suma_de_las_anteriores`).
  Así la suma siempre cierra exacto.
- **Proveedor = intersección, no elección libre.** El pliego se compra a UN
  proveedor que vende TODAS las materias primas de las líneas; el frontend
  calcula la intersección de proveedores activos por cada materia (vía
  `/proveedores-por-materia/{id}`) y solo ofrece esos. Si la intersección es
  vacía, se bloquea y se pide registrar el proveedor para las que falten.
- **Reutiliza crédito parcial y pedido pendiente (5.1) sin reinventarlos.**
  `monto_pagado` y `recibida` de la compra madre se reparten con el mismo
  factor que el precio; cada línea corre exactamente la misma lógica que una
  compra suelta (deuda al proveedor por el faltante, stock invisible hasta
  recibir), porque literalmente reutiliza `_aplicar_compra`.
- **Un core de compras sin commit, mismo patrón que 3.3.** Se separó
  `_aplicar_compra` (valida, mueve dinero/deuda, crea el lote; sin commit) de
  `registrar_compra` (lo envuelve y hace commit), para que la compra dividida
  encadene N líneas en una transacción atómica (todo o nada): si una materia
  prima no tiene el proveedor elegido, ninguna línea del pliego se registra.

### 3.14 Reparto de gasto por prioridad de cuentas (mejora 2, parte A+B)
- **Rol de cuenta, no nombre.** Se agregó `Rol_Cuenta` (FABRICA/CASA/OTRA); las
  reglas de prioridad y el reparto se apoyan en el rol explícito, no en el texto
  del nombre (que se puede cambiar). El orden por tipo de gasto vive en
  `PRIORIDAD_CUENTAS` (`app/config.py`): familiar → Casa, Fábrica, Otra; de
  fábrica → Fábrica, Casa, Otra.
- **El reparto PROPONE, el usuario dispone** (mismo patrón que FIFO). El sistema
  drena las cuentas por prioridad de rol (y a igual rol, la de más saldo
  primero) hasta cubrir el monto, respetando saldos; el usuario ajusta cuánto
  sale de cada una antes de confirmar. La regla es que la suma de fuentes iguale
  el gasto.
- **Un gasto = varios movimientos SALIDA, atómicos.** Como un gasto es un
  `Movimiento` puro (sin tabla propia), partirlo entre cuentas es natural: una
  SALIDA por fuente, todas en una transacción (o todas o ninguna). El núcleo del
  algoritmo (`asignar_por_prioridad`) es una función pura sin BD, para poder
  probarlo aislado de las cuentas reales.
- **Alcance acotado a gastos.** Compras y pagos NO entran al reparto por ahora:
  sus registros (`Compra`/`Pago_Trabajador`) enlazan un solo movimiento, y
  partir el pago entre cuentas rompería ese enlace y el cálculo del balance —
  requiere un cambio de modelo (varios movimientos de pago por registro) que se
  pospuso. Los aportes externos siguen cargándose con `INGRESO_EXTERNO` (7.5).
  *(Después: compras lo resolvió partiendo el lote —abajo— y pagos con una
  tabla puente, 3.17.)*

**Ampliación — de "una línea, una cuenta" a "drenar y partir" (mejora
10.32).** El reparto original asignaba cada línea completa a una cuenta y,
apenas una no entraba, mandaba esa y todas las siguientes a la segunda sin
volver a mirar la primera — en la práctica dejaba saldo sin usar en la
primera billetera. Se reemplazó por un reparto en **tramos**: se drena la
primera cuenta hasta cero y la línea que cruza ese límite se parte entre
las dos (sus tramos suman exacto el monto original). En Gastos, cada tramo
es un `Movimiento` propio con descripción/grupo/fecha **idénticos** al
original (la partición es mecánica de pago, no dos gastos: los reportes que
agrupan por descripción o grupo no cambian). **Compras SÍ entró al mismo
mecanismo**, resolviendo la limitación de arriba de otra forma: en vez de
partir el *pago* de una `Compra` (que sigue enlazando un único movimiento),
se parte el **lote**. Una línea que cruza el límite genera dos `Compra` del
mismo insumo/proveedor/fecha, con la cantidad prorrateada en la misma
proporción que el precio (mismo criterio de "última línea absorbe el
redondeo" que la compra dividida por pliego, 3.11) — el precio unitario
resultante es idéntico en ambos lotes, así que costeo/stock/FIFO no se
enteran, y lo único distinto es una fila más en el historial de compras.

### 3.17 Pago a trabajadores por prioridad de cuentas (mejora 2C de pagos, 28-10-2026)
- **Tabla puente, no columna.** `Pago_Trabajador.Id_Movimiento` se reemplazó
  por `Pago_Trabajador_Movimiento` (migración 033): una fila por SALIDA del
  pago, con `Id_Movimiento` como llave (un movimiento pertenece a lo sumo a un
  pago). La columna vieja se borró en la misma migración, en vez de convivir
  con la tabla: dos lugares para el mismo dato terminan desincronizándose.
- **Por qué importaba el enlace.** Nadie lo usa para montos (el balance suma
  `Monto_Real_Pago`); lo usan el balance, el historial de gastos, Power BI y el
  script de grupos para *excluir* las salidas de pago de los gastos, porque
  "gasto" se define por descarte. Una SALIDA de pago sin enlace se contaría
  dos veces: como pago y como gasto.
- **No se partió el pago como el lote de una compra.** Dos `Pago_Trabajador`
  no sirven: las jornadas apuntan a un solo pago y el monto sugerido quedaría
  repetido. Tampoco se agregó `Movimiento.Id_Pago_Trabajador`: ensancharía
  Movimiento con una columna de un solo tipo de salida, al revés de Compra y
  Gasto_Extra_Mes (el registro dueño apunta a su movimiento).
- **Reparto igual que compras y gastos.** El pago es una "línea" sola para
  `asignar_cuentas_por_linea`, con el orden `PRIORIDAD_CUENTAS["FABRICA"]`:
  se drena Fábrica y el resto sale de Casa. Las dos SALIDA llevan la misma
  descripción (partir es mecánica de pago, no dos pagos).
- **Elegir una cuenta a mano sigue existiendo** (`id_cuenta` en `POST /pagos`),
  para pagar desde una cuenta que no es billetera (un banco). Sin `id_cuenta`,
  reparte. Es el mismo criterio que `reparto=False` en ventas.
- **Verificado** restaurando la base en la copia: balance actual, fotos de 7,
  30 y "todos los" días, resumen semanal, exclusiones e historial de gastos
  dan idénticos con el código viejo antes de la 033 y con el nuevo después.

### 3.18 Compras con precio sospechoso: marcar, no editar (mejora 5.2, 29-10-2026)
- **Criterio.** Precio unitario = precio ÷ cantidad. Referencia = **mediana**
  de las demás compras de esa materia en **±12 meses** alrededor de la fecha
  (con al menos 3; si no, la mediana de todo su historial; si tampoco hay 3,
  no se juzga). Sospechosa si cuesta **3 veces** más o menos que la mediana
  (factor ajustable en la pantalla, defecto en `config.py`), o si el precio
  es 0.
- **Mediana y no media ± desviaciones.** La mayoría de las materias tiene
  pocas compras; con 3 a 6, un solo error de mil veces infla la media y la
  desviación y termina escondiéndose a sí mismo. La mediana no se mueve.
- **"Veces" y no Bs.** Los precios van de centavos a cientos según la
  materia: una diferencia fija en Bs no sirve para todas. El cociente se mide
  simétrico (3× más caro pesa igual que 3× más barato).
- **Ventana simétrica.** Antes y después de la compra, para que la inflación
  de varios años no marque como "barata" toda compra vieja.
- **Factor 3 por defecto.** Con los datos reales, en 3 casi todo lo que sale
  son errores evidentes (cantidad en otra unidad, precio con un dígito de
  menos, precio 0); en 2,5 ya entran precios que pueden ser reales, y en 2
  sale demasiado ruido.
- **La compra no se edita: se le anota una revisión.** Todas las compras
  sospechosas que hay son del histórico y su lote ya se consumió: el precio
  está dentro del costo de producciones cerradas y de fotos de balance.
  Corregirlo hacia atrás obligaría a recalcular la cadena (3.3) y rompería la
  inmutabilidad. Se descartó "editar y recalcular", y también guardar un
  "precio corregido" (para el histórico migrado sería adivinar). La revisión
  vive en una tabla aparte, `Revision_Precio_Compra` (migración 034), porque
  es una opinión sobre la compra y no parte de ella:
  - **DUDOSA**: sale de las estadísticas de precio (simulación 1.5,
    comparación de proveedores, precio sugerido al comprar y la mediana del
    propio detector, para que un error no haga parecer normal a otro). Un
    único filtro, `excluir_dudosas`, define qué es "fuera de las
    estadísticas".
  - **CORRECTA**: se miró y es real; sigue contando y deja de figurar como
    pendiente.
  - Ninguna toca stock, dinero ni costos (FIFO, valoración y balance siguen
    con el precio real del lote). Quitar una revisión sí es un DELETE: es una
    anotación, no un hecho del negocio.
- **Aviso al registrar, sin bloquear.** Compras pide `/rango-precio-materia`
  (mismo criterio y mismo factor) y, si el precio de una línea queda fuera,
  lo avisa al lado del campo y pide confirmar antes de registrar. No
  bloquea, porque un precio puede subir de verdad.

### 3.15 Reparto 70/30 de la venta con recuperación de inversión (mejora 2.C)
- **El saldo por producto se calcula al vuelo, no en una columna.** `saldo =
  ingresos acumulados de sus ventas − inversión acumulada en producirlo`, sobre
  `Produccion` + `Detalle_Venta` que ya existen (por PRODUCTO, no por lote). Es
  el mismo criterio de "no duplicar" del resto del proyecto: evita un total
  corriente que se desincronice, y el volumen es chico. La inversión **resta el
  costo arrastrado por reprocesos** (al reprocesar, las botellas salen de un
  lote a otro pero la `Cantidad_Producida` del origen no baja, así que su costo
  se contaría dos veces).
- **El ingreso de la venta se reparte, no va a una cuenta elegida.** Mientras el
  producto no recuperó su inversión (saldo < 0), el 100% va a Fábrica hasta
  llegar a 0; el excedente (y todo si ya recuperó) se reparte
  `REPARTO_VENTA_FABRICA` (0.70) a Fábrica y el resto a Casa. El % vive en
  `app/config.py` (en el Excel era una celda global). Por eso la pantalla de
  Ventas dejó de pedir cuenta por línea: el destino lo decide la regla.
- **El saldo se acumula línea por línea dentro de la venta.** Se arranca del
  saldo real en la BD y se suma cada línea, así dos líneas del mismo producto en
  la misma venta respetan bien el cruce del cero (la primera puede terminar de
  recuperar y la segunda ya repartir 70/30).
- **Cada línea = una `ENTRADA` por destino con monto > 0** (Fábrica y/o Casa).
  A diferencia de las compras, la venta sí puede partirse en varios movimientos
  sin romper nada: el balance suma las `ENTRADA` directo (no depende de que la
  línea enlace un único movimiento). `reparto=False` conserva el modo clásico
  (una cuenta explícita por línea) por si hiciera falta.

### 3.13 Horas-hombre acumuladas/heredadas y prorrateo mensual (mejora 1.1)
- **Una columna de horas, no un pool que se vacía.** Cada producción guarda
  `Horas_Acumuladas` (horas-hombre del lote completo). La herencia al consumir
  `q` unidades es `q × Horas_Acumuladas / Cantidad_Producida`: como la tasa por
  unidad es constante, lo que se consume se lleva su parte y lo que queda
  conserva la suya, sin necesidad de una segunda columna de "horas restantes"
  (el remanente es `Cantidad_Restante × tasa`). Es el mismo mecanismo que ya usa
  el costo unitario, aplicado a horas.
- **Solo horas, no su equivalente en dinero.** La plata del trabajo (directo e
  intermedio) ya está dentro del costo unitario; duplicarla en una columna
  aparte agregaba bookkeeping por poco valor. La dimensión NUEVA que aporta 1.1
  es las horas-hombre, que el costo no expresaba.
- **Atribución por mes de producción del terminado.** Un jarabe hecho hace
  meses, al consumirse este mes, hereda sus horas a la producción de este mes;
  por eso el prorrateo agrupa los terminados por su mes de producción y suma
  `Horas_Acumuladas`. El prorrateo dejó de ser una recursión al vuelo: es una
  suma sobre la columna.
- **El motor se llena en las cuatro rutas de producción.** `producir_intermedio`
  (directas + heredadas), `producir_terminado` (heredadas; las directas llegan
  después), el **cierre 3.7** (suma las horas directas que asigna) y el
  **reproceso** (hereda del lote origen + trabajo nuevo). El backfill de los
  datos viejos recalcula desde los detalles reales en orden de dependencia.
- **Gastos variables por mes, separados del gasto recurrente.** `Gasto_Extra` es
  el gasto recurrente (luz, agua) con su monto típico; `Gasto_Extra_Mes` es el
  monto REAL de un mes y su pago (SALIDA de una cuenta). El prorrateo usa esos
  montos y **exige que todos estén pagados** antes de correr. El prorrateo en sí
  NO mueve dinero (el dinero salió al pagar cada gasto): es una asignación
  analítica congelada (`Prorrateo_Mensual`), como el resto de las "fotos".

### 3.12 Cierre de producción con prorrateo de horas standby (mejora 3.7)
- **Se separa la mano de obra del momento de producir.** En la práctica no hay
  quien mida qué produjo cada quien, así que los terminados se producen solo
  con MP e intermedios (sin trabajo) y las jornadas quedan en standby (horas
  registradas sin consumir, que el balance ya valoriza). El trabajo se asigna
  después, en el cierre, repartiéndolo entre lo que efectivamente se produjo.
- **No hubo que cambiar el flujo de producción.** `producir_terminado` ya
  permite producir sin trabajo (exige al menos un insumo, que puede ser solo
  MP/intermedios). El cierre es una herramienta que se suma; quien quiera puede
  seguir asignando trabajo a mano en un caso puntual (esos lotes se saltan).
- **El costo se ACTUALIZA sumando, no se recalcula.** Cada lote nació con su
  costo parcial (MP+intermedios+absorción). El cierre le suma
  `trabajo_asignado / botellas_producidas` al costo unitario, sin volver a
  tocar lo anterior. Así no hay riesgo de perder la absorción ni de recomputar
  mal los insumos.
- **Reparto por PRODUCIDAS, no restantes.** El peso de cada lote usa su
  `Cantidad_Producida` (no lo que queda en stock): la mano de obra fue para
  hacer todo el lote, aunque ya se haya vendido parte. Y cada jornada standby
  se reparte ENTERA (queda en 0), con la última línea absorbiendo el redondeo
  para que la suma de horas cierre exacta.
- **Base del reparto seleccionable: botellas (default) o paquetes equivalentes.**
  El Excel repartía por paquetes; la mejora nació solo con botellas. Se agregó un
  selector que cambia el peso (botellas vs botellas/`Botellas_Por_Paquete`) y la
  vista previa muestra cuánto varía respecto a la otra base, para poder comparar.
  Decisión de negocio: **al confirmar se escribe la base seleccionada** (no es
  solo visual — deja elegir el método real de cada cierre). Solo cambia el
  reparto entre productos: el **total de horas y de dinero de trabajo son
  invariantes**, y el costo por botella sigue siendo `trabajo / botellas
  producidas` en cualquier base. El reparto por paquetes difiere del de botellas
  únicamente cuando los productos empacan distinto (bpp distinto entre ellos).
- **Solo terminados (decisión de negocio 3.7).** Los intermedios del rango no
  reciben horas; su mano de obra la absorben las botellas de la semana. El
  modelo de horas heredadas en intermedios (1.1) es aparte. Esto puede
  subvalorar el stock de intermedios que se guarda para otra semana, aceptado
  como simplificación (replica el Excel).
- **Idempotente por construcción.** El cierre consume el standby de las
  jornadas; re-correrlo no encuentra horas que repartir. Y solo toma los lotes
  del rango SIN trabajo asignado, así que nunca duplica sobre uno ya cerrado.
- **Preview y ejecución comparten el mismo cálculo.** `calcular_cierre` arma el
  plan sin tocar la BD (lo usa la vista previa) y `ejecutar_cierre` lo recalcula
  desde la BD y lo aplica (no confía en números del cliente), así lo que se ve
  es exactamente lo que se confirma. Rango libre de dos fechas, no semana fija.

**Ampliación — también reparte gastos de fábrica, misma mecánica (mejora
10.30).** Ciertos gastos (`SALIDA` de un grupo marcado con
`Prorratea_Cierre_Produccion`) se reparten entre los mismos lotes elegibles,
con la misma base que las horas, y se suman al costo unitario igual que el
trabajo. **Marca en el grupo, no match por nombre** — mismo principio que
`Categoria_Tipo_Bien` (4.2): las relaciones son por Id, así que el grupo se
renombra sin tocar la lógica. **Libro `Gasto_Cierre_Produccion`**, calcado de
`Absorcion_Produccion` (3.8): un movimiento que ya figura no se reparte de
nuevo, lo que hace idempotente re-correr el cierre, igual que el standby en
cero lo hace para las horas — y de paso deja trazabilidad de a qué lotes fue
cada gasto. **Riesgo evitado:** una `SALIDA` ya repartida (o anulada, ver
10.29 más abajo) queda sin vínculo con compra/pago/servicio, y por descarte
se contaría como gasto de la semana en el balance aunque su plata ya esté
dentro del costo de un lote (o de vuelta en la cuenta) — se corrigió con el
mismo helper que blinda las anulaciones (`ids_salidas_anuladas` en
`balance.py`). **Si no hay lote elegible, el gasto queda pendiente para el
próximo cierre** en vez de perderse o bloquear el cierre de las horas —
decisión de negocio, igual que el standby que no se puede repartir
simplemente espera al próximo rango con producción.

### 3.16 Eliminar una producción reciente, solo si está intacta (mejora 6a)
- **Extiende a producciones el criterio "intacta" que ya usaban las jornadas
  (3.4), en vez de crear una regla nueva.** Intacta = el lote sigue exactamente
  como se produjo: nada de su cantidad se consumió, vendió, mermó ni
  reprocesó. Corregir un error de tipeo recién hecho (el ejemplo real: cargar
  una producción con la tapa equivocada y darse cuenta al toque) no debería
  exigir un evento de merma/reproceso — pero apenas algo dependió del lote, sí
  (ahí se respeta la inmutabilidad estricta: se corrige con esos flujos, no
  editando ni borrando).
- **Eliminar = deshacer todo lo que la producción había hecho, no un DELETE
  suelto.** Devuelve la materia prima y las horas de trabajo consumidas, los
  intermedios que haya consumido, y —en terminado— revierte la absorción
  (`Absorcion_Produccion` se borra y sus botellas vuelven a
  `Item_Absorcion.Botellas_Restantes`). Todo en la misma transacción que borra
  la cabecera y sus detalles.
- **"Editar" no es una operación aparte.** El frontend reutiliza el mismo
  formulario de producción: eliminar + volver a crear con los datos
  corregidos. Evita duplicar la lógica de armado de costo/absorción que ya
  vive en `producir_intermedio`/`producir_terminado`.
- **El guard se calcula en el propio listado (`eliminable`), no solo al
  intentar borrar.** Las listas por lote (`/producciones-intermedias`,
  `/producciones-terminadas`) exponen `eliminable` para que el frontend
  muestre el botón Eliminar únicamente donde tiene sentido, en vez de
  ofrecerlo siempre y fallar al hacer clic.

---

## 4. FLUJO DE OPERACIONES (patrón de los servicios)

Cada servicio de negocio sigue el patrón: **validar TODO antes de tocar nada** →
ejecutar de forma atómica (try/commit) → rollback si algo falla. Esto garantiza
que operaciones que afectan varias tablas (dinero + inventario) pasen completas o
no pasen (integridad).

Operaciones construidas (con backend, API y pantalla):
- Compra de materia prima (valida saldo, crea movimiento SALIDA, descuenta
  cuenta; exige proveedor de esa materia prima — ver mejora 5.1).
- Registro de jornada de trabajo (solo horas, no mueve dinero).
- Pago semanal a trabajador (calcula sugerido = horas pendientes × tarifa; paga
  monto real que puede diferir; marca jornadas como pagadas sin borrarlas).
- Producción intermedia y terminada (consumen listas de insumos: materia prima +
  trabajo + intermedios; validan stock de cada lote; calculan costo unitario).
- Venta (varias líneas; cada línea vende de un lote, a precio real, cobrada a una
  cuenta que puede ser distinta por producto; sube saldo, descuenta stock).
- Gasto (salida de una cuenta, con grupo validado; sin inventario).
- Movimiento de inventario (merma/ajuste/devolución sobre lote de MP, intermedio
  o terminado; sentido según tipo: merma resta, devolución suma, ajuste elige).
- Balance (foto congelada: efectivo, stocks valorizados, deudas, escenarios,
  patrimonio).
- Prorrateo mensual (reparte gastos extra entre productos según horas).
- Transferencia entre cuentas propias e ingreso externo (mejora 7.5).
- Deuda: registrar (simple o préstamo con ingreso) y pagar/amortizar
  (mejoras 7.0/7.3).
- Compra a crédito parcial y pedido pendiente (mejora 5.1 ampliación): el
  lote guarda el precio completo (costo real), el faltante se vuelve deuda
  al proveedor, y un pedido pendiente no cuenta como stock hasta recibirlo.
- Compra dividida por proporción (mejora 3.8): un pliego se reparte por
  factor entre N materias primas, cada una registrada como una Compra normal,
  todas en una sola transacción atómica.
- Cierre de producción (mejora 3.7): reparte las horas standby de un rango
  entre los terminados producidos, por botellas, y suma el trabajo al costo
  de cada lote (vista previa + confirmar, atómico).
- Horas-hombre acumuladas/heredadas (mejora 1.1): cada producción arrastra sus
  horas directas + heredadas de los intermedios; el cierre de mes reparte los
  gastos extra (pagados) entre los terminados según esas horas.
- Reparto de gasto por prioridad (mejora 2.B): un gasto se cubre con varias
  cuentas por orden de prioridad de rol; una SALIDA por fuente, atómico.
- Absorción de costos indirectos por botella (mejora 1.4): registrar
  utensilios/feriados (sale dinero + ítem a absorber) y absorber en cada
  producción.
- Resolución FIFO de lotes (mejora 3.1) y pre-recetas de producción
  intermedia y terminada (mejora 3.6): sugerencias que pre-llenan las listas
  de insumos; los servicios de producción/venta siguen recibiendo lotes
  explícitos, así que FIFO/recetas no cambian su lógica ni su validación.
- Eliminar una producción intacta (mejora 6a, ver 3.16): devuelve insumos y
  absorción, solo si nada consumió ese lote todavía.
- Anular un ingreso externo mal cargado (mejora 10a): movimiento inverso
  enlazado al original, nunca un DELETE.
- Anular el pago de un gasto del mes (mejora 10.29): el mismo patrón de
  movimiento inverso, generalizado a cualquier `SALIDA` (`ANULACION_SALIDA`);
  bloqueado si el mes ya fue prorrateado o si el pago no tiene movimiento de
  caja asociado (histórico migrado).
- Reparto por prioridad en tramos (mejora 10.32): drena la primera cuenta y
  parte la línea que cruza el límite entre las dos, tanto en la tabla de
  gastos (un `Movimiento` por tramo) como en la de compras (partir el pago
  parte también el lote, dos `Compra` con cantidad prorrateada).
- Gastos de fábrica prorrateados en el cierre de producción (mejora 10.30):
  además de las horas standby, reparte entre los mismos lotes los gastos de
  los grupos marcados, con un libro propio (`Gasto_Cierre_Produccion`) que
  evita repartir dos veces el mismo movimiento.

**Agrupar lotes repetidos antes de descontar (correctitud):** los servicios
que consumen lotes (producción intermedia/terminada, venta) validan el stock
y descuentan por **cantidad total por lote**, no línea por línea. Sin esto,
dos líneas del mismo lote (5+5) pasaban cada una la validación (5 ≤ 5) pero
al ejecutar descontaban 10 de un lote con 5, dejándolo en negativo. Se agrupa
con `servicios/agrupar.py` (producción) o sumando por lote en la validación
(venta). En el frontend, `fusionar` (`src/insumos.js`) une las líneas del
mismo lote en la UI. El backend sigue siendo la fuente de verdad: aunque el
frontend no fusionara, el backend ya no puede dejar stock negativo.

**Categorizar una SALIDA sin adivinar:** para separar compras / pagos a
trabajadores / servicios / gastos dentro de los movimientos de dinero (todos
`Tipo_Movimiento = "SALIDA"`), se usa el vínculo real que cada tabla ya tiene
con `Movimiento` (`Compra.Id_Movimiento`, `Pago_Trabajador.Id_Movimiento`,
`Gasto_Extra_Mes.Id_Movimiento`) en vez de adivinar por texto o grupo. Lo que no
está vinculado a ninguna de las tres es, por descarte, un **gasto**: es el
residuo, no una categoría propia.

**El monto de cada salida sale de su tabla, no del libro de movimientos**
(mejora 10.25). `compras_semana` suma `Compra`, `pagos_semana` suma
`Pago_Trabajador` y `servicios_semana` suma `Gasto_Extra_Mes`; el vínculo con
`Movimiento` existe sólo para poder **excluirlas** del residuo. Esto no es un
detalle de implementación: hay filas de esas tablas sin `Id_Movimiento` (compras
registradas sin su pago, y sobre todo casi todos los meses de servicios, que la
migración del sistema anterior trajo pagados pero sin generar movimiento).
Contarlas desde
`Movimiento` perdería esa historia y haría que un concepto apareciera recién
desde la fecha en que se empezó a cargarlo por la app. Por la misma razón se
descartó reconstruir esos movimientos a posteriori: el libro de movimientos
registra lo que efectivamente se registró, no lo que se deduce que pasó — mismo
criterio que con el historial incompleto de `Movimiento_Deuda`, que se documenta
en vez de rellenarse.

**Tipos de movimiento propios en vez de forzar ENTRADA/SALIDA (mejoras 7.5,
7.0/7.3):** los movimientos de dinero que no son ni venta ni compra/pago/
gasto usan su propio `Tipo_Movimiento` para no contaminar los cálculos
semanales del balance (que definen ventas como `ENTRADA` y gastos como las
`SALIDA` sin vínculo). Se agregaron `TRANSFERENCIA` (entre cuentas propias),
`INGRESO_EXTERNO` (aporte de fuera, y el desembolso de un préstamo) y
`PAGO_DEUDA` (amortización). El esquema base ya preveía `TRANSFERENCIA` en
el CHECK; `INGRESO_EXTERNO` y `PAGO_DEUDA` se agregaron por migración (010 y
012). Es el mismo principio de "categorizar sin adivinar": el tipo hace
explícita la naturaleza del movimiento en vez de deducirla.

**Saldo de deuda derivado, igual que el de una cuenta:** `Saldo_Actual_Deuda`
es un campo cacheado que refleja la suma de sus `Movimiento_Deuda`
(AUMENTO/PAGO), mismo patrón que `Saldo_Actual_Cuenta` con los `Movimiento`.
El balance ya resta `Total_Deudas`, así que registrar/pagar una deuda se
refleja solo en patrimonio y escenarios (una deuda simple baja el
patrimonio; un préstamo lo deja igual porque el efectivo que entra y el
pasivo que sube se cancelan).

**Anular con movimiento inverso, no con DELETE (mejora 10a):** un ingreso
externo mal cargado (ej. duplicado por error) no se borra — el libro de
movimientos es inmutable. Se registra un movimiento nuevo tipo
`ANULACION_INGRESO_EXTERNO` (agregado al CHECK de `Tipo_Movimiento`, migración
026) que baja el saldo de la cuenta por el mismo monto, enlazado al original
por `Id_Movimiento_Anulado` (self-FK en `Movimiento`). Quedan las dos filas en
el historial: el error y su anulación, igual que una devolución (3.10) deja
el rastro de "entró y después se desechó" en vez de borrar. Necesita su
propio tipo (no `SALIDA`) por el mismo motivo que `INGRESO_EXTERNO`/
`PAGO_DEUDA`: si fuera `SALIDA`, el balance la contaría como gasto de la
semana. Bloqueado si la cuenta ya no tiene ese saldo (el dinero se movió o se
gastó) y si el ingreso ya estaba anulado (no se puede anular dos veces).

**Ampliación — el mismo patrón, generalizado a cualquier SALIDA (mejora
10.29).** Anular el pago de un gasto del mes (caso real: se pagó un monto
que resultó no ser el correcto) necesita el mismo mecanismo, en la
dirección contraria: el dinero **vuelve** a la cuenta. Se agregó
`ANULACION_SALIDA` (mismo motivo de tipo propio: si fuera `ENTRADA`, el
balance la contaría como venta) y se reusó `Id_Movimiento_Anulado`, ya
genérico desde el diseño original. Al anular, la fila del gasto del mes
suelta su `Id_Movimiento` y vuelve a quedar "cargada sin pagar" (conserva el
monto, que es lo que se va a corregir) — mismo bloqueo de doble anulación,
más dos guardarraíles propios de este caso: no se puede anular si el mes ya
fue **prorrateado** (el reparto se calculó con ese monto) ni si el pago
viene de la **migración del histórico** sin movimiento de caja asociado
(crear el inverso inventaría un ingreso que nunca ocurrió). Este mismo
patrón es también el que blinda el bloque E (10.30) para que una salida
repartida o anulada no se cuente además como gasto.

**Gasto cubierto por aporte externo (mejora 10b):** cuando un gasto lo paga
alguien de afuera (ej. la cónyuge), se registra igual —para que cuente en los
reportes de gastos— pero **no reduce las cuentas propias**. Se modela como el
"gasto de otro lado que dio ingreso" del Excel: en la misma transacción, un
`INGRESO_EXTERNO` que entra a la cuenta (+monto) y la `SALIDA` del gasto
(−monto). El saldo de la cuenta queda **igual** (neto cero); el gasto es una
`SALIDA` normal (cuenta como gasto en el balance, aparece en el dashboard de
gastos por grupo, 8.1/Dashboard 10) y el aporte que lo cubrió queda registrado
con quién lo pagó (y se ve en el Dashboard 5 de ingresos externos). No hace
falta migración: reutiliza el tipo `INGRESO_EXTERNO` (7.5). No se valida saldo
suficiente porque el aporte entra antes de que salga el gasto.

**Ampliación — también dentro de la tabla de varios gastos (mejora 10.31).**
El mismo mecanismo (`_aplicar_gasto_externo`, separado en un núcleo sin
commit para poder componerse con líneas propias) ahora se puede marcar por
línea en la tabla de gastos, no solo en el formulario suelto. El detalle que
importa: una línea externa **no entra al reparto por prioridad** de las
demás líneas (10.32) — como su neto es cero, si entrara "gastaría" saldo que
en realidad nunca salió y adelantaría a las líneas siguientes hacia la
segunda cuenta antes de tiempo. Se aparta antes de repartir y se reinserta
en su posición original al armar el resultado.

**Clasificar sin adivinar por texto (mismo principio, aplicado a activos):**
la clasificación Inmueble/Equipo/Otro de los activos fijos en el balance
usaba `ilike` buscando la palabra en el nombre del tipo de bien — frágil
(un tipo llamado "Casa" no matchea "INMUEBLE"). Se reemplazó por una
columna explícita `Categoria_Tipo_Bien` en `Tipo_Bien`, elegida al crear el
tipo (ver 4.2 en MEJORAS_FUTURAS.md). Las 3 categorías están fijas porque
están ligadas 1 a 1 con columnas ya existentes en `Balance`
(`Total_Inmuebles`/`Total_Equipos`/`Total_Otros_Activos`); agregar una
categoría nueva requeriría también una migración sobre `Balance`.

---

## 5. LISTAS VALIDADAS (catálogos)

Sectores, grupos de movimiento, materias primas, productos, etc. son listas
validadas en tablas aparte. Al registrar (un cliente, un gasto), se **elige** de
la lista existente, no se escribe libre. Esto evita duplicados por variantes
("Av. Simón" vs "AV Simon"). La creación de sectores/grupos normaliza con
`ilike` + `strip` para atrapar duplicados por mayúsculas/espacios.

**Proveedores como relación, no como texto (mejora 5.1):** qué proveedor
vende qué materia prima se modela con una tabla puente
`Proveedor_Materia_Prima` (con su propio `Habilitado_*`), no con un campo
libre ni infiriéndolo del historial. Eso permite: pre-registrar a un
proveedor antes de la primera compra, deshabilitar un par concreto
(Juan-azúcar) sin afectar los demás, y que la compra ofrezca solo
proveedores válidos de esa materia. La compra **exige** proveedor (se
decidió obligar, no sugerir) para que el catálogo se llene solo; la regla
del desplegable (0 bloquea / 1 autoselecciona / >1 elige) vive en el
servicio de compras, no en el frontend.

---

## 6. MANEJO DE TIPOS EN LA FRONTERA WEB↔BD

El frontend envía números como `float` (JSON), pero la BD usa `Decimal` (numeric).
Los campos monetarios/de cantidad en los esquemas Pydantic de entrada están
tipados directo como `Decimal` (no `float`); Pydantic v2 hace la conversión
`Decimal(str(valor))` internamente al validar, el mismo criterio que evita
arrastrar el error de punto flotante, sin necesidad de convertir a mano en
cada endpoint (mejora 9.1 de `MEJORAS_FUTURAS.md`).

Además, los endpoints que crean registros con fecha usan `fecha or date.today()`:
si el frontend no envía fecha, se usa la de hoy (evita el error de NOT NULL en las
columnas de fecha). Esto es lo que permitió construir la **fecha global**
(mejora 6.10) sin tocar el backend: un contexto de React
(`componentes/FechaGlobal.jsx`) guarda una fecha opcional y cada pantalla
la manda en su POST; si no está fijada, se manda `null` y el backend cae en
el mismo `date.today()` de siempre.

**El backend es la única fuente de verdad.** El frontend duplica algunas de
sus validaciones (saldo suficiente, stock suficiente) solo como comodidad,
para avisar sin esperar el viaje al servidor — nunca reemplaza la validación
del backend, que sigue corriendo igual y es la que de verdad protege los
datos.

---

### 6.1 Verificar el frontend: compilar NO es probar (jul 2026)

`npx vite build` compiló limpio con un bug que dejaba una pantalla entera en
blanco: una variable local llamada igual que un helper importado ponía el
import en su zona muerta temporal, y la pantalla tiraba `ReferenceError:
Cannot access 'X' before initialization` al renderizar. Esbuild no hace ese
análisis; el build solo prueba que el código **parsea y resuelve imports**.

Regla que queda: para un cambio de frontend, verificar significa **abrir la
pantalla** (o renderizar el componente) y confirmar que monta, no solo que
compila. El build sigue siendo útil como primer filtro barato, pero no
sustituye a ejecutar.

Dos cosas ayudan a que esto se note temprano:
- El **error boundary** (mejora 6.15) ahora deja el error visible en pantalla
  con su stack, en vez de blanquear la app sin explicación.
- Vale barrer las colisiones `import` vs. `const` local antes de dar por
  cerrado un cambio; son invisibles al build y el mensaje de error no dice
  "hay dos cosas con este nombre".

## 7. CORS Y DOS SERVIDORES

Frontend (localhost:5173) y backend (localhost:8000) corren por separado y se
comunican por HTTP. El backend habilita CORS para aceptar peticiones del frontend.
Nota de depuración: cuando un endpoint crashea (error 500), el navegador a veces
reporta "CORS" aunque la causa real sea otra — la terminal del backend es la
fuente de verdad del error.

### 7.1 Tres formas de servir la misma app

Los dos servidores separados son la forma de **desarrollo**, no la única. Hay
tres modos, y cada uno resuelve la relación frontend↔backend distinto:

| Modo | Interfaz | API | Cómo se conecta |
|---|---|---|---|
| Desarrollo | Vite, 5173 | uvicorn `--reload`, 8000 | CORS entre dos orígenes |
| Lanzador local (8.8) | compilada, la sirve el backend | uvicorn, 8010 | mismo origen, sin CORS |
| Docker (8.6) | compilada, la sirve nginx, 8080 | uvicorn, 8001 | CORS entre dos orígenes |

Lo que hace que convivan sin `if` de entorno en el código es que **cada capa
decide por una sola señal**:

- **El backend sirve la interfaz solo si existe `frontend/dist`.** No hay
  variable de "modo": la presencia de la carpeta es la señal. En desarrollo no
  existe (ahí la sirve Vite) y en la imagen de Docker tampoco, porque
  `backend.Dockerfile` copia solo `backend/app`. Así el mismo `main.py` sirve
  para los tres modos.
- **La URL del backend en el frontend se resuelve al compilar**, por
  `VITE_API_URL`. Sin variable queda el valor de desarrollo de siempre; Docker
  la fija a su puerto publicado; el lanzador usa el valor especial
  `MISMO_ORIGEN`, que deja la base vacía para que las llamadas salgan
  relativas. Hace falta un valor explícito porque Vite no distingue una
  variable vacía de una no definida.
- **Los puertos están corridos a propósito** (8000/5173 desarrollo, 8010
  lanzador, 8001/5433/8080 Docker) para que los tres modos puedan estar
  prendidos a la vez.

### 7.2 Las pantallas se llaman igual que los endpoints

La pantalla de ventas es `/ventas` y la API de ventas también. Con la interfaz
en su propio puerto no hay conflicto: son dos orígenes distintos. Sirviendo
todo desde un solo puerto (el lanzador) **sí choca**, y no lo arregla una ruta
comodín al final, porque FastAPI resuelve en orden de registro y `/ventas` de
la API gana antes de llegar.

Se resuelve por el **tipo de pedido, no por la dirección**: un middleware mira
si el navegador está *abriendo* una dirección (`Sec-Fetch-Mode: navigate`, que
los navegadores mandan en un link, un F5 o un marcador, y nunca en un
`fetch()`) y en ese caso devuelve la interfaz; el `fetch()` de esa misma
interfaz pidiendo `/ventas` recibe los datos. Las dos cosas conviven en la
misma dirección.

Se evaluó y descartó mover toda la API a un prefijo `/api`. Es lo "de manual"
y elimina el choque de raíz, pero cambia todas las URLs de 22 routers, del
frontend y de la documentación, para resolver un problema que solo existe en
uno de los tres modos. Queda anotado como el arreglo de fondo si algún día
molesta más.

---

## 8. VERSIONADO Y DATOS

> ⚠️ **REGLA — nada de datos de la empresa en archivos versionados.** El repo va
> a ser público (GitHub, 8.5). No versionar **ningún** dato del negocio, ni
> siquiera dentro de código, comentarios, migraciones o documentación (este
> archivo y MEJORAS_FUTURAS.md incluidos): ni montos en Bs reales, ni nombres de
> productos/clientes/proveedores/trabajadores, ni nombres de bancos o números de
> cuenta, ni conteos que revelen la escala del negocio (nº de clientes, ventas,
> etc.). Al documentar una mejora o un fix, describir la lógica con ejemplos
> **inventados** o descripciones genéricas ("el balance bajó en ese monto", "un
> producto quedó en negativo", "decenas de miles de filas"), nunca los valores
> reales que salieron de la BD. Los datos y constantes específicas del negocio
> (ej. nombres de cuentas para la migración) van en `datos_reales/`
> (gitignoreado), con una plantilla genérica versionada aparte. Ejemplos
> didácticos con nombres/números claramente ficticios (ej. "Pedro trabaja 10 h")
> sí están permitidos: no son datos, explican la lógica.

- Control de versiones con Git desde el inicio. Se versiona el **código**, NO los
  datos (que viven en PostgreSQL) ni `node_modules` ni `.env` (credenciales).
- El diseño de la BD se hizo primero (en dbdiagram.io) antes de codear —
  "diseñar antes de construir" fue clave para avanzar rápido.
- Los datos reales del Excel se migrarán al final, con pruebas de paridad.
- Respaldos de la BD (jul 2026, mejora 8.3): tampoco viven en Git — `pg_dump`
  guarda una foto completa (no incremental, a diferencia de un commit) en
  `D:\Backups_BD_Fabrica`, un disco físico distinto al del repo. Se conservan
  todos los respaldos por ahora (pesan ~0.1 MB cada uno con los datos
  actuales) y se corren manualmente (`backend/scripts/backup_db.ps1`);
  automatizar con Task Scheduler y definir una política de retención quedan
  pendientes para cuando el tamaño real lo justifique.
- **Carga de datos de negocio ≠ migración** (jul 2026, a partir de la carga de
  botellas por paquete, mejora 3.9). Si la columna **ya existe** y lo único que
  falta son sus valores reales, eso NO es una migración: es un `UPDATE` de
  datos, y meterlo en `migraciones/*.sql` versionaría la información del
  negocio en un repo público — justo lo que prohíbe la regla de arriba. Se
  hace con un **script de un solo uso fuera del repo**, idempotente y con
  `--dry-run` previo, verificando los ids contra la BD antes de escribir. Los
  datos quedan protegidos por el respaldo (8.3), no por Git. `migraciones/`
  es solo para cambios de **esquema**; los valores que viajan con ellos deben
  ser defaults neutros (como el `DEFAULT 1` de la migración 009), nunca la
  tabla real.

### 8.1 Migración del Excel a la BD (mejora 8.4, jul 2026)

Script único `backend/scripts/migrar_excel_v2.py` (openpyxl + psycopg2, una
sola transacción, con `--dry-run` que hace ROLLBACK). ¿Por qué un script
Python y no un SQL en `migraciones/`? Porque no es un cambio de esquema:
son decenas de miles de filas que necesitan transformación (códigos de lote
con formato `<código><fecha><secuencia>`, dos formatos de fecha, bloques de
6 filas en paralelo, referencias cruzadas entre 22 tablas de una misma
hoja). El excel vive en `datos_reales/` (gitignoreado): el **cómo** se
versiona, los **datos** no.

Decisiones de mapeo que valen para entender la BD resultante:

- **Los códigos del excel no existen en V2.** Un prefijo por catálogo
  (materia prima, trabajador, intermedio, terminado) era la "clave primaria"
  del excel; en la BD son ids seriales. El
  script mantiene diccionarios código→id solo durante la corrida. Lo mismo
  con los códigos de lote (`COD+FEC`): cada uno se volvió una fila de
  `Compra`, `Registro_Trabajador`, `Produccion_Intermedio` o `Produccion`.
- **La tabla mixta del excel se separó por prefijo.** "TABLA MATERIA PRIMA,
  TRABAJADORES, PRODUCTO TERMINADO" tenía compras, jornadas y lotes PI
  mezclados, distinguidos por el prefijo del código (MP/T/PI) — se
  repartió en sus tres tablas.
- **El detalle de insumos se migró completo** (las "UNIONES"): qué compra,
  jornada o PI alimentó cada lote. Podría haberse migrado solo el costo
  final (ya viene calculado), pero se prefirió la trazabilidad total.
- **Absorción histórica de utensilios**: el excel decía cuánto absorbió
  cada lote pero no *de qué utensilio*, así que todas las
  `Absorcion_Produccion` históricas apuntan a un único `Item_Absorcion`
  genérico "ABSORCION HISTORICA (MIGRACION EXCEL)". Los utensilios reales
  sí entraron al catálogo con sus botellas restantes, para que la
  absorción futura siga funcionando por ítem.
- **Ventas agrupadas por (cliente, fecha)**: el excel tenía una línea por
  producto vendido; V2 tiene cabecera `Venta` + `Detalle_Venta`. Cada
  detalle apunta al lote de producción real (se conserva la trazabilidad
  costo→venta).
- **Cuentas**: se crearon las billeteras de Fábrica (rol FABRICA) y Casa
  (rol CASA), un par de cuentas bancarias y una de ingresos externos (rol
  OTRA). Los alias del excel apuntan a las dos billeteras. Saldos
  iniciales = último snapshot del excel (decisión: los
  movimientos migrados NO reconstruyen el saldo, porque el excel nunca
  registró la caja de compras/ventas del negocio — por eso las compras y
  ventas históricas quedaron sin `Id_Movimiento`).
- **Gastos familiares multi-cuenta**: cuando un día se pagó con varias
  cuentas, el excel no decía qué gasto salió de qué cuenta. Se asignó
  greedy (en orden hasta agotar lo utilizado de cada cuenta): los totales
  por cuenta son exactos, el detalle línea-a-línea es aproximado.
- **Deudas**: se migraron todas (incluidas las saldadas en 0, para que el
  historial de amortización tenga contra qué matchear); una deuda que estaba
  duplicada se fusionó.
- **No se migró** lo derivado o abandonado: TABLA PRODUCTOS HISTORICO
  (agregado que V2 calcula — y que estaba desactualizado: la paridad se
  verificó contra las tablas crudas), NORMALIZAR POR HORAS (ya no se usa),
  stock de utensilios para balance (ver 8.2), balances viejos (el
  primero se genera en el próximo cierre), recetas y proveedores (no
  existían en el excel — se cargan desde la app).

### 8.2 Equipo durable: Activo o Ítem de absorción (jul 2026)

Al comparar el balance de V2 contra el del excel apareció un desface: la
suma de `CANTIDAD RESTANTE × PU PROMEDIO` de un puñado de ítems durables de
la tabla "HISTORICO UTENSILIO O EQUIPO PARA EL BALANCE" del excel (ollas,
filtro UV, toneles de roble, jarra y cuchara inox), que no se migró.

**No es un dato que falte: era doble conteo del excel.** Esos mismos ítems
ya estaban en la tabla de absorción (las filas que sí se migraron a
`Item_Absorcion`), **absorbidos al 100%** — con 0 botellas restantes. Su
costo ya se fue íntegro al costo de las botellas que produjeron. Y encima el
activo de bienes del negocio se describe literalmente como *"FILTRO UV,
DESTILADOR, TONELES, OTROS"*. El excel contaba el mismo tonel dos veces: su
costo prorrateado en cada botella **y** como stock de utensilios en el
escenario B.

La regla, que es lo importante: **los mismos Bs no pueden ir a los dos
lados.** O el costo va a la botella, o el bien queda en el balance.

- **Se consume o se desgasta hasta desaparecer** (esponja, bombril,
  guantes, ace) → `Item_Absorcion`: su costo se prorratea en cada botella y
  el ítem desaparece del balance al agotarse las botellas estimadas.
- **Dura años y conserva valor de reventa** (tonel de roble, olla inox,
  filtro UV) → `Activo` con tipo de bien de categoría `EQUIPO`: queda en el
  balance (Escenario A, línea *Equipos) y su costo **no** toca el costo de
  la botella.

**Decisión (jul 2026): el equipo durable va como Activo directo.** Es lo que
hace la contabilidad estándar (capitalizar en vez de gastar) y evita que el
costo de la botella suba por una compra que en realidad es una inversión.
Contra conocido: **V2 no tiene depreciación**, así que un activo queda a
valor pleno para siempre — si el parque de equipos crece, habrá que
revisarlo (pendiente en MEJORAS_FUTURAS).

Los durables históricos **no se cargan**: ya están absorbidos y además el
activo de bienes del negocio los nombra. Cargarlos sería contarlos por
tercera vez.

---

### 8.3 Ajustes por uso real (27-10-2026)

- **La fecha global se guarda en el navegador, con aviso visible.** Perderla
  en silencio al recargar es peor que olvidarla puesta: lo primero ensucia
  datos sin que nadie lo note, lo segundo se ve en la franja fija de arriba.
  Por eso van las dos cosas juntas (localStorage + franja), no una sola.
- **El nombre único de materia prima se valida en la API, no con un índice
  único en la BD.** La comparación es sin mayúsculas ni espacios y los
  duplicados viejos quedan deshabilitados en la tabla; un índice parcial
  sería posible, pero la validación en la API da el mensaje útil ("ya existe,
  Id N; rehabilítala") y no obliga a una migración.
- **"Repetir venta" no copia lotes, copia productos.** El lote de la venta
  vieja puede estar agotado; repetir es "lo mismo de nuevo", así que se
  resuelve otra vez por FIFO con el stock de hoy. Copia el precio de la venta
  original (no el sugerido), porque es el que ese cliente aceptó.
- **Pago parcial externo = dos líneas, no un campo nuevo en la BD.** El
  backend ya sabía mezclar líneas externas y propias; partir la línea en el
  frontend reutiliza el reparto existente y deja en el historial dos
  movimientos legibles (lo que pagó otro y lo que salió de tus cuentas).
- **Misma dirección para pantalla y API, con `Vary`.** Servir todo desde un
  puerto hace que `/ventas` sea a la vez HTML (navegación) y JSON (fetch). La
  respuesta depende de cabeceras, así que se declara con `Vary: Sec-Fetch-Mode,
  Accept` y el `index.html` va con `no-store`; si no, el navegador reutiliza
  uno para el otro.

## 9. ESTRUCTURA DEL PROYECTO

```
Git/                          (raíz del repositorio)
├── fabrica_v2_postgres.sql   (esquema base, 31 tablas)
├── DECISIONES_DISENO.md      (este archivo)
├── MEJORAS_FUTURAS.md        (mejoras para próximas versiones)
├── Fabrica V2.bat            (lanzador de uso diario, doble clic)
├── lanzador/                 (iniciar.ps1 + su README; registros NO versionados)
├── docker/                   (Dockerfiles, nginx, init, seed de demo)
├── backend/
│   ├── .env                  (credenciales, NO versionado)
│   ├── migraciones/          (cambios incrementales a la BD, numerados)
│   ├── scripts/              (backup_db.ps1, restore_db.ps1)
│   └── app/
│       ├── database.py, models.py, dependencias.py
│       ├── config.py         (constantes de negocio ajustables)
│       ├── main.py           (ensambla la app, CORS y los routers)
│       ├── rutas/             (endpoints de la API, un archivo por dominio)
│       └── servicios/        (lógica de negocio, un archivo por área)
└── frontend/
    ├── (config de Vite, package.json, etc.)
    └── src/
        ├── App.jsx           (coordinador + rutas de React Router)
        ├── api.js            (acceso centralizado al backend)
        ├── formato.js         (fmtMoneda/fmtNumero, separador de miles)
        ├── componentes/       (piezas reutilizables: SelectorBuscable,
        │                       MenuCategoria, TablaFiltrable...)
        └── paginas/          (una pantalla por archivo)
```
