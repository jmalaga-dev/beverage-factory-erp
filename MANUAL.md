# Manual de uso — Fábrica V2

Guía práctica de la aplicación: qué hace cada pantalla, en qué orden se carga
una semana normal y cómo resolver las dudas y los errores más comunes.

> Todos los nombres y montos de este manual son **ejemplos inventados**. El
> repositorio es público: aquí no van datos reales del negocio.

---

## 1. Ideas clave (leer primero)

| Concepto | Qué significa en la app |
|---|---|
| **Lote** | Cada compra de materia prima y cada producción es un lote con su propio stock y costo. Todo lo que se consume o vende sale de un lote concreto. |
| **FIFO** | "Primero en entrar, primero en salir". Los botones *FIFO* eligen solos los lotes más antiguos con stock, así no hay que buscarlos a mano. |
| **Cuentas** | De dónde sale o adónde entra el dinero. Hay billeteras con **rol** Fábrica, Casa u Otra (banco, etc.). |
| **Reparto por prioridad** | En las tablas de varias compras o varios gastos, y en el pago a trabajadores, no se elige la cuenta a mano: se gasta primero una billetera hasta agotarla y después la otra (compras, pagos y gastos de fábrica: Fábrica → Casa; gastos familiares: Casa → Fábrica). Una línea (o un pago) que cruza el límite se paga entre las dos. |
| **Reparto 70/30 de la venta** | El ingreso de una venta va 100 % a Fábrica hasta recuperar la inversión del producto; después se reparte 70 % Fábrica / 30 % Casa. |
| **Fecha para nuevos registros** | La caja de fecha arriba de todo. Vacía = hoy. Si pones otra fecha, **todo** lo que registres después se guarda con esa fecha. |
| **Deshabilitar en vez de borrar** | Lo que ya tiene historial (una materia prima con compras, un cliente con ventas) no se borra: se deshabilita y desaparece de los desplegables. |
| **Nunca borrar, registrar el evento** | Un error en algo ya usado no se "edita": se corrige con un evento nuevo (devolución, merma, reproceso, anulación). |

### La fecha global, con cuidado

Sirve para pasar datos atrasados (p. ej. el lunes cargas lo del sábado):

1. Arriba, en **Fecha para nuevos registros**, elige la fecha del día que vas a cargar.
2. Mientras no sea la fecha de hoy, aparece una **franja de color fija arriba**
   ("Registrando con fecha …, no hoy"). Naranja = fecha pasada, rojo = futura.
3. La fecha **se mantiene aunque recargues la página**.
4. Al terminar, pulsa **volver a hoy** (en la franja o junto a la caja).

Si la franja no está, se está registrando con la fecha de hoy.

---

## 2. Una semana normal, en orden

El orden importa: cada paso usa lo que cargó el anterior.

1. **Fecha global** en el día que vas a cargar (si no es hoy).
2. **Compras** de materia prima de ese día.
3. **Jornadas**: horas de cada trabajador ese día.
4. **Prod. Intermedia** (si hubo): consume materia prima y horas.
5. **Prod. Terminada**: consume intermedios, materia prima directa y horas.
6. **Ventas** del día.
7. **Gastos** del día (familiares y de fábrica).
8. Repetir 1–7 para cada día atrasado, **en orden cronológico**.
9. Fin de semana:
   - **Cierre producción** con *Desde* = lunes y *Hasta* = sábado de esa semana.
   - **Pagos** a trabajadores.
   - **Balance → Tomar foto ahora** (foto semanal).
10. Fin de mes: **Cierre de mes** (registrar y pagar luz, agua, etc. y prorratear).

---

## 3. Pantalla por pantalla

El menú tiene cinco grupos, cada uno con su color: **Configurar** gris
azulado, **Producción** verde azulado, **Ventas** azul, **Finanzas** violeta y
**Cierre** rojizo. La pantalla abierta toma el color de su grupo (borde de
arriba, títulos y la ubicación, p. ej. "PRODUCCIÓN › COMPRAS"), así se sabe
dónde se está sin leer. Cada formulario va en una tarjeta y su botón de
guardar es el único lleno de color.

### Configurar

