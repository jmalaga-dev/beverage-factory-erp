import { useState, useEffect } from 'react'
import { apiGet, apiPost } from '../api'
import SelectorBuscable from '../componentes/SelectorBuscable'
import InputCalculo from '../componentes/InputCalculo'
import { useFechaGlobal } from '../componentes/FechaGlobal'
import { evaluar } from '../calculo'
import { fmtBs } from '../formato'

function PaginaPagos() {
  const { fechaParaEnviar } = useFechaGlobal()
  const [trabajadores, setTrabajadores] = useState([])
  const [cuentas, setCuentas] = useState([])

  const [idTrabajador, setIdTrabajador] = useState('')
  const [sugerido, setSugerido] = useState(null)
  const [jornadasPendientes, setJornadasPendientes] = useState(0)
  const [montoReal, setMontoReal] = useState('')
  const [idCuenta, setIdCuenta] = useState('')
  // Por defecto el pago sale por prioridad Fábrica → Casa (2C); la casilla
  // permite sacarlo entero de una cuenta elegida (por ejemplo un banco).
  const [cuentaManual, setCuentaManual] = useState(false)
  const [reparto, setReparto] = useState(null)
  const [errorReparto, setErrorReparto] = useState('')
  const [mensaje, setMensaje] = useState('')

  function cargar() {
    // Solo trabajadores con jornadas sin pagar (item 12): no tiene sentido
    // elegir a alguien a quien no se le debe nada. Los deshabilitados con
    // deuda igual aparecen, para poder cerrar su cuenta pendiente (6.5).
    apiGet('/trabajadores-con-deuda').then(setTrabajadores).catch(console.error)
    apiGet('/cuentas').then(setCuentas).catch(console.error)
  }

  useEffect(() => { cargar() }, [])

  // Vista previa del reparto: la calcula el backend con la misma lógica que
  // al registrar, así lo que se ve es lo que se va a mover.
  useEffect(() => {
    setReparto(null)
    setErrorReparto('')
    if (cuentaManual || idTrabajador === '' || montoReal === '') return
    const monto = evaluar(montoReal)
    if (Number.isNaN(monto) || monto <= 0) return
    apiPost('/pagos/preview', { monto_real: monto })
      .then(setReparto)
      .catch((e) => setErrorReparto(e.message))
  }, [montoReal, cuentaManual, idTrabajador])

  // Cuando se elige un trabajador, consultar cuánto se le debe
  function elegirTrabajador(id) {
    setIdTrabajador(id)
    setSugerido(null)
    setMontoReal('')
    if (id === '') return

    apiGet(`/trabajadores/${id}/pago-sugerido`)
      .then((data) => {
        setSugerido(data.monto_sugerido)
        setJornadasPendientes(data.jornadas_pendientes)
        // Autocompletar con el sugerido, al centavo (la tarifa por hora tiene
        // más decimales y el monto crudo se veía como 71.666666…).
        setMontoReal(String(Math.round(data.monto_sugerido * 100) / 100))
      })
      .catch((e) => setMensaje(e.message))
  }

  function pagar() {
    if (idTrabajador === '' || montoReal === '' || (cuentaManual && idCuenta === '')) {
      setMensaje(cuentaManual ? 'Elige trabajador, cuenta y monto' : 'Elige trabajador y monto')
      return
    }

    const montoRealNum = evaluar(montoReal)
    if (Number.isNaN(montoRealNum)) { setMensaje('El monto no es una operación válida'); return }
    if (cuentaManual) {
      const cuenta = cuentas.find((c) => c.id_cuenta === parseInt(idCuenta))
      if (cuenta && montoRealNum > cuenta.saldo) {
        setMensaje(`Saldo insuficiente: la cuenta tiene ${fmtBs(cuenta.saldo)} y el pago es de ${fmtBs(montoRealNum)}`)
        return
      }
    }

    apiPost('/pagos', {
      id_trabajador: parseInt(idTrabajador),
      id_cuenta: cuentaManual ? parseInt(idCuenta) : null,
      monto_real: montoRealNum,
      fecha: fechaParaEnviar,
    })
      .then((data) => {
        const deDonde = data.cuentas.map((c) => `${c.nombre} ${fmtBs(c.monto)}`).join(' + ')
        setMensaje(`Pago registrado. Sugerido: ${fmtBs(data.sugerido)}, pagado: ${fmtBs(data.real)} (${deDonde})`)
        setIdTrabajador('')
        setSugerido(null)
        setMontoReal('')
        setIdCuenta('')
        setReparto(null)
        cargar()
      })
      .catch((e) => setMensaje(e.message))
  }

  return (
    <div>
      <section className="tarjeta">
        <h2>Pago a trabajadores</h2>

        <div>
          <SelectorBuscable
            opciones={trabajadores}
            valor={idTrabajador}
            onCambiar={elegirTrabajador}
            obtenerId={(t) => t.id_trabajador}
            obtenerTexto={(t) => `${t.nombre}${t.habilitado ? '' : ' (deshabilitado)'} — debe ${fmtBs(t.monto_sugerido)}`}
            placeholder="-- Trabajador --"
          />
        </div>

        {/* Cuando hay un trabajador elegido, mostrar lo que se le debe */}
        {sugerido !== null && (
          <div>
            <p>
              Jornadas pendientes: {jornadasPendientes} — 
              <strong> Se le debe: {fmtBs(sugerido)}</strong>
            </p>
            <div>
              <InputCalculo value={montoReal} onChange={setMontoReal} placeholder="Monto a pagar" decimales={2} />
              {cuentaManual && (
                <SelectorBuscable
                  opciones={cuentas.filter((c) => c.habilitado)}
                  valor={idCuenta}
                  onCambiar={setIdCuenta}
                  obtenerId={(c) => c.id_cuenta}
                  obtenerTexto={(c) => `${c.nombre} (saldo: ${fmtBs(c.saldo)})`}
                  placeholder="-- Cuenta de dónde sale --"
                />
              )}
              <button className="boton-principal" onClick={pagar}>PAGAR</button>
            </div>
            <label>
              <input type="checkbox" checked={cuentaManual}
                onChange={(e) => { setCuentaManual(e.target.checked); if (!e.target.checked) setIdCuenta('') }} />
              {' '}Sacar todo de una cuenta elegida (en vez de Fábrica primero y el resto de Casa)
            </label>

            {/* De dónde saldría el pago por prioridad (2C) */}
            {!cuentaManual && reparto && (
              <div style={{ margin: '0.5rem 0', padding: '0.4rem', background: 'var(--info-bg)' }}>
                <strong>Sale de:</strong>{' '}
                {reparto.tramos.map((t) => `${t.nombre} ${fmtBs(t.monto)}`).join('  +  ')}
                {reparto.tramos.length > 1 && ' (Fábrica no alcanza: el resto sale de Casa)'}
                <div>Saldos hoy: Fábrica {fmtBs(reparto.saldo_fabrica)} · Casa {fmtBs(reparto.saldo_casa)}</div>
              </div>
            )}
            {!cuentaManual && errorReparto && (
              <p style={{ color: 'var(--error)' }}>{errorReparto}</p>
            )}
          </div>
        )}

        {mensaje && <p>{mensaje}</p>}
      </section>
    </div>
  )
}

export default PaginaPagos