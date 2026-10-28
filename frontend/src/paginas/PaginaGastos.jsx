import { useState, useEffect } from 'react'
import { apiGet, apiPost } from '../api'
import SelectorBuscable from '../componentes/SelectorBuscable'
import InputCalculo from '../componentes/InputCalculo'
import TablaFiltrable from '../componentes/TablaFiltrable'
import { useFechaGlobal } from '../componentes/FechaGlobal'
import { fmtBs, fmtMoneda } from '../formato'
import { hoyISO, haceDiasISO } from '../fechas'
import { evaluar } from '../calculo'
import { textoTramos, estaPartida, esExterna } from '../tramos'

function PaginaGastos() {
  const { fechaParaEnviar } = useFechaGlobal()
  const [cuentas, setCuentas] = useState([])
  const [grupos, setGrupos] = useState([])

  const [idCuenta, setIdCuenta] = useState('')
  const [monto, setMonto] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [idGrupo, setIdGrupo] = useState('')
  const [mensaje, setMensaje] = useState('')
  // Gasto cubierto por aporte externo (item 10b): lo pagó otra persona.
  const [pagadoExterno, setPagadoExterno] = useState(false)
  const [quienPago, setQuienPago] = useState('')

  // ----- Registrar VARIOS gastos a la vez, como tabla (misma idea que la
  // tabla de Compras): cada linea es un gasto independiente, y la cuenta se
  // elige sola por prioridad drenando la primera billetera. Para gastos el
  // orden por defecto es al reves que en compras: primero CASA, luego
  // FABRICA. Una linea puede marcarse como pagada por otra persona. -----
  const [loteTipo, setLoteTipo] = useState('FAMILIAR')   // FAMILIAR = Casa->Fabrica, FABRICA = Fabrica->Casa
  const [loteLineas, setLoteLineas] = useState([])   // [{descripcion, monto, id_grupo, nombreGrupo, pagadoExterno, quienPago}]
  const [loteDescripcion, setLoteDescripcion] = useState('')
  const [loteMonto, setLoteMonto] = useState('')
  const [loteIdGrupo, setLoteIdGrupo] = useState('')
  // Pago externo de la linea que se esta armando (bloque D)
  const [lotePagadoExterno, setLotePagadoExterno] = useState(false)
  const [loteQuienPago, setLoteQuienPago] = useState('')
  // Cuánto de la línea pagó esa persona. Vacío = todo. Si es menos que el
  // monto, la línea se parte en dos al agregarla: la parte externa (fuera del
  // reparto) y el resto, que sale de tus cuentas por prioridad como cualquier
  // otra línea. Antes era todo o nada, y el monto terminaba tecleado en el
  // campo "quién pagó".
  const [loteMontoExterno, setLoteMontoExterno] = useState('')
  const [lotePreview, setLotePreview] = useState(null)   // { asignaciones, total_fabrica, total_casa, total_externo, saldo_fabrica, saldo_casa }
  const [lotePreviewError, setLotePreviewError] = useState('')
  const [loteMensaje, setLoteMensaje] = useState('')

  // ----- Historial de gastos ya registrados. Antes esta pantalla solo
  // escribia: para saber si un gasto ya estaba cargado habia que abrir la base
  // a mano. Se pide un RANGO al backend (no el historial completo, que son
  // miles de filas) y por defecto se trae el ultimo mes, que es el periodo
  // sobre el que se pregunta en la practica. Dentro de la tabla hay otro
  // filtro por fechas para recortar todavia mas sin volver a pedir. -----
  const [gastos, setGastos] = useState([])
  const [histDesde, setHistDesde] = useState(haceDiasISO(30))
  const [histHasta, setHistHasta] = useState(hoyISO())
  const [histError, setHistError] = useState('')

  function cargarHistorial() {
    const params = new URLSearchParams()
    if (histDesde) params.set('desde', histDesde)
    if (histHasta) params.set('hasta', histHasta)
    apiGet(`/gastos?${params}`)
      .then((r) => { setGastos(r); setHistError('') })
      .catch((e) => { setGastos([]); setHistError(e.message) })
  }

  function cargar() {
    apiGet('/cuentas').then(setCuentas).catch(console.error)
    apiGet('/grupos').then(setGrupos).catch(console.error)
    cargarHistorial()
  }

  useEffect(() => { cargar() }, [])
  // Cambiar el rango vuelve a pedir: es el filtro "grueso", el que decide
  // cuantas filas viajan.
  useEffect(() => { cargarHistorial() }, [histDesde, histHasta])

  function agregarLineaLote() {
    if (loteDescripcion.trim() === '' || loteMonto === '') {
      setLoteMensaje('Completa descripción y monto de la línea'); return
    }
    const montoLinea = evaluar(loteMonto)
    if (Number.isNaN(montoLinea)) { setLoteMensaje('El monto no es una operación válida'); return }
    if (lotePagadoExterno && loteQuienPago.trim() === '') {
      setLoteMensaje('Indicá quién pagó esa línea'); return
    }
    if (lotePagadoExterno && /^[\d\s.,+*/-]+$/.test(loteQuienPago.trim())) {
      setLoteMensaje('En "¿Quién pagó?" va el nombre; el monto que pagó va en "¿Cuánto pagó?"'); return
    }
    let montoExterno = montoLinea
    if (lotePagadoExterno && loteMontoExterno !== '') {
      montoExterno = evaluar(loteMontoExterno)
      if (Number.isNaN(montoExterno) || montoExterno <= 0 || montoExterno > montoLinea) {
        setLoteMensaje('Lo que pagó la otra persona debe ser mayor a 0 y no más que el monto de la línea'); return
      }
    }
    const grupo = grupos.find((g) => g.id_grupo === parseInt(loteIdGrupo))
    const base = {
      descripcion: loteDescripcion.trim(),
      id_grupo: loteIdGrupo ? parseInt(loteIdGrupo) : null,
      nombreGrupo: grupo ? grupo.nombre : '',
    }
    const nuevas = !lotePagadoExterno
      ? [{ ...base, monto: montoLinea, pagadoExterno: false, quienPago: null }]
      : [{ ...base, monto: montoExterno, pagadoExterno: true, quienPago: loteQuienPago.trim() }]
    // Pago parcial: el resto queda como línea propia, que entra al reparto.
    const resto = Math.round((montoLinea - montoExterno) * 100) / 100
    if (lotePagadoExterno && resto > 0) {
      nuevas.push({ ...base, monto: resto, pagadoExterno: false, quienPago: null })
    }
    setLoteLineas([...loteLineas, ...nuevas])
    setLoteDescripcion(''); setLoteMonto(''); setLoteIdGrupo(''); setLoteMensaje('')
    setLoteMontoExterno('')
    // "Quién pagó" NO se limpia: normalmente vienen varias seguidas de la misma
    // persona (los albañiles que pagó una misma vez), y re-tipearlo cada vez
    // era justo la molestia que motivó esto.
  }
  function quitarLineaLote(i) { setLoteLineas(loteLineas.filter((_, idx) => idx !== i)) }

  // Forma en que el backend espera cada linea (preview y registro mandan lo
  // mismo, para que la vista previa sea fiel a lo que se va a registrar).
  function lineaParaApi(l) {
    return {
      monto: l.monto,
      descripcion: l.descripcion,
      id_grupo: l.id_grupo,
      pagado_externo: !!l.pagadoExterno,
      quien_pago: l.pagadoExterno ? l.quienPago : null,
    }
  }

  // Suma total en vivo
  const loteTotalGeneral = loteLineas.reduce((s, l) => s + l.monto, 0)

  // Total de lo que trajo el historial. Derivado, nunca estado: la tabla
  // muestra además el total de lo que quede visible tras sus propios filtros.
  const totalHistorial = gastos.reduce((s, g) => s + g.monto, 0)

  // Preview en vivo: de que cuenta sale cada linea, segun el tipo elegido
  useEffect(() => {
    if (loteLineas.length === 0) {
      setLotePreview(null); setLotePreviewError(''); return
    }
    apiPost('/gastos-lote/preview', {
      lineas: loteLineas.map(lineaParaApi),
      tipo: loteTipo,
    })
      .then((r) => { setLotePreview(r); setLotePreviewError('') })
      .catch((e) => { setLotePreview(null); setLotePreviewError(e.message) })
  }, [loteLineas, loteTipo])

  function registrarGastosLote() {
    if (loteLineas.length === 0) { setLoteMensaje('Agrega al menos una línea'); return }
    if (lotePreviewError) { setLoteMensaje(lotePreviewError); return }
    apiPost('/gastos-lote', {
      lineas: loteLineas.map(lineaParaApi),
      tipo: loteTipo,
      fecha: fechaParaEnviar,
    })
      .then((r) => {
        setLoteMensaje(r.mensaje || 'Gastos registrados correctamente')
        setLoteLineas([])
        setLotePreview(null)
        cargar()   // recargar cuentas (el saldo cambió) y el historial
      })
      .catch((e) => setLoteMensaje(e.message))
  }

  function registrar() {
    if (idCuenta === '' || monto === '' || descripcion.trim() === '') {
      setMensaje('Completa cuenta, monto y descripción')
      return
    }

    const montoNum = evaluar(monto)
    if (Number.isNaN(montoNum)) { setMensaje('El monto no es una operación válida'); return }
    if (pagadoExterno && quienPago.trim() === '') { setMensaje('Indicá quién pagó el gasto'); return }
    if (pagadoExterno && /^[\d\s.,+*/-]+$/.test(quienPago.trim())) {
      setMensaje('En "¿Quién pagó?" va el nombre. Si pagó solo una parte, usá la tabla de varios gastos'); return
    }
    // Si lo cubre un aporte externo, la cuenta no paga nada (neto cero), así que
    // no hace falta que tenga saldo. Solo se valida saldo en un gasto normal.
    const cuenta = cuentas.find((c) => c.id_cuenta === parseInt(idCuenta))
    if (!pagadoExterno && cuenta && montoNum > cuenta.saldo) {
      setMensaje(`Saldo insuficiente: la cuenta tiene ${fmtBs(cuenta.saldo)} y el gasto es de ${fmtBs(montoNum)}`)
      return
    }

    apiPost('/gastos', {
      id_cuenta: parseInt(idCuenta),
      monto: montoNum,
      descripcion: descripcion,
      id_grupo: idGrupo ? parseInt(idGrupo) : null,
      fecha: fechaParaEnviar,
      pagado_externo: pagadoExterno,
      quien_pago: pagadoExterno ? quienPago.trim() : null,
    })
      .then(() => {
        setMensaje(pagadoExterno ? `Gasto registrado (cubierto por ${quienPago.trim()}, no tocó tus cuentas)` : 'Gasto registrado')
        setMonto('')
        setDescripcion('')
        setIdGrupo('')
        setPagadoExterno(false)
        setQuienPago('')
        cargar()   // recargar cuentas (el saldo cambió) y el historial
      })
      .catch((e) => setMensaje(e.message))
  }

  return (
    <div>
      <section className="tarjeta">
        <h2>Registrar gasto</h2>
        <div>
          <input type="text" placeholder="Descripción (en qué se gastó)"
            value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
          <InputCalculo value={monto} onChange={setMonto} placeholder="Monto" decimales={2} />
          <SelectorBuscable
            opciones={cuentas.filter((c) => c.habilitado)}
            valor={idCuenta}
            onCambiar={setIdCuenta}
            obtenerId={(c) => c.id_cuenta}
            obtenerTexto={(c) => `${c.nombre} (saldo: ${fmtBs(c.saldo)})`}
            placeholder="-- Cuenta de dónde sale --"
          />
          <SelectorBuscable
            opciones={grupos.filter((g) => g.habilitado)}
            valor={idGrupo}
            onCambiar={setIdGrupo}
            obtenerId={(g) => g.id_grupo}
            obtenerTexto={(g) => g.nombre}
            placeholder="-- Grupo (opcional) --"
          />
        </div>

        {/* Gasto cubierto por aporte externo (item 10b): lo pagó otra persona,
            así que se registra el gasto pero no reduce tus cuentas. */}
        <div style={{ marginTop: '0.4rem' }}>
          <label>
            <input type="checkbox" checked={pagadoExterno}
              onChange={(e) => { setPagadoExterno(e.target.checked); if (!e.target.checked) setQuienPago('') }} />
            {' '}Lo pagó otra persona (aporte externo — no descuenta tus cuentas)
          </label>
          {pagadoExterno && (
            <>
              {' '}
              <input type="text" placeholder="¿Quién pagó? (ej. cónyuge)"
                value={quienPago} onChange={(e) => setQuienPago(e.target.value)} />
              <span style={{ marginLeft: '0.4rem', color: 'var(--apagado)', fontSize: '0.85em' }}>
                se registra el gasto y un aporte externo que lo cubre; la cuenta queda igual
              </span>
            </>
          )}
        </div>
        {/* El boton va al final (6.9), despues del casillero de aporte
            externo: se ve la opcion antes de registrar. */}
        <button className="boton-principal" onClick={registrar}>Registrar gasto</button>
        {mensaje && <p>{mensaje}</p>}
      </section>

      {/* Registrar varios gastos a la vez, como tabla: cada linea es un
          gasto independiente. La cuenta se asigna sola, por prioridad. */}
      <section className="tarjeta">
        <h2>Registrar varios gastos a la vez (tabla)</h2>
        <p style={{ fontSize: '0.85em', color: 'var(--apagado)', marginTop: 0 }}>
          Agrega una línea por cada gasto. La cuenta de pago se asigna sola,
          por prioridad: con <strong>Gasto familiar</strong> se gasta Casa
          <strong> hasta agotarla</strong> y recién ahí se sigue con Fábrica; con
          {' '}<strong>Gasto de fábrica</strong> es al revés. El gasto que cruza
          ese límite se paga <strong>entre las dos</strong> (ej. «Casa 40,00 +
          Fábrica 30,00») y queda registrado como un movimiento por cuenta.
          Si una línea la pagó otra persona, marcá el casillero de abajo: se
          registra el gasto con el aporte que lo cubre, no descuenta tus cuentas
          y no entra en el reparto.
        </p>
        <div>
          <div>
            <label>
              Tipo:{' '}
              <select value={loteTipo} onChange={(e) => setLoteTipo(e.target.value)}>
                <option value="FAMILIAR">Gasto familiar (Casa primero)</option>
                <option value="FABRICA">Gasto de fábrica (Fábrica primero)</option>
              </select>
            </label>
          </div>

          {/* Agregar línea */}
          <div style={{ marginTop: '0.5rem' }}>
            <input type="text" placeholder="Descripción"
              value={loteDescripcion} onChange={(e) => setLoteDescripcion(e.target.value)} />
            <InputCalculo value={loteMonto} onChange={setLoteMonto} placeholder="Monto" decimales={2} />
            <SelectorBuscable
              opciones={grupos.filter((g) => g.habilitado)}
              valor={loteIdGrupo}
              onCambiar={setLoteIdGrupo}
              obtenerId={(g) => g.id_grupo}
              obtenerTexto={(g) => g.nombre}
              placeholder="-- Grupo (opcional) --"
            />
            <button onClick={agregarLineaLote}>Agregar línea</button>
          </div>

          {/* Pago externo de la línea (bloque D): evita tener que ir a
              Transferencias a cargar el ingreso y volver acá por el gasto. */}
          <div style={{ marginTop: '0.3rem', fontSize: '0.9em' }}>
            <label>
              <input type="checkbox" checked={lotePagadoExterno}
                onChange={(e) => {
                  setLotePagadoExterno(e.target.checked)
                  if (!e.target.checked) { setLoteQuienPago(''); setLoteMontoExterno('') }
                }} />
              {' '}Esta línea la pagó otra persona (toda o una parte)
            </label>
            {lotePagadoExterno && (
              <>
                {' '}
                <input type="text" placeholder="¿Quién pagó? (ej. Juan)"
                  value={loteQuienPago} onChange={(e) => setLoteQuienPago(e.target.value)} />
                {' '}
                <InputCalculo value={loteMontoExterno} onChange={setLoteMontoExterno}
                  placeholder="¿Cuánto pagó? (vacío = todo)" width="13rem" decimales={2} />
                <span style={{ marginLeft: '0.4rem', color: 'var(--apagado)', fontSize: '0.85em' }}>
                  {(() => {
                    const total = evaluar(loteMonto)
                    const ext = evaluar(loteMontoExterno)
                    if (loteMontoExterno !== '' && !Number.isNaN(total) && !Number.isNaN(ext) && ext > 0 && ext < total) {
                      return `se parte en dos líneas: ${fmtMoneda(ext)} externo (fuera del reparto) + ${fmtMoneda(total - ext)} de tus cuentas`
                    }
                    return 'se registra el gasto y el aporte que lo cubre; queda fuera del reparto'
                  })()}
                </span>
              </>
            )}
          </div>

          {/* Tabla de líneas cargadas, con la cuenta asignada en vivo */}
          {loteLineas.length > 0 && (
            <table className="num-c2" style={{ marginTop: '0.5rem' }}>
              <thead>
                <tr><th>Descripción</th><th>Monto</th><th>Grupo</th><th>Cuenta</th><th></th></tr>
              </thead>
              <tbody>
                {loteLineas.map((l, i) => (
                  <tr key={i}>
                    <td>
                      {l.descripcion}
                      {l.pagadoExterno && (
                        <span style={{ color: 'var(--exito)', fontSize: '0.8em' }}> · lo pagó {l.quienPago}</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>{fmtMoneda(l.monto)}</td>
                    <td>{l.nombreGrupo || '—'}</td>
                    {/* Una linea que cruza el limite de la primera billetera se
                        parte entre las dos (bloque C): se muestran los dos tramos
                        con su monto. Una linea externa (bloque D) no sale de
                        ninguna cuenta propia. Ambas se resaltan para que no
                        pasen inadvertidas. */}
                    <td style={
                      esExterna(lotePreview?.asignaciones?.[i]) ? { background: 'var(--exito-bg)' }
                        : estaPartida(lotePreview?.asignaciones?.[i]) ? { background: 'var(--aviso-bg)' }
                          : {}
                    }>
                      {textoTramos(lotePreview?.asignaciones?.[i])}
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
              <strong>Total: {fmtMoneda(loteTotalGeneral)}</strong>
              {lotePreview && (
                <>
                  {' '}— Fábrica: {fmtMoneda(lotePreview.total_fabrica)} (saldo {fmtMoneda(lotePreview.saldo_fabrica)})
                  {' '}— Casa: {fmtMoneda(lotePreview.total_casa)} (saldo {fmtMoneda(lotePreview.saldo_casa)})
                  {lotePreview.total_externo > 0 && (
                    <> {' '}— Externo: {fmtMoneda(lotePreview.total_externo)} (no sale de tus cuentas)</>
                  )}
                </>
              )}
            </p>
          )}
          {lotePreviewError && <p style={{ color: 'var(--error)' }}>{lotePreviewError}</p>}

          <button className="boton-principal" onClick={registrarGastosLote} style={{ marginTop: '0.5rem' }}>
            Registrar {loteLineas.length > 0 ? `los ${loteLineas.length} gastos` : 'gastos'}
          </button>
          {loteMensaje && <p>{loteMensaje}</p>}
        </div>
      </section>

      {/* Historial de gastos registrados. Plegable como el resto de las tablas
          largas, con el rango de fechas arriba (lo que se le pide al backend) y
          el filtro por fechas de la tabla adentro (para recortar sin volver a
          pedir). Una línea que se pagó entre las dos billeteras aparece como
          dos filas: son dos movimientos, y así se ve cuánto salió de cada una. */}
      <h2>Gastos ya registrados</h2>
      <p style={{ fontSize: '0.85em', color: 'var(--apagado)', marginTop: 0 }}>
        Para responder «¿ya cargué este gasto?» sin salir de la app. Se trae el
        rango de fechas que elijas (por defecto el último mes); no todo el
        historial, que son miles de filas. No incluye pagos de compras, pagos a
        trabajadores ni servicios del mes: esos tienen su propia pantalla.
      </p>
      <div style={{ margin: '0.5rem 0' }}>
        <label>
          Traer desde:{' '}
          <input type="date" value={histDesde} onChange={(e) => setHistDesde(e.target.value)} />
        </label>
        <label style={{ marginLeft: '0.5rem' }}>
          hasta:{' '}
          <input type="date" value={histHasta} onChange={(e) => setHistHasta(e.target.value)} />
        </label>
        <button style={{ marginLeft: '0.5rem' }} onClick={cargarHistorial}>Actualizar</button>
        <span style={{ marginLeft: '0.5rem', color: 'var(--apagado)', fontSize: '0.85em' }}>
          total del rango: <strong>{fmtMoneda(totalHistorial)} Bs</strong>
        </span>
      </div>
      {histError && <p style={{ color: 'var(--error)' }}>{histError}</p>}
      <TablaFiltrable
        titulo="Gastos del rango"
        filas={gastos}
        claveOrden="fecha"
        orden="desc"
        claveFecha="fecha"
        abiertoInicial={true}
        columnas={[
          { key: 'fecha', label: 'Fecha' },
          { key: 'descripcion', label: 'En qué se gastó' },
          { key: 'monto', label: 'Monto', formato: (v) => fmtMoneda(v) },
          { key: 'grupo', label: 'Grupo' },
          { key: 'cuenta', label: 'Cuenta' },
        ]}
        totales={['monto']}
      />
    </div>
  )
}

export default PaginaGastos