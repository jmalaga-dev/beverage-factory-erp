import { useState } from 'react'

// Tabla de solo lectura, plegable (mismo patron que Catalogos), con
// buscador (filtra por cualquier columna) y ordenada alfabeticamente
// por una clave. Pensada para listas largas tipo catalogo (ver 6.3/6.4).
//
// estiloFila: opcional, (fila) => objeto de estilo. Para marcar visualmente
// filas segun su estado (ej. una deuda ya saldada, atenuada).
// totales: opcional, array de `key` de columnas a sumar (ej. ['stock_total',
// 'paquetes_equivalentes']). Agrega una fila "Total" al pie, calculada sobre
// las filas FILTRADAS (respeta la busqueda). Pensado para sumatorias donde una
// sola unidad no alcanza (item 13): stock en botellas Y su equivalente en
// paquetes a la vez, sin tener que elegir una.
// acciones: opcional, (fila) => nodo JSX. Si se pasa, agrega una columna
// "Acciones" al final con lo que devuelva (ej. un boton Eliminar por fila).
// claveFecha: opcional, `key` de la columna de fecha (texto ISO 'YYYY-MM-DD').
// Si se pasa, aparecen dos cajas "desde/hasta" que filtran por ese rango.
// Hace falta en las tablas de historial (gastos, movimientos): el buscador por
// texto sirve para "en que se gastO", pero la pregunta habitual es "que cargue
// esta semana", y sin rango habria que leer miles de filas. El filtro es del
// lado del cliente: se aplica sobre lo que la pagina ya trajo, asi que la
// pagina puede ademas pedirle al backend un rango mas chico.
// orden: opcional, 'asc' (default, alfabetico) o 'desc'. Un historial se lee
// de lo mas nuevo a lo mas viejo.
//
// Alineacion (6.9): una columna cuyos valores son todos numeros (el backend
// manda importes y cantidades como number) va a la derecha, para que las
// cifras queden encolumnadas. Se mira el valor crudo, no el formateado:
// fmtMoneda devuelve texto. Un celular llega como texto y queda a la
// izquierda, que es lo correcto. `num: true/false` en la columna lo fuerza.
function esColumnaNumerica(filas, c) {
  if (c.num !== undefined) return c.num
  const valores = filas.map((f) => f[c.key]).filter((v) => v !== null && v !== undefined && v !== '')
  return valores.length > 0 && valores.every((v) => typeof v === 'number')
}

function TablaFiltrable({
  titulo, filas, columnas, claveOrden, abiertoInicial = false, estiloFila,
  totales, acciones, claveFecha, orden = 'asc',
}) {
  const [filtro, setFiltro] = useState('')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')

  const [abierto, setAbierto] = useState(abiertoInicial)

  // Las fechas llegan como texto ISO ('2026-09-17'), que se compara
  // alfabeticamente igual que cronologicamente: no hace falta convertir a Date.
  const enRango = (f) => {
    if (!claveFecha) return true
    const valor = String(f[claveFecha] ?? '')
    if (desde && valor < desde) return false
    if (hasta && valor > hasta) return false
    return true
  }

  const filtradas = filas
    .filter(enRango)
    .filter((f) =>
      columnas.some((c) => String(f[c.key] ?? '').toLowerCase().includes(filtro.toLowerCase()))
    )
    .sort((a, b) => {
      const cmp = String(a[claveOrden]).localeCompare(String(b[claveOrden]), 'es')
      return orden === 'desc' ? -cmp : cmp
    })

  const numericas = new Set(columnas.filter((c) => esColumnaNumerica(filas, c)).map((c) => c.key))
  const clase = (c) => (numericas.has(c.key) ? 'num' : undefined)

  const sumas = totales && filtradas.length > 0
    ? Object.fromEntries(totales.map((key) => [key, filtradas.reduce((s, f) => s + (Number(f[key]) || 0), 0)]))
    : null

  return (
    <div style={{ marginBottom: '1rem' }}>
      <h3 style={{ cursor: 'pointer', userSelect: 'none' }} onClick={() => setAbierto(!abierto)}>
        {abierto ? '▾' : '▸'} {titulo} ({filas.length})
      </h3>
      {abierto && (
        <>
          {claveFecha && (
            <div style={{ marginBottom: '0.5rem' }}>
              <label>
                Desde:{' '}
                <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
              </label>
              <label style={{ marginLeft: '0.5rem' }}>
                Hasta:{' '}
                <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
              </label>
              {(desde || hasta) && (
                <button style={{ marginLeft: '0.5rem' }}
                  onClick={() => { setDesde(''); setHasta('') }}>
                  quitar fechas
                </button>
              )}
              <span style={{ marginLeft: '0.5rem', color: 'var(--apagado)', fontSize: '0.85em' }}>
                {filtradas.length} de {filas.length}
              </span>
            </div>
          )}
          <input
            type="text"
            placeholder="Buscar..."
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            style={{ display: 'block', marginBottom: '0.5rem' }}
          />
          <table>
            <thead>
              <tr>
                {columnas.map((c) => <th key={c.key} className={clase(c)}>{c.label}</th>)}
                {acciones && <th>Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {filtradas.length === 0 && (
                <tr><td colSpan={columnas.length + (acciones ? 1 : 0)}>Sin resultados</td></tr>
              )}
              {filtradas.map((f, i) => (
                <tr key={i} style={estiloFila ? estiloFila(f) : undefined}>
                  {columnas.map((c) => (
                    <td key={c.key} className={clase(c)}>{c.formato ? c.formato(f[c.key], f) : f[c.key]}</td>
                  ))}
                  {acciones && <td>{acciones(f)}</td>}
                </tr>
              ))}
              {sumas && (
                <tr className="fila-total">
                  {columnas.map((c, i) => (
                    <td key={c.key} className={clase(c)}>
                      {c.key in sumas
                        ? (c.formato ? c.formato(sumas[c.key]) : sumas[c.key])
                        : (i === 0 ? 'Total' : '')}
                    </td>
                  ))}
                  {acciones && <td></td>}
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

export default TablaFiltrable
