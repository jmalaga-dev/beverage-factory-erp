import { useState, useEffect } from 'react'
import { apiGet, apiPost } from '../api'
import SelectorBuscable from '../componentes/SelectorBuscable'
import SelectorFifo from '../componentes/SelectorFifo'
import CantidadPaquetes, { totalBotellas } from '../componentes/CantidadPaquetes'
import { useFechaGlobal } from '../componentes/FechaGlobal'
import TablaFiltrable from '../componentes/TablaFiltrable'
import InputCalculo from '../componentes/InputCalculo'
import { fmtBs, fmtMoneda, fmtNumero } from '../formato'
import { evaluar } from '../calculo'
import { hoyISO, haceDiasISO } from '../fechas'

// Columnas del historial de ventas (tabla plegable con buscador, mejora item 7:
// la lista crece mucho y solo se consulta puntualmente, no en cada carga).
// "Ingreso" es lo que realmente entró (neto), no lo que pagó el cliente: así la
// columna coincide con los movimientos de caja de esa venta. El taxi va al lado
// —no restado— para que lo cobrado sea una SUMA (ingreso + taxi) y no haya que
// restar cada vez. Guion cuando no hubo taxi, que es la mayoría de las filas.
const columnasVentas = [
  { key: 'id_venta', label: 'Venta' },
  { key: 'cliente', label: 'Cliente' },
  { key: 'fecha', label: 'Fecha' },
  { key: 'lineas', label: 'Líneas' },
  { key: 'total', label: 'Ingreso', formato: (v) => fmtMoneda(v) },
  { key: 'taxi', label: 'Taxi', formato: (v) => (v ? fmtMoneda(v) : '—') },
]