- **Catálogos**: materias primas, trabajadores, productos intermedios y
  terminados, grupos de gasto, cuentas, gastos extra del mes. Cada tabla se
  puede editar, deshabilitar o (si no tiene historial) eliminar. La ⭐
  (destacado) sube un ítem al principio de los desplegables.
  - No se puede crear ni renombrar una materia prima con un nombre que ya
    existe (sin importar mayúsculas). Si la existente está deshabilitada,
    rehabilítala en vez de crear otra.
  - En **Grupos**, marcar *Cierre prod.* hace que los gastos de ese grupo se
    repartan entre los lotes en el cierre de producción.
- **Proveedores**: quién vende qué materia prima. Una compra **exige**
  proveedor, así que una materia nueva necesita al menos uno. Incluye una
  comparación de precios entre proveedores.
- **Activos**: bienes de la fábrica (equipos, etc.) para el patrimonio.

### Producción

- **Compras**: tres formas de cargar.
  - *Registrar compra*: una compra, eligiendo cuenta. Puede ser **a crédito**
    (pagas una parte, el resto queda como deuda con el proveedor) o **pedido
    pendiente** (pagado pero aún no llegó; entra al stock al "recibirlo").
  - *Varias compras a la vez (tabla)*: una línea por materia; la cuenta se
    asigna sola por prioridad.
  - *Compra dividida (pliego)*: un solo pago repartido entre varias materias
    según cantidad × factor (p. ej. un pliego de etiquetas de varios productos).
  - Al elegir materia y proveedor se **sugiere** la cantidad y el precio de la
    última compra. Si ya escribiste cantidad o precio, la sugerencia **no los
    reemplaza**: aparece al lado con un botón *usar*.
  - **Aviso de precio fuera de rango**: si el precio por unidad queda 3 veces
    más caro o más barato que lo normal para esa materia (la mediana de las
    compras del último año), aparece un aviso naranja al lado del precio, y
    al registrar se pide confirmar. Casi siempre es una cantidad en otra
    unidad (kg en vez de g) o un cero de más o de menos. No bloquea: si el
    precio es real, se confirma y listo.
  - *Compras con precio sospechoso* (al final, plegable): las compras ya
    registradas con un precio fuera de lo normal, o en 0, con su contexto. Se
    marcan **Dudosa** (error de carga: deja de contar en la simulación, la
    comparación de proveedores y el precio sugerido) o **Correcta** (el
    precio es real). Ninguna de las dos cambia el stock, el dinero ni los
    costos ya calculados. *Quitar* deshace la marca.
- **Jornadas**: horas por trabajador y día (una por una o en tabla, como pase
  de lista). Horas y trabajador se pueden editar, o la jornada eliminarse,
  mientras no se hayan usado en una producción ni pagado.
- **Recetas**: plantilla de insumos para un producto intermedio (pre-llena la
  producción).
- **Simulación**: costo estimado de un producto nuevo antes de producirlo.
- **Prod. Intermedia / Prod. Terminada**: elegir producto y cantidad, agregar
  los insumos (a mano o por FIFO) y las horas. Muestra el costo en vivo. Una
  producción **intacta** (nada consumido ni vendido de ella) se puede
  **Eliminar** desde la tabla, y eso devuelve los insumos y las horas.
- **Absorción**: utensilios, equipos o feriados cuyo costo se reparte entre las
  próximas N botellas producidas.
- **Mermas**: pérdidas o ajustes de inventario, y limpieza de residuos de stock.
- **Cierre producción**: reparte las **horas en standby** y los **gastos de
  fábrica** de un rango de fechas entre los lotes terminados de ese rango que
  todavía no tienen trabajo. Primero *Ver reparto* (vista previa), después
  confirmar. Se puede volver a correr sin duplicar: lo ya repartido no se toca.
  La fecha del cierre es el **Hasta** del rango.

### Ventas

- **Clientes**: alta y edición; se buscan por nombre, celular o licorería.
  Sectores = zonas de reparto.
