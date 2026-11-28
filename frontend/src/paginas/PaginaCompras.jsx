import { useState, useEffect, useRef } from 'react'
import { apiGet, apiPost } from '../api'
import SelectorBuscable from '../componentes/SelectorBuscable'
import TablaFiltrable from '../componentes/TablaFiltrable'
import InputCalculo from '../componentes/InputCalculo'
import { useFechaGlobal } from '../componentes/FechaGlobal'
import AvisoPrecio, { useRangosPrecio, fueraDeRango, textoFueraDeRango } from '../componentes/AvisoPrecio'
import PreciosSospechosos from '../componentes/PreciosSospechosos'
import { fmtBs, fmtMoneda, fmtNumero } from '../formato'
import { evaluar } from '../calculo'
import { textoTramos, estaPartida, esCreditoTotal } from '../tramos'

function PaginaCompras() {
  const { fechaParaEnviar } = useFechaGlobal()
  const [materias, setMaterias] = useState([])
  const [cuentas, setCuentas] = useState([])
  const [stockGeneral, setStockGeneral] = useState([])
  const [lotes, setLotes] = useState([])

  // Campos del formulario
  const [idMateria, setIdMateria] = useState('')
  const [idCuenta, setIdCuenta] = useState('')
  const [cantidad, setCantidad] = useState('')
  const [precioTotal, setPrecioTotal] = useState('')
  // De dónde salió la cantidad/precio sugeridos, para que se vea que son un
  // valor por defecto editable y no un dato en firme (6.7).
  const [origenSugerencia, setOrigenSugerencia] = useState('')
  // Si el usuario ya escribió cantidad o precio, la sugerencia de la última
  // compra NO los pisa: queda aparte con un botón "usar". Antes, elegir el
  // proveedor después de tipear reemplazaba lo escrito sin avisar. Es un ref
  // (no estado) porque solo lo leen los efectos, no el render.
  const editadoRef = useRef(false)
  const [sugerencia, setSugerencia] = useState(null)   // { cantidad, precio, origen } sin aplicar

  // Proveedores activos de la materia elegida (mejora 5.1). Segun cuantos
  // haya: 0 -> bloquear y pedir registrar; 1 -> autoseleccion; >1 -> elegir.
  const [proveedores, setProveedores] = useState([])
  const [idProveedor, setIdProveedor] = useState('')

  // Compra a credito / pedido pendiente (mejora 5.1 ampliacion)
  const [aCredito, setACredito] = useState(false)       // pago parcial
  const [montoPagado, setMontoPagado] = useState('')
  const [pendiente, setPendiente] = useState(false)      // aun no llego
  const [pedidos, setPedidos] = useState([])

  const [mensaje, setMensaje] = useState('')

  // ----- Registrar VARIAS compras a la vez, como tabla: cada línea es una
  // compra independiente (su propia materia, cantidad, precio y proveedor).
  // La cuenta de cada línea NO se elige a mano: se gasta primero la cuenta
  // Fábrica, línea por línea, hasta que ya no alcanza, y de ahí en adelante
  // sale de Casa (ver preview en vivo desde /compras-lote/preview). -----
  const [loteLineas, setLoteLineas] = useState([])   // [{id_materia_prima, nombreMateria, cantidad, precioTotal, id_proveedor, nombreProveedor}]
  const [loteMateria, setLoteMateria] = useState('')
  const [loteCantidad, setLoteCantidad] = useState('')
  const [lotePrecioTotal, setLotePrecioTotal] = useState('')
  const [loteProveedores, setLoteProveedores] = useState([])
  const [loteIdProveedor, setLoteIdProveedor] = useState('')
  const loteEditadoRef = useRef(false)                     // mismo criterio que editadoRef
  const [loteSugerencia, setLoteSugerencia] = useState(null)
  // Crédito y pedido pendiente de la línea que se está armando. Antes la tabla
  // forzaba contado y recibido, así que una compra a crédito había que cargarla
  // aparte en el formulario simple: la comodidad de la tabla se perdía justo en
  // la compra menos cómoda.
  const [loteACredito, setLoteACredito] = useState(false)
  const [loteMontoPagado, setLoteMontoPagado] = useState('')
  const [lotePendiente, setLotePendiente] = useState(false)
  const [lotePreview, setLotePreview] = useState(null)   // { asignaciones, total_fabrica, total_casa, saldo_fabrica, saldo_casa }
  const [lotePreviewError, setLotePreviewError] = useState('')
  const [loteMensaje, setLoteMensaje] = useState('')

  // ----- Compra dividida por proporción (mejora 3.8): un pliego se reparte
  // entre varias materias primas segun factor x cantidad (ej. area). -----
  const [divIdCuenta, setDivIdCuenta] = useState('')
  const [divPrecioTotal, setDivPrecioTotal] = useState('')
  const [divLineas, setDivLineas] = useState([])   // [{id_materia_prima, cantidad, factor}]
  const [divMateria, setDivMateria] = useState('')
  const [divCantidad, setDivCantidad] = useState('')
  const [divFactor, setDivFactor] = useState('')
  const [divProveedores, setDivProveedores] = useState([])   // interseccion de proveedores activos
  const [divIdProveedor, setDivIdProveedor] = useState('')
  const [divACredito, setDivACredito] = useState(false)
  const [divMontoPagado, setDivMontoPagado] = useState('')
  const [divPendiente, setDivPendiente] = useState(false)
  const [divMensaje, setDivMensaje] = useState('')

  // Cargar todos los datos que la pantalla necesita
  function cargarDatos() {
    apiGet('/materias-primas').then(setMaterias).catch(console.error)
    apiGet('/cuentas').then(setCuentas).catch(console.error)
    apiGet('/stock-materia-prima').then(setStockGeneral).catch(console.error)
    apiGet('/lotes-compra').then(setLotes).catch(console.error)
    apiGet('/pedidos-pendientes').then(setPedidos).catch(console.error)
  }

  useEffect(() => {
    cargarDatos()
  }, [])

  // Cuando cambia la materia prima, traer sus proveedores activos
  useEffect(() => {
    if (idMateria === '') {
      setProveedores([])
      setIdProveedor('')
      return
    }
    apiGet(`/proveedores-por-materia/${idMateria}`)
      .then((provs) => {
        setProveedores(provs)
        // Autoseleccion si hay exactamente uno
        setIdProveedor(provs.length === 1 ? String(provs[0].id_proveedor) : '')
      })
      .catch(console.error)
  }, [idMateria])

  // Predeterminar cantidad y precio con los de la ÚLTIMA compra de esa materia
  // a ese proveedor (mejora 10.3). Solo con ambos elegidos; si no hay historial
  // de ese par, no toca nada. Son valores por defecto: se pueden editar.
  // Se dispara con la MATERIA sola, sin esperar al proveedor (6.7): así ya
  // hay una sugerencia apenas se elige qué comprar. Si además hay proveedor,
  // se afina a la última compra de ese par, que es más específica.
  // Aplica la sugerencia solo si cantidad/precio siguen sin tocar; si no, la
  // deja ofrecida al lado.
  function sugerir(cant, precio, origen) {
    if (editadoRef.current) { setSugerencia({ cantidad: cant, precio, origen }); return }
    setCantidad(String(cant))
    setPrecioTotal(String(precio))
    setOrigenSugerencia(origen)
    setSugerencia(null)
  }

  useEffect(() => {
    if (idMateria === '') { setOrigenSugerencia(''); setSugerencia(null); return }

    // Respaldo general: la última compra de esa materia con cualquiera. Es el
    // único que funciona con el historial migrado del excel, donde las 2454
    // compras tienen Id_Proveedor en NULL.
    const general = () => apiGet(`/ultimo-precio-materia/${idMateria}`).then((u) => {
      if (u.precio_unitario == null) { setOrigenSugerencia(''); return }
      sugerir(u.cantidad, u.precio_total, `la última compra (${u.fecha})`)
    })

    if (idProveedor === '') { general().catch(console.error); return }

    apiGet(`/ultima-compra/${idMateria}/${idProveedor}`)
      .then((r) => {
        if (r.hay) {
          sugerir(r.cantidad, r.precio_total, 'la última compra a este proveedor')
          return
        }
        return general()
      })
      .catch(console.error)
  }, [idMateria, idProveedor])

  // Las cajas de cantidad/precio aceptan operaciones (ej. "500*0.25"): se
  // evalúan con evaluar() en vez de parseFloat, que se cortaba en el operador.
  // `n0` convierte un NaN (caja vacía o expresión a medias) en 0 para los
  // cálculos en vivo; el envío valida el NaN aparte.
  const n0 = (t) => { const v = evaluar(t); return Number.isNaN(v) ? 0 : v }
  const cantidadNum = evaluar(cantidad)
  const precioTotalNum = evaluar(precioTotal)

  // Cuánto se paga ahora: si es a crédito, el monto pagado; si no, el total.
  const pagoAhora = aCredito ? n0(montoPagado) : n0(precioTotal)
  const faltante = n0(precioTotal) - pagoAhora
  const nombreProveedorSel = proveedores.find((p) => p.id_proveedor === parseInt(idProveedor))?.nombre

  // Unidad de la materia elegida (Kg, L...), para rotular el campo cantidad.
  // Una por sección: las tres cargan una materia distinta al mismo tiempo.
  const unidadDe = (id) => materias.find((m) => m.id_materia_prima === parseInt(id))?.unidad
  const unidadMateria = unidadDe(idMateria)
  const unidadLoteMateria = unidadDe(loteMateria)
  const unidadDivMateria = unidadDe(divMateria)

  // Precio por unidad de lo que se está cargando. Es el número con el que se
  // compara si una compra salió cara o barata (el total solo no dice nada:
  // depende de cuánto se compró). Derivado, nunca estado.
  const precioUnitarioCalculado = (() => {
    const c = cantidadNum
    const p = precioTotalNum
    if (!c || !p || c <= 0 || Number.isNaN(c) || Number.isNaN(p)) return null
    return p / c
  })()

  // Rango normal de precio de cada materia en pantalla (mejora 5.2), para
  // avisar de un precio mal tipeado ANTES de registrarlo. Una sola caché
  // para las tres secciones.
  const rangoDe = useRangosPrecio(
    [idMateria, loteMateria, ...loteLineas.map((l) => l.id_materia_prima),
      ...divLineas.map((l) => l.id_materia_prima)],
    fechaParaEnviar,
  )
  // Precio unitario de la línea de la tabla que se está armando.
  const loteUnitarioCalculado = (() => {
    const c = evaluar(loteCantidad)
    const p = evaluar(lotePrecioTotal)
    if (!c || c <= 0 || Number.isNaN(c) || Number.isNaN(p) || lotePrecioTotal === '') return null
    return p / c
  })()

  // No bloquea: pregunta. Devuelve true si se puede seguir. `avisos` son
  // los textos de las líneas fuera de rango (vacío = nada que preguntar).
  function confirmarPrecios(avisos) {
    if (avisos.length === 0) return true
    return window.confirm(
      'Precio fuera de lo normal:\n\n' + avisos.map((a) => `• ${a}`).join('\n') +
      '\n\n¿Registrar igual? (Cancelar para revisar cantidad y precio)'
    )
  }

  // Cuando cambia la materia elegida para agregar una línea a la tabla,
  // traer sus proveedores activos (mismo patron que el formulario simple)
  useEffect(() => {
    if (loteMateria === '') {
      setLoteProveedores([])
      setLoteIdProveedor('')
      return
    }
    apiGet(`/proveedores-por-materia/${loteMateria}`)
      .then((provs) => {
        setLoteProveedores(provs)
        setLoteIdProveedor(provs.length === 1 ? String(provs[0].id_proveedor) : '')
      })
      .catch(console.error)
  }, [loteMateria])

  // Mismo prefill de última compra (mejora 10.3) para la línea de la tabla.
  // Igual que el formulario simple: si nunca se le compró a ese proveedor,
  // cae a la última compra de la materia con cualquiera (el histórico migrado
  // no tiene proveedor). `vigente` descarta la respuesta de una materia que
  // ya se cambió por otra.
  useEffect(() => {
    if (loteMateria === '' || loteIdProveedor === '') { setLoteSugerencia(null); return }
    let vigente = true
    const aplicar = (cantidad, precio, origen) => {
      if (!vigente) return
      if (loteEditadoRef.current) { setLoteSugerencia({ cantidad, precio, origen }); return }
      setLoteCantidad(String(cantidad))
      setLotePrecioTotal(String(precio))
      setLoteSugerencia(null)
    }
    apiGet(`/ultima-compra/${loteMateria}/${loteIdProveedor}`)
      .then((r) => {
        if (r.hay) return aplicar(r.cantidad, r.precio_total, 'Última compra a este proveedor')
        return apiGet(`/ultimo-precio-materia/${loteMateria}`).then((u) => {
          if (u.precio_unitario != null) aplicar(u.cantidad, u.precio_total, `Última compra (${u.fecha})`)
        })
      })
      .catch(console.error)
    return () => { vigente = false }
  }, [loteMateria, loteIdProveedor])

  function agregarLineaLote() {
    if (loteMateria === '' || loteCantidad === '' || lotePrecioTotal === '') {
      setLoteMensaje('Completa materia, cantidad y precio total de la línea'); return
    }
    if (loteProveedores.length === 0) {
      setLoteMensaje('Esta materia prima no tiene proveedores. Regístrale uno en Proveedores antes de comprar.'); return
    }
    if (loteIdProveedor === '') {
      setLoteMensaje('Elige de qué proveedor se compró esta línea'); return
    }
    const cantLinea = evaluar(loteCantidad)
    const precioLinea = evaluar(lotePrecioTotal)
    if (Number.isNaN(cantLinea) || Number.isNaN(precioLinea)) {
      setLoteMensaje('Revisa la cantidad y el precio: la operación no es válida'); return
    }
    // Mismas dos validaciones que el formulario simple, para que el error salga
    // al agregar la línea y no recién al registrar todo el lote.
    const pagadoLinea = loteACredito ? evaluar(loteMontoPagado) : precioLinea
    if (loteACredito) {
      if (loteMontoPagado === '' || Number.isNaN(pagadoLinea) || pagadoLinea < 0) {
        setLoteMensaje('Indica cuánto se paga ahora de esa línea (0 o más)'); return
      }
      if (pagadoLinea > precioLinea) {
        setLoteMensaje('El monto pagado de la línea no puede superar su precio total'); return
      }
    }
    const materia = materias.find((m) => m.id_materia_prima === parseInt(loteMateria))
    const proveedor = loteProveedores.find((p) => p.id_proveedor === parseInt(loteIdProveedor))
    setLoteLineas([...loteLineas, {
      id_materia_prima: parseInt(loteMateria),
      nombreMateria: materia ? materia.descripcion : loteMateria,
      cantidad: cantLinea,
      precioTotal: precioLinea,
      id_proveedor: parseInt(loteIdProveedor),
      nombreProveedor: proveedor ? proveedor.nombre : '',
      // null = contado (el backend paga el precio entero), igual que en el
      // formulario simple.
      montoPagado: loteACredito ? pagadoLinea : null,
      pendiente: lotePendiente,
    }])
    setLoteMateria(''); setLoteCantidad(''); setLotePrecioTotal('')
    setLoteProveedores([]); setLoteIdProveedor(''); setLoteMensaje('')
    loteEditadoRef.current = false; setLoteSugerencia(null)
    // Crédito y pendiente NO se limpian, por el mismo motivo que "quién pagó"
    // en la tabla de gastos: cuando vienen, vienen varias seguidas del mismo
    // proveedor y en las mismas condiciones.
  }
  function quitarLineaLote(i) { setLoteLineas(loteLineas.filter((_, idx) => idx !== i)) }

  // Forma en que el backend espera cada linea. Un solo lugar para que la
  // vista previa sea fiel a lo que se va a registrar (mismo criterio que la
  // tabla de gastos).
  function lineaLoteParaApi(l) {
    return {
      id_materia_prima: l.id_materia_prima,
      cantidad: l.cantidad,
      precio_total: l.precioTotal,
      id_proveedor: l.id_proveedor,
      monto_pagado: l.montoPagado,
      recibida: !l.pendiente,
    }
  }

  // Cuanto se paga AHORA por una linea: a credito lo indicado, si no el precio.
  // Es lo que drena la billetera, y por lo tanto lo que suma en el reparto.
  const pagoAhoraLinea = (l) => (l.montoPagado === null ? l.precioTotal : l.montoPagado)
  const deudaLinea = (l) => l.precioTotal - pagoAhoraLinea(l)

  // Deuda de la linea que se esta armando, para avisar antes de agregarla.
  const faltanteLinea = n0(lotePrecioTotal) - (loteACredito ? n0(loteMontoPagado) : n0(lotePrecioTotal))
  const nombreProveedorLoteSel = loteProveedores.find((p) => p.id_proveedor === parseInt(loteIdProveedor))?.nombre

  // Sumas en vivo. Son tres numeros distintos y conviene no confundirlos: el
  // precio total es lo que cuestan las compras, el pago es lo que sale de las
  // billeteras hoy, y la deuda es la diferencia que queda con los proveedores.
  const loteTotalGeneral = loteLineas.reduce((s, l) => s + l.precioTotal, 0)
  const loteTotalPagado = loteLineas.reduce((s, l) => s + pagoAhoraLinea(l), 0)
  const loteTotalDeuda = loteTotalGeneral - loteTotalPagado

  // Preview en vivo: de que cuenta sale cada linea (Fabrica primero, Casa
  // despues), calculado por el backend para no duplicar la logica de saldos.
  useEffect(() => {
    if (loteLineas.length === 0) {
      setLotePreview(null); setLotePreviewError(''); return
    }
    apiPost('/compras-lote/preview', {
      lineas: loteLineas.map(lineaLoteParaApi),
    })
      .then((r) => { setLotePreview(r); setLotePreviewError('') })
      .catch((e) => { setLotePreview(null); setLotePreviewError(e.message) })
  }, [loteLineas])

  function registrarComprasLote() {
    if (loteLineas.length === 0) { setLoteMensaje('Agrega al menos una línea'); return }
    if (lotePreviewError) { setLoteMensaje(lotePreviewError); return }
    const avisos = loteLineas
      .map((l) => {
        const t = textoFueraDeRango(rangoDe(l.id_materia_prima), l.precioTotal / l.cantidad, unidadDe(l.id_materia_prima))
        return t && `${l.nombreMateria}: ${t}`
      })
      .filter(Boolean)
    if (!confirmarPrecios(avisos)) return
    apiPost('/compras-lote', {
      lineas: loteLineas.map(lineaLoteParaApi),
      fecha: fechaParaEnviar,
    })
      .then((r) => {
        setLoteMensaje(r.mensaje || 'Compras registradas correctamente')
        setLoteLineas([])
        setLotePreview(null)
        cargarDatos()
      })
      .catch((e) => setLoteMensaje(e.message))
  }

  // ----- Compra dividida (mejora 3.8): el proveedor debe vender TODAS las
  // materias primas de las líneas cargadas, así que se calcula la
  // intersección de sus proveedores activos (uno por línea, cruzados). -----
  useEffect(() => {
    if (divLineas.length === 0) {
      setDivProveedores([]); setDivIdProveedor('')
      return
    }
    const idsUnicos = [...new Set(divLineas.map((l) => l.id_materia_prima))]
    Promise.all(idsUnicos.map((id) => apiGet(`/proveedores-por-materia/${id}`)))
      .then((listas) => {
        const interseccion = listas.reduce((acc, lista) => {
          const ids = new Set(lista.map((p) => p.id_proveedor))
          return acc.filter((p) => ids.has(p.id_proveedor))
        }, listas[0] || [])
        setDivProveedores(interseccion)
        setDivIdProveedor(interseccion.length === 1 ? String(interseccion[0].id_proveedor) : '')
      })
      .catch(console.error)
  }, [divLineas])

  function agregarLineaDividida() {
    if (divMateria === '' || divCantidad === '' || divFactor === '') {
      setDivMensaje('Completa materia, cantidad y factor de la línea'); return
    }
    if (divLineas.some((l) => l.id_materia_prima === parseInt(divMateria))) {
      setDivMensaje('Esa materia prima ya está en la lista'); return
    }
    const cantDiv = evaluar(divCantidad)
    const factorDiv = evaluar(divFactor)
    if (Number.isNaN(cantDiv) || Number.isNaN(factorDiv)) {
      setDivMensaje('Revisa la cantidad y el factor: la operación no es válida'); return
    }
    setDivLineas([...divLineas, {
      id_materia_prima: parseInt(divMateria),
      cantidad: cantDiv,
      factor: factorDiv,
    }])
    setDivMateria(''); setDivCantidad(''); setDivFactor(''); setDivMensaje('')
  }
  function quitarLineaDividida(i) { setDivLineas(divLineas.filter((_, idx) => idx !== i)) }

  // Reparto en vivo: SOLO por factor (proporción = factor/factor_total). La
  // cantidad no pesa en el reparto, solo sirve para el precio unitario y
  // para registrar el lote correctamente.
  const divPrecioTotalNum = evaluar(divPrecioTotal)
  const divFactorTotal = divLineas.reduce((s, l) => s + l.factor, 0)
  const divPreview = divLineas.map((l) => {
    const proporcion = divFactorTotal > 0 ? l.factor / divFactorTotal : 0
    const precioAsignado = divPrecioTotal !== '' ? proporcion * n0(divPrecioTotal) : 0
    const precioUnitario = l.cantidad > 0 ? precioAsignado / l.cantidad : 0
    return { ...l, proporcion, precioAsignado, precioUnitario }
  })
  const divPagoAhora = divACredito ? n0(divMontoPagado) : n0(divPrecioTotal)
  const divFaltante = n0(divPrecioTotal) - divPagoAhora
  const divNombreProveedorSel = divProveedores.find((p) => p.id_proveedor === parseInt(divIdProveedor))?.nombre

  function nombreMateriaDiv(id) {
    const m = materias.find((x) => x.id_materia_prima === id)
    return m ? m.descripcion : id
  }

  function registrarCompraDividida() {
    if (divLineas.length === 0) { setDivMensaje('Agrega al menos una línea'); return }
    if (divIdCuenta === '' || divPrecioTotal === '') { setDivMensaje('Completa cuenta y precio total'); return }
    if (Number.isNaN(divPrecioTotalNum)) { setDivMensaje('El precio total del pliego no es una operación válida'); return }
    if (divProveedores.length === 0) {
      setDivMensaje('Ningún proveedor vende TODAS estas materias primas. Revisa Proveedores.'); return
    }
    if (divIdProveedor === '') { setDivMensaje('Elige de qué proveedor se compró el pliego'); return }
    if (divACredito) {
      if (divMontoPagado === '' || divPagoAhora < 0) { setDivMensaje('Indica cuánto se paga ahora (0 o más)'); return }
      if (divPagoAhora > divPrecioTotalNum) { setDivMensaje('El monto pagado no puede superar el precio total'); return }
    }
    const cuenta = cuentas.find((c) => c.id_cuenta === parseInt(divIdCuenta))
    if (cuenta && divPagoAhora > cuenta.saldo) {
      setDivMensaje(`Saldo insuficiente: la cuenta tiene ${fmtBs(cuenta.saldo)} y el pago es de ${fmtBs(divPagoAhora)}`); return
    }
    const avisosDiv = divPreview
      .map((l) => {
        const t = textoFueraDeRango(rangoDe(l.id_materia_prima), l.precioUnitario, unidadDe(l.id_materia_prima))
        return t && `${nombreMateriaDiv(l.id_materia_prima)}: ${t}`
      })
      .filter(Boolean)
    if (!confirmarPrecios(avisosDiv)) return

    apiPost('/compras-divididas', {
      id_cuenta: parseInt(divIdCuenta),
      precio_total: divPrecioTotalNum,
      lineas: divLineas,
      id_proveedor: parseInt(divIdProveedor),
      monto_pagado: divACredito ? divPagoAhora : null,
      recibida: !divPendiente,
      fecha: fechaParaEnviar,
    })
      .then((r) => {
        setDivMensaje(r.mensaje || 'Compra dividida registrada correctamente')
        setDivIdCuenta(''); setDivPrecioTotal(''); setDivLineas([])
        setDivIdProveedor(''); setDivACredito(false); setDivMontoPagado(''); setDivPendiente(false)
        cargarDatos()
      })
      .catch((e) => setDivMensaje(e.message))
  }

  function registrarCompra() {
    if (idMateria === '' || idCuenta === '' || cantidad === '' || precioTotal === '') {
      setMensaje('Completa todos los campos')
      return
    }
    if (Number.isNaN(cantidadNum) || Number.isNaN(precioTotalNum)) {
      setMensaje('Revisa la cantidad y el precio: la operación no es válida')
      return
    }

    // Proveedor obligatorio (mejora 5.1)
    if (proveedores.length === 0) {
      setMensaje('Esta materia prima no tiene proveedores. Regístrale uno en la pantalla de Proveedores antes de comprar.')
      return
    }
    if (idProveedor === '') {
      setMensaje('Elige de qué proveedor se compró')
      return
    }

    if (aCredito) {
      if (montoPagado === '' || pagoAhora < 0) {
        setMensaje('Indica cuánto se paga ahora (0 o más)')
        return
      }
      if (pagoAhora > parseFloat(precioTotal)) {
        setMensaje('El monto pagado no puede superar el precio total')
        return
      }
    }

    // Aviso local de saldo insuficiente sobre lo que se paga AHORA
    const cuenta = cuentas.find((c) => c.id_cuenta === parseInt(idCuenta))
    if (cuenta && pagoAhora > cuenta.saldo) {
      setMensaje(`Saldo insuficiente: la cuenta tiene ${fmtBs(cuenta.saldo)} y el pago es de ${fmtBs(pagoAhora)}`)
      return
    }

    const aviso = textoFueraDeRango(rangoDe(idMateria), precioTotalNum / cantidadNum, unidadMateria)
    if (!confirmarPrecios(aviso ? [aviso] : [])) return

    apiPost('/compras', {
      id_materia_prima: parseInt(idMateria),
      id_cuenta: parseInt(idCuenta),
      cantidad: cantidadNum,
      precio_total: precioTotalNum,
      id_proveedor: parseInt(idProveedor),
      // Solo se manda monto_pagado cuando es a credito; si no, el backend paga total
      monto_pagado: aCredito ? pagoAhora : null,
      recibida: !pendiente,
      fecha: fechaParaEnviar,
    })
      .then((r) => {
        setMensaje(r.mensaje || 'Compra registrada correctamente')
        setIdMateria('')
        setIdCuenta('')
        setCantidad('')
        setPrecioTotal('')
        editadoRef.current = false
        setSugerencia(null)
        setProveedores([])
        setIdProveedor('')
        setACredito(false)
        setMontoPagado('')
        setPendiente(false)
        cargarDatos()   // recargar todo: stock, lotes y pedidos cambiaron
      })
      .catch((e) => setMensaje(e.message))
  }

  function recibirPedido(idCompra) {
    apiPost(`/compras/${idCompra}/recibir`, {})
      .then(() => { setMensaje('Pedido recibido, el stock ya está disponible'); cargarDatos() })
      .catch((e) => setMensaje(e.message))
  }

  // Helper: nombre de una materia prima por su id (para la tabla de lotes)
  function nombreMateria(id) {
    const m = materias.find((x) => x.id_materia_prima === id)
    return m ? m.descripcion : id
  }

  return (
    <div>
      <section className="tarjeta">
        <h2>Registrar compra</h2>

        <div>
          <SelectorBuscable
            opciones={materias.filter((m) => m.habilitado)}
            valor={idMateria}
            onCambiar={(v) => { editadoRef.current = false; setSugerencia(null); setIdMateria(v) }}
            obtenerId={(m) => m.id_materia_prima}
            obtenerTexto={(m) => m.descripcion}
            placeholder="-- Materia prima --"
          />

          <SelectorBuscable
            opciones={cuentas.filter((c) => c.habilitado)}
            valor={idCuenta}
            onCambiar={setIdCuenta}
            obtenerId={(c) => c.id_cuenta}
            obtenerTexto={(c) => `${c.nombre} (saldo: ${fmtBs(c.saldo)})`}
            placeholder="-- Cuenta --"
          />

          {/* Proveedor (mejora 5.1): solo aparece desplegable si hay mas de uno.
              Con uno, ya quedo autoseleccionado. Con ninguno, se avisa. */}
          {idMateria !== '' && proveedores.length === 0 && (
            <span style={{ color: 'var(--error)' }}>
              Sin proveedores para esta materia — regístrale uno en Proveedores.
            </span>
          )}
          {proveedores.length === 1 && (
            <span>Proveedor: {proveedores[0].nombre}</span>
          )}
          {proveedores.length > 1 && (
            <SelectorBuscable
              opciones={proveedores}
              valor={idProveedor}
              onCambiar={setIdProveedor}
              obtenerId={(p) => p.id_proveedor}
              obtenerTexto={(p) => p.nombre}
              placeholder="-- Proveedor --"
            />
          )}

          {/* Etiquetas visibles, no solo placeholder: el placeholder desaparece
              en cuanto el campo tiene valor, así que al autocompletar (6.7) se
              perdía la única pista de cuál era cuál. La unidad y el "Bs" salen
              del catálogo, para no tener que adivinar en qué se mide. */}
          <label style={{ marginLeft: '0.4rem' }}>
            Cantidad{unidadMateria ? ` (${unidadMateria})` : ''}:{' '}
            <InputCalculo value={cantidad} onChange={(v) => { editadoRef.current = true; setCantidad(v) }} placeholder="Cantidad" />
          </label>
          <label style={{ marginLeft: '0.4rem' }}>
            Precio total (Bs):{' '}
            <InputCalculo value={precioTotal} onChange={(v) => { editadoRef.current = true; setPrecioTotal(v) }} placeholder="Precio total" />
          </label>
          {precioUnitarioCalculado && (
            <span style={{ marginLeft: '0.4rem', color: 'var(--apagado)', fontSize: '0.85em' }}>
              = {fmtBs(precioUnitarioCalculado)} por {unidadMateria || 'unidad'}{' '}
            </span>
          )}
          {cantidadNum > 0 && precioTotal !== '' && (
            <AvisoPrecio rango={rangoDe(idMateria)} unitario={precioTotalNum / cantidadNum} unidad={unidadMateria} />
          )}
          {origenSugerencia && !sugerencia && (
            <span style={{ marginLeft: '0.4rem', color: 'var(--apagado)', fontSize: '0.85em' }}>
              (sugerido según {origenSugerencia} — editable)
            </span>
          )}
          {sugerencia && (
            <span style={{ marginLeft: '0.4rem', color: 'var(--apagado)', fontSize: '0.85em' }}>
              Según {sugerencia.origen}: {fmtNumero(sugerencia.cantidad)} por {fmtBs(sugerencia.precio)}{' '}
              <button onClick={() => {
                setCantidad(String(sugerencia.cantidad)); setPrecioTotal(String(sugerencia.precio))
                setOrigenSugerencia(sugerencia.origen); setSugerencia(null); editadoRef.current = false
              }}>usar</button>
            </span>
          )}

          {/* Compra a credito / pedido pendiente (mejora 5.1 ampliacion) */}
          <div style={{ marginTop: '0.5rem' }}>
            <label>
              <input type="checkbox" checked={aCredito}
                onChange={(e) => { setACredito(e.target.checked); if (!e.target.checked) setMontoPagado('') }} />
              {' '}A crédito (pago solo una parte ahora)
            </label>
            {aCredito && (
              <span style={{ marginLeft: '0.5rem' }}>
                <InputCalculo value={montoPagado} onChange={setMontoPagado} placeholder="Monto pagado ahora" />
                {precioTotal !== '' && faltante > 0 && (
                  <span style={{ color: 'var(--aviso)' }}>
                    {' '}Se creará deuda de {fmtBs(faltante)}
                    {nombreProveedorSel ? ` a ${nombreProveedorSel}` : ''}
                  </span>
                )}
              </span>
            )}
          </div>
          <div>
            <label>
              <input type="checkbox" checked={pendiente}
                onChange={(e) => setPendiente(e.target.checked)} />
              {' '}Pedido pendiente (aún no llega — no entra al stock hasta recibirlo)
            </label>
          </div>

          <button className="boton-principal" onClick={registrarCompra}>Registrar compra</button>
        </div>

        {mensaje && <p>{mensaje}</p>}
      </section>

      {/* Registrar varias compras a la vez, como tabla: cada linea es una
          compra independiente. La cuenta se asigna sola: Fabrica primero,
          Casa despues. */}
      <section className="tarjeta">
        <h2>Registrar varias compras a la vez (tabla)</h2>
        <p style={{ fontSize: '0.85em', color: 'var(--apagado)', marginTop: 0 }}>
          Agrega una línea por cada materia prima que compraste. La cuenta de
          pago se asigna sola: primero se gasta <strong>Fábrica</strong> línea
          por línea hasta que ya no alcanza, y de ahí en adelante se paga con
          <strong> Casa</strong>. Cada línea puede ir <strong>a crédito</strong> o
          como <strong>pedido pendiente</strong>, igual que en el formulario de
          arriba. Ojo con el crédito: lo que gasta la billetera es lo que se paga
          <strong> ahora</strong>, así que el reparto se calcula sobre eso; una
          línea que se paga entera a crédito no toca ninguna cuenta.
        </p>
        <div>
          {/* Agregar línea */}
          <div>
            <SelectorBuscable
              opciones={materias.filter((m) => m.habilitado)}
              valor={loteMateria}
              onCambiar={(v) => { loteEditadoRef.current = false; setLoteSugerencia(null); setLoteMateria(v) }}
              obtenerId={(m) => m.id_materia_prima}
              obtenerTexto={(m) => m.descripcion}
              placeholder="-- Materia prima --"
            />
            {/* Proveedor ANTES de cantidad/precio: la última compra a ese
                proveedor sugiere ambos valores, así que se elige primero. */}
            {loteMateria !== '' && loteProveedores.length === 0 && (
              <span style={{ color: 'var(--error)' }}>
                {' '}Sin proveedores para esta materia — regístrale uno en Proveedores.
              </span>
            )}
            {loteProveedores.length === 1 && (
              <span> Proveedor: {loteProveedores[0].nombre}</span>
            )}
            {loteProveedores.length > 1 && (
              <SelectorBuscable
                opciones={loteProveedores}
                valor={loteIdProveedor}
                onCambiar={setLoteIdProveedor}
                obtenerId={(p) => p.id_proveedor}
                obtenerTexto={(p) => p.nombre}
                placeholder="-- Proveedor --"
              />
            )}
            <label style={{ marginLeft: '0.4rem' }}>
              Cantidad{unidadLoteMateria ? ` (${unidadLoteMateria})` : ''}:{' '}
              <InputCalculo value={loteCantidad} onChange={(v) => { loteEditadoRef.current = true; setLoteCantidad(v) }} placeholder="Cantidad" />
            </label>
            <label style={{ marginLeft: '0.4rem' }}>
              Precio total (Bs):{' '}
              <InputCalculo value={lotePrecioTotal} onChange={(v) => { loteEditadoRef.current = true; setLotePrecioTotal(v) }} placeholder="Precio total" />
            </label>
            <AvisoPrecio rango={rangoDe(loteMateria)} unitario={loteUnitarioCalculado} unidad={unidadLoteMateria} />
            {loteSugerencia && (
              <span style={{ marginLeft: '0.4rem', color: 'var(--apagado)', fontSize: '0.85em' }}>
                {loteSugerencia.origen}: {fmtNumero(loteSugerencia.cantidad)} por {fmtBs(loteSugerencia.precio)}{' '}
                <button onClick={() => {
                  setLoteCantidad(String(loteSugerencia.cantidad)); setLotePrecioTotal(String(loteSugerencia.precio))
                  setLoteSugerencia(null); loteEditadoRef.current = false
                }}>usar</button>
              </span>
            )}
            <button onClick={agregarLineaLote}>Agregar línea</button>
          </div>

          {/* Crédito y pedido pendiente de la línea en curso (los mismos dos
              casilleros del formulario simple, aplicados por línea). */}
          <div style={{ marginTop: '0.3rem', fontSize: '0.9em' }}>
            <label>
              <input type="checkbox" checked={loteACredito}
                onChange={(e) => { setLoteACredito(e.target.checked); if (!e.target.checked) setLoteMontoPagado('') }} />
              {' '}Esta línea a crédito (pago solo una parte ahora)
            </label>
            {loteACredito && (
              <span style={{ marginLeft: '0.5rem' }}>
                <InputCalculo value={loteMontoPagado} onChange={setLoteMontoPagado}
                  placeholder="Monto pagado ahora" />
                {lotePrecioTotal !== '' && faltanteLinea > 0 && (
                  <span style={{ color: 'var(--aviso)' }}>
                    {' '}Se creará deuda de {fmtBs(faltanteLinea)}
                    {nombreProveedorLoteSel ? ` a ${nombreProveedorLoteSel}` : ''}
                  </span>
                )}
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.9em' }}>
            <label>
              <input type="checkbox" checked={lotePendiente}
                onChange={(e) => setLotePendiente(e.target.checked)} />
              {' '}Esta línea es un pedido pendiente (aún no llega — no entra al stock hasta recibirlo)
            </label>
          </div>

          {/* Tabla de líneas cargadas, con la cuenta asignada en vivo */}
          {loteLineas.length > 0 && (
            <table className="num-c2 num-c3 num-c4 num-c5" style={{ marginTop: '0.5rem' }}>
              <thead>
                <tr>
                  <th>Materia prima</th><th>Cant.</th><th>Precio total</th>
                  <th>Paga ahora</th><th>A deuda</th><th>Proveedor</th>
                  <th>Cuenta</th><th>Estado</th><th></th>
                </tr>
              </thead>
              <tbody>
                {loteLineas.map((l, i) => (
                  <tr key={i}>
                    <td>{l.nombreMateria}</td>
                    <td style={{ textAlign: 'right' }}>{fmtNumero(l.cantidad)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoneda(l.precioTotal)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoneda(pagoAhoraLinea(l))}</td>
                    <td style={{ textAlign: 'right', color: deudaLinea(l) > 0 ? 'var(--aviso)' : undefined }}>
                      {deudaLinea(l) > 0 ? fmtMoneda(deudaLinea(l)) : '—'}
                    </td>
                    <td>{l.nombreProveedor}</td>
                    {/* Si la compra cruza el limite de la billetera se paga entre
                        las dos, y eso PARTE el lote en dos compras (una Compra
                        enlaza un solo movimiento). Se avisa acá, antes de
                        confirmar, porque cambia el historial de compras. Una
                        línea pagada entera a crédito no sale de ninguna cuenta:
                        se resalta en verde, igual que las externas en Gastos. */}
                    <td style={
                      esCreditoTotal(lotePreview?.asignaciones?.[i]) ? { background: 'var(--exito-bg)' }
                        : estaPartida(lotePreview?.asignaciones?.[i]) ? { background: 'var(--aviso-bg)' }
                          : {}
                    }>
                      {textoTramos(lotePreview?.asignaciones?.[i])}
                      {estaPartida(lotePreview?.asignaciones?.[i]) && (
                        <div style={{ fontSize: '0.75em', color: 'var(--aviso)' }}>
                          se registra como 2 lotes
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: '0.8em', color: 'var(--aviso)' }}>
                      {l.pendiente && <div>pedido pendiente</div>}
                      {l.montoPagado !== null && <div>a crédito</div>}
                      {fueraDeRango(rangoDe(l.id_materia_prima), l.precioTotal / l.cantidad) && (
                        <div title={textoFueraDeRango(rangoDe(l.id_materia_prima), l.precioTotal / l.cantidad, unidadDe(l.id_materia_prima))}>
                          ⚠ precio fuera de rango
                        </div>
                      )}
                      {!l.pendiente && l.montoPagado === null && !fueraDeRango(rangoDe(l.id_materia_prima), l.precioTotal / l.cantidad) && (
                        <span style={{ color: 'var(--apagado)' }}>—</span>
                      )}
                    </td>
                    <td><button onClick={() => quitarLineaLote(i)}>quitar</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Suma en vivo: total general y cuanto va a cada billetera */}
          {loteLineas.length > 0 && (
            <p style={{ marginTop: '0.5rem' }}>
              <strong>Total comprado: {fmtMoneda(loteTotalGeneral)}</strong>
              {loteTotalDeuda > 0 && (
                <>
                  {' '}— sale hoy de las billeteras: <strong>{fmtMoneda(loteTotalPagado)}</strong>
                  {' '}— queda como deuda: <strong style={{ color: 'var(--aviso)' }}>{fmtMoneda(loteTotalDeuda)}</strong>
                </>
              )}
              {lotePreview && (
                <>
                  {' '}— Fábrica: {fmtMoneda(lotePreview.total_fabrica)} (saldo {fmtMoneda(lotePreview.saldo_fabrica)})
                  {' '}— Casa: {fmtMoneda(lotePreview.total_casa)} (saldo {fmtMoneda(lotePreview.saldo_casa)})
                </>
              )}
            </p>
          )}
          {lotePreviewError && <p style={{ color: 'var(--error)' }}>{lotePreviewError}</p>}

          <button className="boton-principal" onClick={registrarComprasLote} style={{ marginTop: '0.5rem' }}>
            Registrar {loteLineas.length > 0 ? `las ${loteLineas.length} compras` : 'compras'}
          </button>
          {loteMensaje && <p>{loteMensaje}</p>}
        </div>
      </section>

      {/* Compra dividida por proporción (mejora 3.8): un pliego que se
          reparte entre varias materias primas según su factor. */}
      <section className="tarjeta">
        <h2>Compra dividida (pliego)</h2>
        <p style={{ fontSize: '0.85em', color: 'var(--apagado)', marginTop: 0 }}>
          Ej: un pliego de 100 Bs con etiquetas de varios tamaños. El costo se
          reparte <strong>solo por el factor</strong> de cada línea (ej. el área
          que ocupa esa etiqueta en el pliego; para otros repartos, cualquier
          número proporcional). La <strong>cantidad no afecta el reparto</strong>:
          solo sirve para registrar el lote y calcular el precio unitario.
        </p>
        <div>
          <div>
            <SelectorBuscable
              opciones={cuentas.filter((c) => c.habilitado)}
              valor={divIdCuenta}
              onCambiar={setDivIdCuenta}
              obtenerId={(c) => c.id_cuenta}
              obtenerTexto={(c) => `${c.nombre} (saldo: ${fmtBs(c.saldo)})`}
              placeholder="-- Cuenta --"
            />
            <InputCalculo value={divPrecioTotal} onChange={setDivPrecioTotal} placeholder="Precio total del pliego" width="12rem" />
          </div>

          {/* Agregar línea */}
          <div style={{ marginTop: '0.5rem' }}>
            <SelectorBuscable
              opciones={materias.filter((m) => m.habilitado)}
              valor={divMateria}
              onCambiar={setDivMateria}
              obtenerId={(m) => m.id_materia_prima}
              obtenerTexto={(m) => m.descripcion}
              placeholder="-- Materia prima --"
            />
            <label style={{ marginLeft: '0.4rem' }}>
              Cantidad{unidadDivMateria ? ` (${unidadDivMateria})` : ''}:{' '}
              <InputCalculo value={divCantidad} onChange={setDivCantidad} placeholder="Cantidad" width="6rem" />
            </label>
            <label style={{ marginLeft: '0.4rem' }}>
              Factor (ej. área):{' '}
              <InputCalculo value={divFactor} onChange={setDivFactor} placeholder="Factor" width="6rem" />
            </label>
            <button onClick={agregarLineaDividida}>Agregar línea</button>
          </div>

          {/* Reparto en vivo */}
          {divPreview.length > 0 && (
            <table className="num-c2 num-c3 num-c4 num-c5 num-c6" style={{ marginTop: '0.5rem' }}>
              <thead>
                <tr><th>Materia prima</th><th>Cant.</th><th>Factor</th><th>%</th><th>Precio asignado</th><th>Precio unit.</th><th></th></tr>
              </thead>
              <tbody>
                {divPreview.map((l, i) => (
                  <tr key={i}>
                    <td>{nombreMateriaDiv(l.id_materia_prima)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtNumero(l.cantidad)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtNumero(l.factor)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtNumero(l.proporcion * 100, 1)}%</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoneda(l.precioAsignado)}</td>
                    <td style={{ textAlign: 'right' }}
                      title={textoFueraDeRango(rangoDe(l.id_materia_prima), l.precioUnitario, unidadDe(l.id_materia_prima))}>
                      {fmtMoneda(l.precioUnitario)}
                      {divPrecioTotal !== '' && fueraDeRango(rangoDe(l.id_materia_prima), l.precioUnitario) && (
                        <span style={{ color: 'var(--aviso)' }}> ⚠</span>
                      )}
                    </td>
                    <td><button onClick={() => quitarLineaDividida(i)}>quitar</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Proveedor: debe vender TODAS las materias de las líneas cargadas.
              Caja con fondo de color (mejora 10.8, ronda 2): el rótulo de texto
              plano se perdía entre la tabla y los checkboxes; con un fondo
              propio, igual que el aviso de "Reparto del ingreso" en Ventas, no
              se puede pasar por alto. */}
          {divLineas.length > 0 && divProveedores.length === 0 && (
            <p style={{ color: 'var(--error)', marginTop: '0.5rem', padding: '0.4rem', background: 'var(--error-bg)' }}>
              Ningún proveedor vende todas estas materias primas a la vez — regístralo en Proveedores.
            </p>
          )}
          {divProveedores.length === 1 && (
            <div style={{ margin: '0.5rem 0', padding: '0.4rem', background: 'var(--exito-bg)' }}>
              <strong>Proveedor del pliego:</strong> {divProveedores[0].nombre}
            </div>
          )}
          {divProveedores.length > 1 && (
            <div style={{ margin: '0.5rem 0', padding: '0.4rem', background: 'var(--exito-bg)' }}>
              <strong>Proveedor del pliego</strong> (vende todas las materias primas de la lista):{' '}
              <SelectorBuscable
                opciones={divProveedores}
                valor={divIdProveedor}
                onCambiar={setDivIdProveedor}
                obtenerId={(p) => p.id_proveedor}
                obtenerTexto={(p) => p.nombre}
                placeholder="-- Elige el proveedor --"
              />
            </div>
          )}

          {/* Crédito / pedido pendiente (reutiliza 5.1) */}
          <div style={{ marginTop: '0.5rem' }}>
            <label>
              <input type="checkbox" checked={divACredito}
                onChange={(e) => { setDivACredito(e.target.checked); if (!e.target.checked) setDivMontoPagado('') }} />
              {' '}A crédito (pago solo una parte ahora)
            </label>
            {divACredito && (
              <span style={{ marginLeft: '0.5rem' }}>
                <InputCalculo value={divMontoPagado} onChange={setDivMontoPagado} placeholder="Monto pagado ahora" />
                {divPrecioTotal !== '' && divFaltante > 0 && (
                  <span style={{ color: 'var(--aviso)' }}>
                    {' '}Se creará deuda de {fmtBs(divFaltante)}
                    {divNombreProveedorSel ? ` a ${divNombreProveedorSel}` : ''}
                  </span>
                )}
              </span>
            )}
          </div>
          <div>
            <label>
              <input type="checkbox" checked={divPendiente}
                onChange={(e) => setDivPendiente(e.target.checked)} />
              {' '}Pedido pendiente (aún no llega — no entra al stock hasta recibirlo)
            </label>
          </div>

          <button className="boton-principal" onClick={registrarCompraDividida} style={{ marginTop: '0.5rem' }}>Registrar compra dividida</button>
          {divMensaje && <p>{divMensaje}</p>}
        </div>
      </section>

      {/* Pedidos pendientes de recibir (mejora 5.1 ampliacion) */}
      {pedidos.length > 0 && (
        <>
          <h2>Pedidos pendientes de recibir</h2>
          <table className="num-c3 num-c4">
            <thead>
              <tr><th>Pedido</th><th>Materia prima</th><th>Cantidad</th><th>Precio</th><th>Proveedor</th><th>Acción</th></tr>
            </thead>
            <tbody>
              {pedidos.map((p) => (
                <tr key={p.id_compra}>
                  <td>{p.id_compra}</td>
                  <td>{p.nombre_materia}</td>
                  <td className="num">{fmtNumero(p.cantidad)}</td>
                  <td>{fmtMoneda(p.precio_compra)}</td>
                  <td>{p.proveedor || '—'}</td>
                  <td><button onClick={() => recibirPedido(p.id_compra)}>Recibir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {/* Tabla 1: stock general por materia prima */}
      <TablaFiltrable
        titulo="Stock general (sin lote)"
        filas={stockGeneral}
        claveOrden="descripcion"
        abiertoInicial={true}
        columnas={[
          { key: 'descripcion', label: 'Materia prima' },
          { key: 'unidad', label: 'Unidad' },
          { key: 'stock_total', label: 'Stock total', formato: (v) => fmtNumero(v) },
          { key: 'costo_promedio', label: 'Costo promedio', formato: (v) => fmtNumero(v, 4) },
        ]}
      />

      {/* Tabla 2: stock por lote */}
      <h2>Stock por lote</h2>
      <table className="num-c3 num-c4">
        <thead>
          <tr><th>Lote</th><th>Materia prima</th><th>Restante</th><th>Precio lote</th></tr>
        </thead>
        <tbody>
          {lotes.map((l) => (
            <tr key={l.id_compra}>
              <td>{l.id_compra}</td>
              <td>{nombreMateria(l.id_materia_prima)}</td>
              <td>{fmtNumero(l.cantidad_restante)}</td>
              <td>{fmtMoneda(l.precio_compra)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Compras con precio sospechoso (mejora 5.2) */}
      <PreciosSospechosos />
    </div>
  )
}

export default PaginaCompras