function PaginaVentas() {
  const { fechaParaEnviar } = useFechaGlobal()
  const [clientes, setClientes] = useState([])
  const [lotes, setLotes] = useState([])       // lotes de producto terminado con stock
  const [ventas, setVentas] = useState([])     // ventas registradas (del rango)
  // Rango del historial, como en Gastos: traer las miles de ventas de una vez
  // hacía lenta la pantalla, y lo que se busca casi siempre es lo reciente
  // (p. ej. la última venta de un cliente para Repetirla).
  const [histDesde, setHistDesde] = useState(haceDiasISO(30))
  const [histHasta, setHistHasta] = useState(hoyISO())

  const [idCliente, setIdCliente] = useState('')

  // La lista de líneas de la venta. El dinero NO se asigna a una cuenta a mano:
  // se reparte 70/30 entre Fábrica y Casa según recuperación de inversión (2.C).
  const [lineas, setLineas] = useState([])   // [{id_produccion, cantidad, precio_real}]

  // Campos temporales para agregar una línea. La cantidad se carga en
  // paquetes + botellas sueltas (6.13); el total en botellas es derivado.
  const [linProd, setLinProd] = useState('')
  const [linCantidadPaquetes, setLinCantidadPaquetes] = useState('')
  const [linCantidad, setLinCantidad] = useState('')
  const [linPrecio, setLinPrecio] = useState('')

  // Margen mínimo de ganancia (% sobre el precio de venta), editable acá (6.12).
  const [margen, setMargen] = useState('35')

  // Taxi/delivery: SOLO cálculo en pantalla (6.12). No mueve caja.
  const [taxi, setTaxi] = useState('')

  // Vista previa del reparto 70/30 Fábrica/Casa (2.C), recalculada por el backend.
  const [reparto, setReparto] = useState(null)

  // Último precio al que ESTE cliente compró cada producto (mejora 10.4). Mapa
  // { id_producto: precio }. Es el precio por defecto de la línea; si el
  // producto no está en el mapa (nunca se lo vendimos a este cliente), se cae
  // al precio sugerido.
  const [ultimosPrecios, setUltimosPrecios] = useState({})

  const [mensaje, setMensaje] = useState('')

  function precioSugerido(lote) {
    const m = (parseFloat(margen) || 0) / 100
    const porMargen = m < 1 ? Math.round((lote.costo_unitario / (1 - m)) * 100) / 100 : lote.costo_unitario
    return Math.round(Math.max(lote.precio_recomendado, porMargen) * 100) / 100
  }

  // Precio por defecto de una línea: el último que le vendimos a este cliente
  // de ese producto; si no hay, el sugerido (mejora 10.4).
  function precioDefault(lote) {
    const ultimo = ultimosPrecios[lote.id_producto]
    return ultimo != null ? ultimo : precioSugerido(lote)
  }

  // Texto de un cliente en el selector: nombre + apellido, y licorería/celular
  // entre paréntesis si los tiene, para poder buscarlo y distinguirlo de otro
  // cliente con el mismo nombre (mejora 10.9). SelectorBuscable filtra sobre
  // este mismo texto, así que basta con incluir los campos para que también
  // se pueda buscar por celular o licorería.
  function textoCliente(c) {
    const nombreCompleto = `${c.nombre}${c.apellido ? ' ' + c.apellido : ''}`
    const extra = [c.licoreria, c.celular].filter(Boolean).join(' · ')
    return extra ? `${nombreCompleto} (${extra})` : nombreCompleto
  }

  function cargarHistorial() {
    const params = new URLSearchParams()
    if (histDesde) params.set('desde', histDesde)
    if (histHasta) params.set('hasta', histHasta)
    apiGet(`/ventas?${params}`).then(setVentas).catch(console.error)
  }

  function cargar() {
    apiGet('/clientes').then(setClientes).catch(console.error)
    apiGet('/lotes-producto-terminado').then(setLotes).catch(console.error)
    cargarHistorial()
  }

  useEffect(() => { cargar() }, [])
  useEffect(() => { cargarHistorial() }, [histDesde, histHasta])

  // Cargar los últimos precios de este cliente al elegirlo (mejora 10.4).
  useEffect(() => {
    if (idCliente === '') { setUltimosPrecios({}); return }
    apiGet(`/ultimo-precio-cliente/${idCliente}`).then(setUltimosPrecios).catch(() => setUltimosPrecios({}))
  }, [idCliente])

  // Recalcular el reparto 70/30 cada vez que cambian las líneas o el taxi (lo
  // resuelve el backend, misma lógica que al registrar: reparte el NETO —
  // bruto menos taxi por botella— acumulando el saldo línea por línea).
  useEffect(() => {
    if (lineas.length === 0) { setReparto(null); return }
    apiPost('/ventas/preview-reparto', {
      lineas: lineas.map((l) => ({ id_produccion: l.id_produccion, cantidad: l.cantidad, precio_real: precioNum(l) })),
      taxi: taxiNum,
    }).then(setReparto).catch(() => setReparto(null))
  }, [lineas, taxi])

  // El precio por línea se guarda como TEXTO crudo (precio_texto), no como
  // número: la caja acepta operaciones (ej. "100/12", item 11) y si el estado
  // fuera el número evaluado, tipear "/" lo perdía al instante (el controlled
  // input se reformateaba a "100" en cada tecla). `precioNum` deriva el valor
  // numérico donde se necesite calcular; NaN (expresión a medias) cuenta 0.
  const precioNum = (l) => { const v = evaluar(l.precio_texto); return Number.isNaN(v) ? 0 : v }

  const productos = []
  const vistos = new Set()
  for (const l of lotes) {
    if (!vistos.has(l.id_producto)) {
      vistos.add(l.id_producto)
      productos.push({
        id_producto: l.id_producto,
        nombre_producto: l.nombre_producto,
        botellas_por_paquete: l.botellas_por_paquete,
      })
    }
  }

  function yaUsadoDeLote(idLote) {
    return lineas.filter((l) => l.id_produccion === idLote).reduce((s, l) => s + l.cantidad, 0)
  }

  function agregarLinea() {
    if (linProd === '' || linCantidadTotal <= 0 || linPrecio === '') {
      setMensaje('Completa lote, cantidad y precio')
      return
    }
    if (Number.isNaN(evaluar(linPrecio))) { setMensaje('El precio no es una operación válida'); return }
    const lote = lotes.find((l) => l.id_produccion === parseInt(linProd))
    const yaUsado = yaUsadoDeLote(parseInt(linProd))
    if (lote && yaUsado + linCantidadTotal > lote.stock) {
      setMensaje(`Ese lote solo tiene ${fmtNumero(lote.stock)} en stock${yaUsado > 0 ? ` (ya agregaste ${fmtNumero(yaUsado)})` : ''}`)
      return
    }
    setLineas([...lineas, {
      id_produccion: parseInt(linProd),
      cantidad: linCantidadTotal,
      precio_texto: linPrecio,
    }])
    setLinProd(''); setLinCantidadPaquetes(''); setLinCantidad(''); setLinPrecio('')
    setMensaje('')
  }

  // Resolver por FIFO: agrega una línea por cada lote sugerido, con su precio
  // sugerido. Descuenta lo ya comprometido en las líneas actuales.
  function agregarPorFifo(idProducto, asignaciones) {
    let pendiente = asignaciones.reduce((s, a) => s + a.cantidad, 0)
    const nuevas = []
    for (const a of asignaciones) {
      if (pendiente <= 0) break
      const lote = lotes.find((l) => l.id_produccion === a.id_lote)
      if (!lote) continue
      const disponible = lote.stock - yaUsadoDeLote(a.id_lote)
      const usar = Math.round(Math.min(pendiente, disponible) * 1e6) / 1e6
      if (usar <= 0) continue
      nuevas.push({ id_produccion: a.id_lote, cantidad: usar, precio_texto: String(precioDefault(lote)) })
      pendiente -= usar
    }
    if (nuevas.length === 0) {
      setMensaje('Ese producto ya está todo comprometido en las líneas actuales (sin stock libre)')
      return
    }
    setLineas([...lineas, ...nuevas])
    setMensaje(pendiente > 0.0001
      ? `Se agregó lo disponible; faltan ${fmtNumero(pendiente, 2)} (ya comprometidos en otras líneas o sin stock)`
      : '')
  }

  // Repetir una venta anterior: carga cliente, productos, cantidades, precios y
  // taxi en el formulario SIN registrar nada, para editar y confirmar. Los lotes
  // NO se copian: cada producto se vuelve a resolver por FIFO con el stock de
  // hoy, porque el lote de aquella venta puede estar agotado o tener menos.
  async function repetirVenta(idVenta) {
    if (lineas.length > 0 && !window.confirm('Esto reemplaza las líneas que estás armando. ¿Seguir?')) return
    try {
      const v = await apiGet(`/ventas/${idVenta}`)
      // Agrupar por producto (una venta pudo salir de varios lotes del mismo
      // producto); el precio es el de la primera línea de ese producto.
      const porProducto = new Map()
      for (const l of v.lineas) {
        const g = porProducto.get(l.id_producto)
        if (g) g.cantidad += l.cantidad
        else porProducto.set(l.id_producto, { cantidad: l.cantidad, precio: l.precio_real, nombre: l.nombre_producto })
      }
      const nuevas = []
      const faltantes = []
      for (const [idProducto, g] of porProducto) {
        const r = await apiGet(`/fifo/TERMINADO/${idProducto}?cantidad=${g.cantidad}`)
        for (const a of r.asignaciones) {
          nuevas.push({ id_produccion: a.id_lote, cantidad: a.cantidad, precio_texto: String(g.precio) })
        }
        if (r.faltante > 0.0001) faltantes.push(`${g.nombre}: faltan ${fmtNumero(r.faltante)}`)
      }
      // Un cliente ya elegido se respeta: el caso típico es otro cliente que
      // pide lo mismo, y pisarlo registraba la venta a nombre del primero.
      // El taxi va con el cliente, así que solo se copia si también se copia él.
      const conservaCliente = idCliente !== '' && idCliente !== String(v.id_cliente)
      if (!conservaCliente) {
        setIdCliente(String(v.id_cliente))
        setTaxi(v.taxi ? String(v.taxi) : '')
      }
      setLineas(nuevas)
      setMensaje(`Venta ${idVenta} cargada para editar — todavía NO está registrada.`
        + (conservaCliente ? ' Se mantuvo el cliente que ya habías elegido.' : '')
        + (faltantes.length ? ` Sin stock suficiente → ${faltantes.join('; ')}` : ''))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      setMensaje(e.message)
    }
  }

  function quitarLinea(i) { setLineas(lineas.filter((_, idx) => idx !== i)) }

  function cambiarPrecioLinea(i, valor) {
    setLineas(lineas.map((l, idx) => (idx === i ? { ...l, precio_texto: valor } : l)))
  }

  function elegirProducto(id) {
    setLinProd(id)
    // Limpiar la cantidad: un valor en paquetes pertenece al tamaño de paquete
    // del lote anterior, y arrastrarlo daría un total distinto del tecleado.
    setLinCantidadPaquetes(''); setLinCantidad('')
    const lote = lotes.find((x) => x.id_produccion === parseInt(id))
    if (lote) setLinPrecio(precioDefault(lote))
  }

  function registrarVenta() {
    if (idCliente === '') { setMensaje('Elige un cliente'); return }
    if (lineas.length === 0) { setMensaje('Agrega al menos una línea'); return }
    if (lineas.some((l) => Number.isNaN(evaluar(l.precio_texto)))) {
      setMensaje('Hay un precio de línea con una operación inválida'); return
    }

    apiPost('/ventas', {
      id_cliente: parseInt(idCliente),
      // El taxi SÍ se envía (item 8): baja el ingreso neto que entra y se
      // reparte 70/30. reparto 70/30 = default en el backend.
      lineas: lineas.map((l) => ({ id_produccion: l.id_produccion, cantidad: l.cantidad, precio_real: evaluar(l.precio_texto) })),
      taxi: taxiNum,
      fecha: fechaParaEnviar,
    })
      .then(() => {
        setMensaje('Venta registrada correctamente')
        setIdCliente('')
        setLineas([])
        setTaxi('')
        cargar()
      })
      .catch((e) => setMensaje(e.message))
  }

  function nombreLote(id) {
    const l = lotes.find((x) => x.id_produccion === id)
    return l ? `${l.nombre_producto} - Lote ${id}` : `Lote ${id}`
  }
  function costoDeLote(id) {
    const l = lotes.find((x) => x.id_produccion === id)
    return l ? l.costo_unitario : null
  }

  const loteEnCurso = linProd !== '' ? lotes.find((x) => x.id_produccion === parseInt(linProd)) : null
  const precioBajoCosto = loteEnCurso && linPrecio !== '' && !Number.isNaN(evaluar(linPrecio)) && evaluar(linPrecio) < loteEnCurso.costo_unitario
  // Total en botellas de la línea en curso (6.13): derivado, nunca estado.
  const bppEnCurso = loteEnCurso ? loteEnCurso.botellas_por_paquete : 1
  const linCantidadTotal = totalBotellas(linCantidadPaquetes, linCantidad, bppEnCurso)

  // ----- Cálculos de la venta (ganancia + prorrateo de taxi) -----
  // El taxi acepta operaciones (item 11): NaN (vacío o expresión a medias) cuenta 0.
  const taxiEval = evaluar(taxi)
  const taxiNum = Number.isNaN(taxiEval) ? 0 : taxiEval
  // Botellas de TODA la venta (para prorratear el taxi). Nombre explicito
  // para no chocar con el helper importado totalBotellas() de 6.13.
  const totalBotellasVenta = lineas.reduce((s, l) => s + l.cantidad, 0)
  const taxiPorBotella = totalBotellasVenta > 0 ? taxiNum / totalBotellasVenta : 0
  const hayTaxi = taxiNum > 0

  const filas = lineas.map((l) => {
    const lote = lotes.find((x) => x.id_produccion === l.id_produccion)
    const precioReal = precioNum(l)
    const costo = costoDeLote(l.id_produccion) ?? 0
    const sugerido = lote ? precioSugerido(lote) : costo
    const ingreso = l.cantidad * precioReal
    const gananciaBruta = (precioReal - costo) * l.cantidad
    const taxiLinea = l.cantidad * taxiPorBotella
    const gananciaNeta = gananciaBruta - taxiLinea
    const pct = ingreso > 0 ? (gananciaBruta / ingreso) * 100 : 0
    const costoLinea = costo * l.cantidad
    const pctMarkup = costoLinea > 0 ? (gananciaBruta / costoLinea) * 100 : 0
    return {
      ...l, precio_real: precioReal, costo, sugerido, ingreso, gananciaBruta, taxiLinea, gananciaNeta, pct, pctMarkup,
      bpp: lote ? lote.botellas_por_paquete : 1,
      bajoCosto: precioReal < costo,
    }
  })

  const totIngreso = filas.reduce((s, f) => s + f.ingreso, 0)
  const totCosto = filas.reduce((s, f) => s + f.costo * f.cantidad, 0)
  const totBruta = filas.reduce((s, f) => s + f.gananciaBruta, 0)
  const totNeta = totBruta - taxiNum
  const gananciaFinal = hayTaxi ? totNeta : totBruta
  // Margen: % sobre precio de venta. Markup: % sobre costo (11.x, a pedido del usuario).
  const pctPonderado = totIngreso > 0 ? (gananciaFinal / totIngreso) * 100 : 0
  const pctMarkupPonderado = totCosto > 0 ? (gananciaFinal / totCosto) * 100 : 0

  return (
    <div>
      <section className="tarjeta">
        <h2>Registrar venta</h2>

        <div>
          <SelectorBuscable
            opciones={clientes.filter((c) => c.habilitado)}
            valor={idCliente}
            onCambiar={setIdCliente}
            obtenerId={(c) => c.id_cliente}
            obtenerTexto={textoCliente}
            placeholder="-- Cliente (nombre, celular o licorería) --"
          />
        </div>

        <div style={{ margin: '0.5rem 0' }}>
          <label>
            Margen sugerido:{' '}
            <input type="number" value={margen} onChange={(e) => setMargen(e.target.value)}
              style={{ width: '4rem' }} /> %
          </label>
          <span style={{ marginLeft: '0.5rem', color: 'var(--apagado)', fontSize: '0.85em' }}>
            (precio sugerido = mayor entre el recomendado y costo/(1−margen))
          </span>
        </div>

        {/* Agregar línea de venta */}
        <h3>Agregar producto a la venta</h3>
        <div>
          <SelectorBuscable
            opciones={lotes}
            valor={linProd}
            onCambiar={elegirProducto}
            obtenerId={(l) => l.id_produccion}
            obtenerTexto={(l) => `${l.nombre_producto} - Lote ${l.id_produccion} (stock: ${fmtNumero(l.stock)} | costo: ${fmtBs(l.costo_unitario)} | sugerido: ${fmtBs(precioSugerido(l))})`}
            placeholder="-- Lote de producto --"
          />
          <CantidadPaquetes
            botellasPorPaquete={bppEnCurso}
            paquetes={linCantidadPaquetes}
            botellas={linCantidad}
            onCambiarPaquetes={setLinCantidadPaquetes}
            onCambiarBotellas={setLinCantidad}
          />
          <InputCalculo value={linPrecio} onChange={setLinPrecio} placeholder="Precio de venta" decimales={2} />
          <button onClick={agregarLinea}>Agregar línea</button>
        </div>

        {precioBajoCosto && (
          <p style={{ color: 'var(--error)' }}>
            ⚠ El precio ({fmtBs(evaluar(linPrecio))}) es menor al costo del lote ({fmtBs(loteEnCurso.costo_unitario)})
          </p>
        )}

        {/* Resolver por FIFO: llena varias líneas de golpe */}
        <SelectorFifo
          origen="TERMINADO"
          opciones={productos}
          obtenerId={(p) => p.id_producto}
          obtenerTexto={(p) => p.nombre_producto}
          placeholder="-- Producto (FIFO) --"
          onResolver={agregarPorFifo}
          obtenerBotellasPorPaquete={(p) => p.botellas_por_paquete}
        />

        {/* Líneas de la venta como tabla */}
        {lineas.length > 0 && (
          <table className="num-c2 num-c3 num-c4 num-c5 num-c6 num-c7 num-c8 num-c9 num-c10" style={{ marginTop: '0.5rem' }}>
            <thead>
              <tr>
                <th>Producto - Lote</th>
                <th>Cant.</th>
                <th>Costo u.</th>
                <th>Precio sugerido</th>
                <th>Precio</th>
                <th>Ganancia línea</th>
                <th>Margen %</th>
                <th>Markup %</th>
                {hayTaxi && <th>Taxi</th>}
                {hayTaxi && <th>Neto</th>}
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={i} style={f.bajoCosto ? { color: 'var(--error)' } : undefined}>
                  <td>{nombreLote(f.id_produccion)}{f.bajoCosto && ' ⚠'}</td>
                  <td style={{ textAlign: 'right' }}>
                    {fmtNumero(f.cantidad, 2)}
                    {f.bpp > 1 && (
                      <span style={{ color: 'var(--apagado)', fontSize: '0.85em' }}>
                        {' '}({fmtNumero(f.cantidad / f.bpp)} paq)
                      </span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>{fmtMoneda(f.costo)}</td>
                  <td style={{ textAlign: 'right', color: 'var(--apagado)' }}>{fmtMoneda(f.sugerido)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <InputCalculo value={f.precio_texto} onChange={(v) => cambiarPrecioLinea(i, v)}
                      width="5.5rem" style={{ textAlign: 'right' }} decimales={2} />
                  </td>
                  <td style={{ textAlign: 'right' }}>{fmtMoneda(f.gananciaBruta)}</td>
                  <td style={{ textAlign: 'right' }}>{fmtNumero(f.pct, 1)}%</td>
                  <td style={{ textAlign: 'right' }}>{fmtNumero(f.pctMarkup, 1)}%</td>
                  {hayTaxi && <td style={{ textAlign: 'right' }}>{fmtMoneda(f.taxiLinea)}</td>}
                  {hayTaxi && <td style={{ textAlign: 'right', color: f.gananciaNeta < 0 ? 'var(--error)' : undefined }}>{fmtMoneda(f.gananciaNeta)}</td>}
                  <td><button onClick={() => quitarLinea(i)}>quitar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Taxi/delivery: baja el ingreso neto que entra (item 8) */}
        {lineas.length > 0 && (
          <div style={{ margin: '0.5rem 0' }}>
            <label>
              Taxi/delivery (baja lo que entra, se prorratea por botella):{' '}
              <InputCalculo value={taxi} onChange={setTaxi} placeholder="0.00" decimales={2} />
            </label>
            {hayTaxi && (
              <span style={{ marginLeft: '0.5rem', color: 'var(--apagado)' }}>
                = {fmtMoneda(taxiPorBotella)} Bs por botella ({fmtNumero(totalBotellasVenta, 2)} botellas) — entra el neto
              </span>
            )}
          </div>
        )}

        {/* Totales de la venta */}
        {lineas.length > 0 && (
          <div style={{ margin: '0.5rem 0', lineHeight: 1.6 }}>
            <div>Ingreso: <strong>{fmtMoneda(totIngreso)} Bs</strong>{'  ·  '}
              Costo: {fmtMoneda(totCosto)} Bs{'  ·  '}
              Ganancia bruta: {fmtMoneda(totBruta)} Bs</div>
            {hayTaxi && <div>Taxi total: {fmtMoneda(taxiNum)} Bs</div>}
            <div>
              <strong>Ganancia {hayTaxi ? 'neta' : ''}: {fmtMoneda(gananciaFinal)} Bs</strong>
              {'  ·  '}Margen ponderado: <strong>{fmtNumero(pctPonderado, 1)}%</strong>
              {'  ·  '}Markup ponderado: <strong>{fmtNumero(pctMarkupPonderado, 1)}%</strong>
            </div>
          </div>
        )}

        {/* Reparto 70/30 del ingreso entre Fábrica y Casa (2.C) */}
        {reparto && (
          <div style={{ margin: '0.5rem 0', padding: '0.4rem', background: 'var(--exito-bg)' }}>
            <strong>Reparto del ingreso</strong> (100% a Fábrica hasta recuperar la inversión de cada producto; después 70/30):{' '}
            Fábrica <strong>{fmtMoneda(reparto.total_fabrica)} Bs</strong>{'  ·  '}
            Casa <strong>{fmtMoneda(reparto.total_casa)} Bs</strong>
          </div>
        )}

        <button className="boton-principal" onClick={registrarVenta}>REGISTRAR VENTA</button>
        {mensaje && <p>{mensaje}</p>}
      </section>

      <div style={{ margin: '1rem 0 0.3rem' }}>
        <label>
          Ventas desde:{' '}
          <input type="date" value={histDesde} onChange={(e) => setHistDesde(e.target.value)} />
        </label>
        <label style={{ marginLeft: '0.5rem' }}>
          hasta:{' '}
          <input type="date" value={histHasta} onChange={(e) => setHistHasta(e.target.value)} />
        </label>
      </div>
      <TablaFiltrable
        titulo="Ventas registradas"
        filas={ventas}
        columnas={columnasVentas}
        claveOrden="id_venta"
        orden="desc"
        abiertoInicial={true}
        acciones={(v) => <button onClick={() => repetirVenta(v.id_venta)}>Repetir</button>}
      />
    </div>
  )
}

export default PaginaVentas
