import { useState, useEffect } from 'react'
import { apiGet, apiPost } from '../api'
import SelectorBuscable from '../componentes/SelectorBuscable'
import InputCalculo from '../componentes/InputCalculo'
import { useFechaGlobal } from '../componentes/FechaGlobal'
import { fmtBs, fmtMoneda, fmtNumero } from '../formato'
import { evaluar } from '../calculo'

// Absorcion de costos indirectos por botella (mejora 1.4). Se registran
// utensilios/equipos y feriados: sale dinero de una cuenta y su costo se
// reparte entre las botellas que se produzcan despues. Las mermas crean sus
// items solas (al registrar la merma). "Botellas estimadas" es cuantas
// botellas se calcula que cubriran el costo; el sistema sugiere costo x tasa.
function PaginaAbsorcion() {
  const { fechaParaEnviar } = useFechaGlobal()
  const [cuentas, setCuentas] = useState([])
  const [items, setItems] = useState([])
  const [tasa, setTasa] = useState(10)

  // Formulario (compartido por utensilio y feriado; el tipo lo decide el boton)
  const [descripcion, setDescripcion] = useState('')
  const [costo, setCosto] = useState('')
  const [idCuenta, setIdCuenta] = useState('')
  const [botellas, setBotellas] = useState('')  // vacio = usar sugerencia (costo x tasa)
  const [mensaje, setMensaje] = useState('')

  function cargar() {
    apiGet('/cuentas').then(setCuentas).catch(console.error)
    apiGet('/items-absorcion').then((d) => { setItems(d.items); setTasa(d.tasa_defecto) }).catch(console.error)
  }

  useEffect(() => { cargar() }, [])

  // Sugerencia de botellas estimadas si el usuario no la escribe
  const costoNum = evaluar(costo)
  const sugerencia = costo !== '' && !Number.isNaN(costoNum) ? costoNum * tasa : null

  function registrar(endpoint, etiqueta) {
    if (descripcion.trim() === '' || costo === '' || idCuenta === '') {
      setMensaje('Completa descripción, costo y cuenta')
      return
    }
    if (Number.isNaN(costoNum)) { setMensaje('El costo no es una operación válida'); return }
    const botellasNum = evaluar(botellas)
    if (botellas !== '' && Number.isNaN(botellasNum)) { setMensaje('Las botellas estimadas no son una operación válida'); return }
    const cuenta = cuentas.find((c) => c.id_cuenta === parseInt(idCuenta))
    if (cuenta && costoNum > cuenta.saldo) {
      setMensaje(`Saldo insuficiente: la cuenta tiene ${fmtBs(cuenta.saldo)}`)
      return
    }
    apiPost(`/${endpoint}`, {
      descripcion,
      costo: costoNum,
      id_cuenta: parseInt(idCuenta),
      botellas_estimadas: botellas !== '' ? botellasNum : null,
      fecha: fechaParaEnviar,
    })
      .then(() => {
        setMensaje(`${etiqueta} registrado`)
        setDescripcion(''); setCosto(''); setIdCuenta(''); setBotellas('')
        cargar()
      })
      .catch((e) => setMensaje(e.message))
  }

  const tipoTexto = { UTENSILIO: 'Utensilio/equipo', FERIADO: 'Feriado', MERMA: 'Merma' }

  return (
    <div>
      <h2>Absorción de costos por botella</h2>
      <p style={{ fontSize: '0.9em', color: 'var(--apagado)' }}>
        Costos que no son insumo directo (un barril, un feriado, una merma) se
        reparten entre las botellas que se produzcan después: cada producción
        les descuenta su parte hasta saldarlos. Así el precio de venta los cubre.
      </p>

      <section className="tarjeta">
        <h3>Registrar utensilio / equipo o feriado</h3>
        <div>
          <input type="text" placeholder="Descripción"
            value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
          <InputCalculo value={costo} onChange={setCosto} placeholder="Costo" decimales={2} />
          <SelectorBuscable
            opciones={cuentas.filter((c) => c.habilitado)}
            valor={idCuenta}
            onCambiar={setIdCuenta}
            obtenerId={(c) => c.id_cuenta}
            obtenerTexto={(c) => `${c.nombre} (saldo: ${fmtBs(c.saldo)})`}
            placeholder="-- Cuenta de dónde sale --"
          />
          <InputCalculo
            placeholder={sugerencia != null ? `Botellas estimadas (sug. ${sugerencia})` : 'Botellas estimadas'}
            value={botellas} onChange={setBotellas} />
          <button className="boton-principal" onClick={() => registrar('utensilios', 'Utensilio')}>Registrar utensilio</button>
          {' '}
          <button className="boton-principal" onClick={() => registrar('feriados', 'Feriado')}>Registrar feriado</button>
        </div>
        <p style={{ fontSize: '0.85em', color: 'var(--apagado)' }}>
          Si dejas "botellas estimadas" vacío, se usa costo × {tasa} = {sugerencia != null ? sugerencia : '—'} botellas.
        </p>

        {mensaje && <p>{mensaje}</p>}
      </section>

      <h3>Items en absorción</h3>
      <p style={{ fontSize: '0.85em', color: 'var(--apagado)' }}>
        Los ítems de tipo <strong>Merma</strong> no se registran aquí: nacen al
        registrar una merma en <strong>Cierre → Mermas</strong> (que descuenta el
        stock) y aparecen en esta tabla automáticamente.
      </p>
      <table className="num-c3 num-c4 num-c5">
        <thead>
          <tr>
            <th>Tipo</th><th>Descripción</th><th>Costo</th>
            <th>Bs/botella</th><th>Botellas restantes</th><th>Estado</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id_item_absorcion} style={it.saldado ? { opacity: 0.5 } : {}}>
              <td>{tipoTexto[it.tipo] || it.tipo}</td>
              <td>{it.descripcion}</td>
              <td>{fmtMoneda(it.costo)}</td>
              <td>{fmtNumero(it.costo_por_botella, 4)}</td>
              <td>{fmtNumero(it.botellas_restantes)} / {fmtNumero(it.botellas_estimadas)}</td>
              <td>{it.saldado ? 'Saldado' : 'Absorbiendo'}</td>
            </tr>
          ))}
          {items.length === 0 && <tr><td colSpan={6}>Sin items en absorción</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

export default PaginaAbsorcion
