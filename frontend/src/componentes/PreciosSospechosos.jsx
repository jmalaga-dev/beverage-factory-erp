import { useEffect, useState } from 'react'
import { apiGet, apiPatch } from '../api'
import { fmtMoneda, fmtNumero } from '../formato'

// Compras con precio sospechoso (mejora 5.2): las que cuestan N veces más o
// menos que la mediana de esa materia en ±12 meses, o con precio 0. Casi
// siempre es una cantidad o un precio mal tipeado (muchas vienen del Excel).
//
// La compra NO se edita: su lote ya entró en el costo de producciones
// cerradas. Se marca:
//   Dudosa   → sale de las estadísticas de precio (simulación, comparación de
//              proveedores, precio sugerido al comprar). Stock, dinero y
//              costos no cambian.
//   Correcta → se miró y el precio es real; deja de aparecer como pendiente.
function PreciosSospechosos() {
  const [abierto, setAbierto] = useState(false)
  const [factor, setFactor] = useState('3')
  const [todas, setTodas] = useState(false)
  const [filas, setFilas] = useState([])
  const [notas, setNotas] = useState({})   // id_compra -> texto de la nota en edición
  const [mensaje, setMensaje] = useState('')

  function cargar() {
    const f = parseFloat(factor)
    if (!(f > 1)) { setMensaje('El factor tiene que ser mayor que 1'); return }
    apiGet(`/compras-sospechosas?factor=${f}&todas=${todas}`)
      .then(setFilas)
      .catch((e) => setMensaje(e.message))
  }

  // Se carga aunque esté plegada, para mostrar cuántas quedan sin revisar en
  // el título: si no, nadie la abriría.
  useEffect(() => { cargar() }, [todas])   // eslint-disable-line react-hooks/exhaustive-deps

  function revisar(c, estado) {
    const nota = notas[c.id_compra] ?? c.nota_revision ?? ''
    apiPatch(`/compras/${c.id_compra}/revision-precio`, { estado, nota })
      .then((r) => { setMensaje(`Compra ${c.id_compra}: ${r.mensaje}`); cargar() })
      .catch((e) => setMensaje(e.message))
  }

  const sinRevisar = filas.filter((c) => !c.estado_revision && c.motivo).length

  const textoMotivo = (c) => {
    if (c.motivo === 'PRECIO_CERO') return 'precio 0'
    if (c.motivo === 'CARO') return `${fmtNumero(c.veces, 1)}× más caro`
    if (c.motivo === 'BARATO') return `${fmtNumero(c.veces, 1)}× más barato`
    return 'dentro de rango'
  }
  const textoReferencia = (c) => {
    if (c.mediana == null) return 'sin historial para comparar'
    const donde = c.alcance_referencia === 'VENTANA' ? '±12 meses' : 'todo su historial'
    return `mediana de ${c.n_referencia}, ${donde}`
  }

  return (
    <section className="tarjeta">
      <h2 style={{ cursor: 'pointer', userSelect: 'none' }} onClick={() => setAbierto(!abierto)}>
        {abierto ? '▾' : '▸'} Compras con precio sospechoso
        {' '}<span style={{ color: sinRevisar ? 'var(--aviso)' : 'var(--apagado)', fontSize: '0.8em' }}>
          ({sinRevisar} sin revisar)
        </span>
      </h2>
      {abierto && (
        <>
          <p style={{ fontSize: '0.85em', color: 'var(--apagado)', marginTop: 0 }}>
            Una compra aparece si su precio por unidad es <strong>{factor || '?'} veces</strong> más
            caro o más barato que la <strong>mediana</strong> de las otras compras de esa materia
            en ±12 meses (si no hay 3, se compara con todo su historial), o si su precio es 0.
            Casi siempre es una cantidad o un precio mal tipeado. La compra <strong>no se
            edita</strong>, porque su lote ya está en el costo de producciones cerradas. Se marca así:
            {' '}<strong>Dudosa</strong> la saca de las estadísticas de precio (simulación,
            comparación de proveedores, precio sugerido), y <strong>Correcta</strong> deja
            constancia de que el precio es real. Ninguna de las dos cambia el stock, el dinero
            ni los costos.
          </p>
          <div style={{ marginBottom: '0.5rem' }}>
            <label>
              Factor:{' '}
              <input type="number" min="1.1" step="0.5" value={factor} style={{ width: '5rem' }}
                onChange={(e) => setFactor(e.target.value)} />
            </label>
            <button onClick={() => { setMensaje(''); cargar() }} style={{ marginLeft: '0.4rem' }}>Buscar</button>
            <label style={{ marginLeft: '1rem' }}>
              <input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} />
              {' '}Incluir las ya revisadas
            </label>
          </div>
          {mensaje && <p>{mensaje}</p>}

          {/* 8 columnas, con datos apilados de a dos: con 12 sueltas la tabla
              se salía de la tarjeta. El div es por si una pantalla angosta
              todavía no alcanza. */}
          <div style={{ overflowX: 'auto' }}>
          <table className="num-c3 num-c4">
            <thead>
              <tr>
                <th>Compra</th><th>Materia prima</th>
                <th>Cantidad / total</th><th>Precio unit.</th>
                <th>Normal</th><th>Diferencia</th>
                <th>Lote / revisión</th><th>Nota y marca</th>
              </tr>
            </thead>
            <tbody>
              {filas.length === 0 && (
                <tr><td colSpan={8}>Nada que revisar con este factor.</td></tr>
              )}
              {filas.map((c) => (
                <tr key={c.id_compra}
                  style={c.estado_revision ? { color: 'var(--apagado)' } : undefined}>
                  <td>
                    {c.id_compra}
                    <div style={{ fontSize: '0.8em', whiteSpace: 'nowrap' }}>{c.fecha}</div>
                  </td>
                  <td>
                    {c.nombre_materia}
                    {c.proveedor && <div style={{ fontSize: '0.8em' }}>{c.proveedor}</div>}
                  </td>
                  <td className="num">
                    {fmtNumero(c.cantidad, 4)} {c.unidad}
                    <div style={{ fontSize: '0.8em' }}>{fmtMoneda(c.precio_total)}</div>
                  </td>
                  <td className="num">{fmtNumero(c.precio_unitario, 4)}</td>
                  <td>
                    {c.mediana == null ? '—' : fmtNumero(c.mediana, 4)}
                    <div style={{ fontSize: '0.8em' }}>{textoReferencia(c)}</div>
                  </td>
                  <td style={{ color: c.motivo && !c.estado_revision ? 'var(--aviso)' : undefined }}>
                    {textoMotivo(c)}
                  </td>
                  <td style={{ fontSize: '0.85em' }}>
                    {c.restante <= 0 ? 'consumido' : c.consumida > 0 ? 'en uso' : 'intacto'}
                    {c.migrada && ' (Excel)'}
                    <div>
                      {c.estado_revision === 'DUDOSA' && <strong style={{ color: 'var(--error)' }}>Dudosa</strong>}
                      {c.estado_revision === 'CORRECTA' && <strong style={{ color: 'var(--exito)' }}>Correcta</strong>}
                      {!c.estado_revision && 'sin revisar'}
                      {c.fecha_revision && ` ${c.fecha_revision}`}
                    </div>
                  </td>
                  <td>
                    <input type="text" placeholder="nota (opcional)" style={{ width: '11rem' }}
                      value={notas[c.id_compra] ?? c.nota_revision ?? ''}
                      onChange={(e) => setNotas({ ...notas, [c.id_compra]: e.target.value })} />
                    <div style={{ whiteSpace: 'nowrap', marginTop: '0.2rem' }}>
                      <button onClick={() => revisar(c, 'DUDOSA')}>Dudosa</button>{' '}
                      <button onClick={() => revisar(c, 'CORRECTA')}>Correcta</button>
                      {c.estado_revision && <> <button onClick={() => revisar(c, null)}>Quitar</button></>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
    </section>
  )
}

export default PreciosSospechosos
