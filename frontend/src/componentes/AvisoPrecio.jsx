import { useEffect, useRef, useState } from 'react'
import { apiGet } from '../api'
import { fmtNumero } from '../formato'

// Aviso de precio fuera de rango al cargar una compra (mejora 5.2). El rango
// sale de /rango-precio-materia: mediana de las compras de esa materia en
// +-12 meses, y "fuera" es N veces mas caro o mas barato (N = 3). Mismo
// criterio que la lista de compras sospechosas, así que lo que avisa acá
// es justo lo que después aparecería allá. NO bloquea: un precio puede
// subir de verdad. Solo pide mirar dos veces antes de registrar.

// Rangos de varias materias a la vez, cacheados por materia y fecha. La
// tabla y el pliego tienen varias materias en pantalla: un pedido por cada
// una, y solo de las que todavía no se trajeron.
export function useRangosPrecio(ids, fecha) {
  const [rangos, setRangos] = useState({})
  // Pedidos ya lanzados: sin esto, un re-render antes de que llegue la
  // respuesta pediría la misma materia otra vez.
  const pedidos = useRef(new Set())
  const clave = (id) => `${id}|${fecha || ''}`
  const faltan = [...new Set(ids.filter((id) => id !== '' && id != null).map(String))]
    .filter((id) => !(clave(id) in rangos) && !pedidos.current.has(clave(id)))

  useEffect(() => {
    faltan.forEach((id) => {
      pedidos.current.add(clave(id))
      const q = fecha ? `?fecha=${fecha}` : ''
      apiGet(`/rango-precio-materia/${id}${q}`)
        .then((r) => setRangos((prev) => ({ ...prev, [clave(id)]: r })))
        .catch(console.error)
    })
  }, [faltan.join(','), fecha])   // eslint-disable-line react-hooks/exhaustive-deps

  return (id) => rangos[clave(id)] || null
}

// 'CARO', 'BARATO', 'CERO' o null (dentro del rango, o sin historial con
// qué comparar).
export function fueraDeRango(rango, unitario) {
  if (unitario == null || Number.isNaN(unitario)) return null
  if (unitario === 0) return 'CERO'
  if (!rango || rango.mediana == null) return null
  if (unitario > rango.maximo) return 'CARO'
  if (unitario < rango.minimo) return 'BARATO'
  return null
}

// Texto corto del aviso, para el confirm() antes de registrar.
export function textoFueraDeRango(rango, unitario, unidad) {
  const tipo = fueraDeRango(rango, unitario)
  if (!tipo) return ''
  if (tipo === 'CERO') return 'el precio es 0'
  const veces = tipo === 'CARO' ? unitario / rango.mediana : rango.mediana / unitario
  return `${fmtNumero(unitario, 4)} por ${unidad || 'unidad'} es ${fmtNumero(veces, 1)} veces más ` +
    `${tipo === 'CARO' ? 'caro' : 'barato'} que lo normal (${fmtNumero(rango.mediana, 4)})`
}

function AvisoPrecio({ rango, unitario, unidad }) {
  const texto = textoFueraDeRango(rango, unitario, unidad)
  if (!texto) return null
  return (
    <span style={{
      marginLeft: '0.4rem', padding: '0.1rem 0.4rem', fontSize: '0.85em',
      color: 'var(--aviso)', background: 'var(--aviso-bg)',
    }}>
      ⚠ Precio fuera de rango: {texto}. ¿Cantidad o precio mal tipeado?
    </span>
  )
}

export default AvisoPrecio