- **Ventas**:
  1. Elegir cliente.
  2. Agregar productos: por lote (desplegable) o por **FIFO** (producto +
     cantidad en paquetes/botellas; elige los lotes solo).
  3. El precio por defecto es el último que pagó ese cliente; si nunca compró
     ese producto, el sugerido (costo + margen).
  4. Taxi/delivery: se resta del ingreso y se prorratea por botella.
  5. Revisar ganancia, margen %, markup % y el reparto Fábrica/Casa, y pulsar
     **REGISTRAR VENTA**.
  - *Ventas registradas* trae por defecto el **último mes** (cambiar *Ventas
    desde / hasta* para ver más), con la venta más nueva arriba.
  - **Repetir**: en *Ventas registradas*, el botón *Repetir* de una fila carga
    ese cliente, productos, cantidades, precios y taxi en el formulario **sin
    registrar nada**. Los lotes se vuelven a elegir por FIFO con el stock de
    hoy (si el lote original se acabó, toma el siguiente). Si no alcanza el
    stock, lo avisa. Se edita y se registra como cualquier venta.
- **Devoluciones y Reproceso**: devolver (total o parcial) una venta y decidir
  qué pasa con el producto devuelto; o reprocesar stock sin devolución.

### Finanzas

- **Pagos**: pago a trabajadores; muestra cuánto se le debe por las jornadas
  pendientes. El pago sale primero de la Billetera Fábrica y, si no alcanza,
  el resto de la Billetera Casa (un pago puede quedar partido entre las dos);
  la pantalla muestra de dónde va a salir antes de pagar. La casilla *Sacar
  todo de una cuenta elegida* permite pagar entero desde otra cuenta (p. ej.
  el banco).
- **Gastos**:
  - *Registrar gasto*: uno, eligiendo cuenta. Si lo pagó otra persona entero,
    marcar *Lo pagó otra persona* y poner **su nombre**.
  - *Varios gastos a la vez (tabla)*: elegir tipo (familiar o de fábrica) y
    agregar líneas; la cuenta se asigna sola por prioridad.
    - **Pagado por otra persona, todo o una parte**: marcar el casillero, poner
      **quién** (nombre) y **cuánto pagó**. Vacío = todo. Si pagó menos que el
      monto, la línea se parte en dos: la parte externa (no toca tus cuentas) y
      el resto, que sale de tus billeteras por prioridad.
      *Ejemplo:* camisas por 250, Ana pagó 200 → línea externa de 200 (Ana) +
      línea propia de 50.
  - *Gastos ya registrados*: historial por rango de fechas.
- **Transferencias**: mover dinero entre cuentas propias, o registrar un
  **ingreso externo** (aporte de alguien de fuera). Un ingreso se puede anular.
- **Deudas**: deuda simple, préstamo (entra dinero) y pagos/amortización.

### Cierre

- **Cierre de mes**: cargar el monto real de cada gasto del mes, pagarlos, y
  prorratear el total entre los productos según las horas-hombre de ese mes.
  Un pago se puede anular mientras el mes no esté prorrateado.
- **Balance**: compara la última foto con el estado actual. **Tomar foto
  ahora** congela el balance (usa la fecha global si está puesta).
- **Comparar cierres**: informe entre dos fotos de balance.

---

## 4. Cómo hago…

**…para cargar una semana atrasada?** Fecha global en el primer día, cargar
todo ese día, pasar al siguiente, y así. Al final, *volver a hoy*. Ver §2.

**…para repetir el pedido de un cliente?** Ventas → *Ventas registradas* →
*Repetir* en la venta anterior → ajustar → *REGISTRAR VENTA*.

**…para vender sin buscar lotes a mano?** En Ventas usar el selector
*Producto (FIFO)* con la cantidad: agrega las líneas de los lotes más antiguos.

**…para cargar un gasto que pagó otra persona en parte?** Gastos → tabla →
casillero *pagó otra persona* → nombre + cuánto pagó (ver §3, Finanzas).

**…para comprar algo a crédito?** Compras → casillero *A crédito* → monto que
pagas ahora. La diferencia queda como deuda con el proveedor (ver Deudas).

**…para comprar una materia prima nueva?** Catálogos → Materias primas →
crearla. Proveedores → asignarle al menos un proveedor. Recién ahí aparece en
Compras.

**…para dejar de usar una materia prima, producto o cliente?** Deshabilitarlo
en su catálogo. El historial queda intacto.

**…para saber cuánto stock hay?** Compras → *Stock por lote* (materia prima);
Devoluciones → *Stock de producto terminado por lote*; los selectores de
producción y venta también muestran el stock de cada lote.

**…para pagar a un trabajador?** Pagos → elegir trabajador (muestra lo que se
le debe) → monto → revisar de qué billetera(s) sale → PAGAR. Para sacarlo de
otra cuenta, marcar *Sacar todo de una cuenta elegida* y elegirla.

