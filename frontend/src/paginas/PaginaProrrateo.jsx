import { useState, useEffect } from 'react'
import { apiGet, apiPost } from '../api'
import SelectorBuscable from '../componentes/SelectorBuscable'
import InputCalculo from '../componentes/InputCalculo'
import { useFechaGlobal } from '../componentes/FechaGlobal'
import { fmtNumero, fmtMoneda } from '../formato'
import { evaluar } from '../calculo'

// Mes actual en formato YYYY-MM (local).
function mesActual() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 7)
}

function PaginaProrrateo() {
  const { fechaParaEnviar } = useFechaGlobal()
  const [anioMes, setAnioMes] = useState(mesActual())
  const [recurrentes, setRecurrentes] = useState([])   // gastos extra recurrentes (catalogo)
  const [estado, setEstado] = useState(null)           // gastos del mes + estado de pago
  const [preview, setPreview] = useState(null)         // reparto del mes
  const [cuentas, setCuentas] = useState([])

  // Alta de un monto del mes
  const [selGasto, setSelGasto] = useState('')
  const [monto, setMonto] = useState('')
  // De dónde salió el monto sugerido, para que se vea que es editable (6.7).
  const [origenMonto, setOrigenMonto] = useState('')
  // Filtro del desplegable (item 2): por defecto solo los que faltan cargar
  // este mes, para no reintentar cargar uno que ya se cargó (o ya se pagó).
  // Desmarcado muestra todos, incluidos los ya cargados, para corregirlos.
  const [soloFaltantes, setSoloFaltantes] = useState(true)
  // Pago: cuenta elegida por fila
  const [cuentaPago, setCuentaPago] = useState({})     // {id_gasto_extra_mes: id_cuenta}
  const [mensaje, setMensaje] = useState('')

  // 'YYYY-MM' del mes anterior. Se hace con aritmética de meses (no restando
  // días) para que enero caiga en diciembre del año previo sin casos raros.
  function mesAnterior(mes) {
    const [anio, m] = mes.split('-').map(Number)
    const total = anio * 12 + (m - 1) - 1
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
  }

  function cargar(mes) {
    if (!mes || mes.trim() === '') return
    apiGet('/gastos-extra').then((g) => setRecurrentes(g.filter((x) => x.habilitado))).catch(console.error)
    apiGet('/cuentas').then(setCuentas).catch(console.error)
    apiGet(`/gastos-mes/${mes}`).then(setEstado).catch((e) => setMensaje(e.message))
    apiGet(`/prorrateo/preview/${mes}`).then(setPreview).catch((e) => setMensaje(e.message))
  }

  // Cargar el mes actual al entrar a la pantalla: sin esto, "cargar" solo se
  // disparaba al tocar el selector de mes, y julio (el mes por defecto de
  // mesActual()) quedaba sin gastos visibles hasta cambiar de mes y volver.
  useEffect(() => { cargar(anioMes) }, [])

  function cambiarMes(mes) { setAnioMes(mes); setMensaje(''); cargar(mes) }

  function agregarMonto() {
    if (selGasto === '' || monto === '') { setMensaje('Elige el gasto y su monto del mes'); return }
    const montoNum = evaluar(monto)
    if (Number.isNaN(montoNum)) { setMensaje('El monto no es una operación válida'); return }
    apiPost('/gastos-mes', { id_gasto_extra: parseInt(selGasto), anio_mes: anioMes, monto: montoNum })
      .then(() => { setSelGasto(''); setMonto(''); setMensaje(''); cargar(anioMes) })
      .catch((e) => setMensaje(e.message))
  }

  function pagar(idGastoMes) {
    const idCuenta = cuentaPago[idGastoMes]
    if (!idCuenta) { setMensaje('Elige la cuenta para pagar ese gasto'); return }
    apiPost(`/gastos-mes/${idGastoMes}/pagar`, { id_cuenta: parseInt(idCuenta), fecha: fechaParaEnviar })
      .then(() => { setMensaje('Gasto pagado'); cargar(anioMes) })
      .catch((e) => setMensaje(e.message))
  }

  // Anular un pago mal hecho (bloque B): la plata vuelve a la cuenta con un
  // movimiento inverso y la fila queda sin pagar, lista para corregir el monto
  // y volver a pagarla. No borra el pago original.
  function anularPago(g) {
    if (!window.confirm(
      `¿Anular el pago de «${g.descripcion}» (${fmtMoneda(g.monto)} Bs)?\n\n` +
      `La plata vuelve a ${g.cuenta_pago} y el gasto queda sin pagar, para que ` +
      `puedas corregir el monto. El pago original no se borra: queda junto a su anulación.`
    )) return
    apiPost(`/gastos-mes/${g.id_gasto_extra_mes}/anular-pago`, { fecha: fechaParaEnviar })
      .then((d) => { setMensaje(d.mensaje); cargar(anioMes) })
      .catch((e) => setMensaje(e.message))
  }

  function ejecutar() {
    apiPost('/prorrateos', { anio_mes: anioMes })
      .then((d) => { setMensaje(`Prorrateo hecho: ${d.asignaciones} asignaciones (${d.productos} productos × ${d.gastos} gastos)`); cargar(anioMes) })
      .catch((e) => setMensaje(e.message))
  }

  // Sugerir el monto del gasto elegido (6.7). Prioridad: lo que se pagó de
  // verdad el mes anterior, y solo si no hay, el estimado fijo del catálogo.
  // La factura de luz del mes pasado predice mucho mejor la de este mes que
  // un número cargado una vez al crear el gasto y nunca actualizado.
  //
  // Si el gasto ELEGIDO ya está cargado este mes (visible cuando "solo
  // faltantes" está desmarcado), la prioridad es distinta: se antepone lo ya
  // cargado este mismo mes, para corregirlo (registrar_monto_mes hace upsert,
  // asi que volver a Guardar pisa el valor anterior; si ya esta pagado, el
  // backend lo rechaza con un mensaje claro).
  function elegirGasto(id) {
    setSelGasto(id)
    const g = recurrentes.find((x) => x.id_gasto_extra === parseInt(id))

    const yaCargado = estado?.detalle?.find((x) => x.id_gasto_extra === parseInt(id))
    if (yaCargado) {
      setMonto(String(yaCargado.monto))
      setOrigenMonto(yaCargado.pagado
        ? `lo ya pagado este mes (${yaCargado.fecha_pago}) — pagado: no se puede corregir el monto`
        : 'lo ya cargado este mes, sin pagar')
      return
    }

    const porDefecto = g && g.precio_mensual ? String(g.precio_mensual) : ''
    setMonto(porDefecto)
    setOrigenMonto(porDefecto ? 'el estimado del catálogo' : '')

    apiGet(`/gastos-mes/${mesAnterior(anioMes)}`)
      .then((d) => {
        const previo = (d.detalle || []).find((x) => x.id_gasto_extra === parseInt(id))
        if (previo) {
          setMonto(String(previo.monto))
          setOrigenMonto(`lo pagado en ${mesAnterior(anioMes)}`)
        }
      })
      .catch(() => { /* sin datos del mes anterior: queda el del catálogo */ })
  }

  // Opciones del desplegable de alta, segun el filtro (item 2).
  const idsCargados = new Set((estado?.detalle || []).map((d) => d.id_gasto_extra))
  const opcionesGasto = soloFaltantes
    ? recurrentes.filter((g) => !idsCargados.has(g.id_gasto_extra))
    : recurrentes

  return (
    <div>
      <h2>Cierre de mes — prorrateo de gastos</h2>
      <p style={{ fontSize: '0.85em', color: 'var(--apagado)', marginTop: 0 }}>
        Registra el monto real de cada gasto del mes (luz, agua…), págalos, y
        reparte el total entre los productos según las <strong>horas-hombre</strong>
        {' '}(directas + heredadas) que cada uno consumió ese mes. Solo se puede
        prorratear cuando todos los gastos del mes están pagados.
      </p>

      <div style={{ margin: '0.5rem 0' }}>
        Mes <input type="month" value={anioMes} onChange={(e) => cambiarMes(e.target.value)} />
      </div>

      {mensaje && <p style={{ color: 'var(--aviso)' }}>{mensaje}</p>}

      {/* ===== Gastos del mes ===== */}
      <section className="tarjeta">
        <h3>Gastos del mes</h3>
        {preview?.ya_prorrateado ? (
          <p style={{ color: 'var(--apagado)' }}>
            Este mes ya fue prorrateado: no se pueden agregar ni corregir gastos.
          </p>
        ) : (
          <>
            <div style={{ margin: '0.4rem 0' }}>
              <label style={{ fontSize: '0.85em', color: 'var(--apagado)' }}>
                <input type="checkbox" checked={soloFaltantes}
                  onChange={(e) => { setSoloFaltantes(e.target.checked); setSelGasto(''); setMonto(''); setOrigenMonto('') }} />
                {' '}Mostrar solo los que faltan cargar
              </label>
            </div>
            <div style={{ margin: '0.4rem 0' }}>
              <SelectorBuscable
                opciones={opcionesGasto}
                valor={selGasto}
                onCambiar={elegirGasto}
                obtenerId={(g) => g.id_gasto_extra}
                obtenerTexto={(g) => `${g.descripcion} (típico ${fmtMoneda(g.precio_mensual)} Bs)`}
                placeholder="-- Gasto recurrente --"
              />
              <InputCalculo value={monto} onChange={setMonto} placeholder="Monto de este mes" decimales={2} />
              {origenMonto && (
                <span style={{ marginLeft: '0.4rem', color: 'var(--apagado)', fontSize: '0.85em' }}>
                  sugerido según {origenMonto} — editable
                </span>
              )}
              <button className="boton-principal" onClick={agregarMonto}>Guardar monto</button>
            </div>
          </>
        )}

        {estado && estado.detalle.length > 0 ? (
          <table className="num-c2">
            <thead>
              <tr><th>Gasto</th><th>Monto</th><th>Estado</th><th>Pago</th></tr>
            </thead>
            <tbody>
              {estado.detalle.map((g) => (
                <tr key={g.id_gasto_extra_mes}>
                  <td>{g.descripcion}</td>
                  <td style={{ textAlign: 'right' }}>{fmtMoneda(g.monto)}</td>
                  <td>{g.pagado ? `✅ pagado (${g.fecha_pago}, ${g.cuenta_pago})` : '⏳ pendiente'}</td>
                  <td>
                    {!g.pagado ? (
                      <>
                        <SelectorBuscable
                          opciones={cuentas.filter((c) => c.habilitado)}
                          valor={cuentaPago[g.id_gasto_extra_mes] || ''}
                          onCambiar={(v) => setCuentaPago({ ...cuentaPago, [g.id_gasto_extra_mes]: v })}
                          obtenerId={(c) => c.id_cuenta}
                          obtenerTexto={(c) => `${c.nombre} (${fmtMoneda(c.saldo)})`}
                          placeholder="-- Cuenta --"
                        />
                        {' '}<button onClick={() => pagar(g.id_gasto_extra_mes)}>Pagar</button>
                      </>
                    ) : (
                      /* Anular el pago (bloque B): unica via para corregir el monto
                         de un gasto ya pagado. Se oculta si el mes ya fue
                         prorrateado -- ese reparto se calculo con este monto. */
                      !preview?.ya_prorrateado && (
                        <button onClick={() => anularPago(g)}>Anular pago</button>
                      )
                    )}
                  </td>
                </tr>
              ))}
              <tr style={{ fontWeight: 'bold' }}>
                <td>Total</td><td style={{ textAlign: 'right' }}>{fmtMoneda(estado.total)}</td>
                <td colSpan={2}>{estado.pagados}/{estado.cantidad} pagados</td>
              </tr>
            </tbody>
          </table>
        ) : (
          <p style={{ color: 'var(--apagado)' }}>Aún no registraste gastos para este mes.</p>
        )}
      </section>

      {/* ===== Prorrateo ===== */}
      <section className="tarjeta">
        <h3>Reparto entre productos (por horas-hombre)</h3>
        {preview && (
          <>
            {preview.productos.length > 0 ? (
              <table className="num-c2 num-c3 num-c4">
                <thead>
                  <tr><th>Producto</th><th>Horas del mes</th><th>%</th><th>Gasto asignado</th></tr>
                </thead>
                <tbody>
                  {preview.productos.map((p) => (
                    <tr key={p.id_producto}>
                      <td>{p.nombre}</td>
                      <td style={{ textAlign: 'right' }}>{fmtNumero(p.horas, 2)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtNumero(p.fraccion, 2)}%</td>
                      <td style={{ textAlign: 'right' }}>{fmtMoneda(p.asignado_total)}</td>
                    </tr>
                  ))}
                  <tr style={{ fontWeight: 'bold' }}>
                    <td>Total</td>
                    <td style={{ textAlign: 'right' }}>{fmtNumero(preview.total_horas, 2)}</td>
                    <td></td>
                    <td style={{ textAlign: 'right' }}>{fmtMoneda(preview.total_gastos)}</td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p style={{ color: 'var(--apagado)' }}>No hay producción con horas registrada ese mes.</p>
            )}

            <p style={{ marginTop: '0.6rem' }}>
              {preview.ya_prorrateado ? (
                <span style={{ color: 'var(--exito)' }}>✅ Este mes ya fue prorrateado.</span>
              ) : preview.puede ? (
                <button className="boton-principal" onClick={ejecutar}>EJECUTAR PRORRATEO</button>
              ) : (
                <span style={{ color: 'var(--aviso)' }}>No se puede prorratear todavía: {preview.motivo}</span>
              )}
            </p>
          </>
        )}
      </section>
    </div>
  )
}

export default PaginaProrrateo