---

## 5. Corregir errores

| Error | Cómo se corrige |
|---|---|
| Horas o trabajador equivocado en una jornada | Jornadas → *Editar* (solo si todavía no se usó en una producción ni se pagó). |
| Fecha equivocada en una jornada | Jornadas → *Eliminar* y cargarla de nuevo con la fecha global correcta (misma condición). |
| Producción mal cargada, todavía sin usar | Prod. Terminada / Intermedia → *Eliminar* → cargarla de nuevo. |
| Producción ya vendida o consumida | No se elimina: devolución, merma o reproceso. |
| Venta mal cargada | Devoluciones → devolver la venta (total o parcial) y registrar la correcta. |
| Ingreso externo duplicado | Transferencias → *Anular*. |
| Pago de gasto del mes equivocado | Cierre de mes → *Anular pago* (antes de prorratear). |
| Compra con precio o cantidad mal tipeados, ya registrada | Compras → *Compras con precio sospechoso* → **Dudosa**, con una nota. La compra no se edita (su lote ya puede estar en costos cerrados): solo deja de contar en las estadísticas de precio. |
| Materia prima duplicada | Avisar para unificarla (se pasan las compras a una y se deshabilita la otra). Desde ahora la app no deja crear nombres repetidos. |
| Producción o cierre con fecha equivocada | **No hay botón en la app**: es una corrección en la base de datos (siempre con respaldo previo). Para evitarlo, ver §1, *La fecha global*. |

**Antes de cualquier corrección en la base de datos**, hacer un respaldo
(`backend/scripts/respaldar.bat`; restaurar con `restaurar.bat`. Ver MEJORAS_FUTURAS 8.3).

---

## 6. Para desarrollo (y para Claude)

Esta sección es el atajo para responder preguntas sin releer el proyecto.

- **Arquitectura:** PostgreSQL → `backend/app/models.py` (SQLAlchemy) →
  `backend/app/servicios/*.py` (lógica) → `backend/app/rutas/*.py` (FastAPI) →
  `frontend/src/paginas/Pagina*.jsx` (React + Vite). Migraciones SQL en
  `backend/migraciones/` (numeradas).
- **Pantalla → archivo:** la ruta `/ventas` es `PaginaVentas.jsx`, que llama a
  `rutas/ventas.py`, que usa `servicios/ventas.py`. Mismo patrón en todas.
  El menú está en `frontend/src/App.jsx` (`categorias`).
- **Estilos:** colores como tokens en `frontend/src/index.css` (éxito,
  aviso, error, apagado, info, superficie y `--grupo-*`, en claro y oscuro);
  reglas en `frontend/src/App.css` (encabezado, menú, `.pantalla`, tablas,
  `.tarjeta`, `.boton-principal`). Nada de colores sueltos en `style={{}}`:
  usar `var(--error)` etc. Columnas numéricas de una tabla suelta:
  `className="num-c3"`.
- **Piezas reutilizables:** `SelectorBuscable`, `SelectorFifo`,
  `TablaFiltrable` (con `acciones`), `InputCalculo` (acepta operaciones como
  `500*0.25`), `CantidadPaquetes`, `FechaGlobal` (contexto + localStorage),
  `AvisoPrecio` (`useRangosPrecio` + aviso de precio fuera de rango, 5.2).
- **Reglas de negocio documentadas:** `DECISIONES_DISENO.md`. Historial de
  mejoras y bugs, con su porqué: `MEJORAS_FUTURAS.md` (numeradas, p. ej. 10.34).
- **Correr:** backend `cd backend && python -m uvicorn app.main:app --reload --port 8013`
  (:8013); frontend `cd frontend && npm run dev` (:8012). Demo: `docker compose up --build` (:8015).
- **Probar escrituras:** nunca contra `fabrica_V2`. Restaurar un dump en
  `fabrica_V2_pruebas` y levantar otro uvicorn con `DB_NAME=fabrica_V2_pruebas`
  en otro puerto. Herramientas de PostgreSQL en `C:\Program Files\PostgreSQL\18\bin\`.
- **Datos reales:** solo en `datos_reales/` (gitignoreado). Nada de montos ni
  nombres reales en código, comentarios o docs.
