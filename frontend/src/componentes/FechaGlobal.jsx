import { createContext, useContext, useState } from 'react'

// Fecha global (mejora 6.10): si se llena, todos los formularios que crean
// registros con fecha la usan por defecto en vez de "hoy". Pensado para el
// caso real de cargar datos atrasados (una semana sin poder registrar, se
// anota en papel y se pasa todo cronológicamente el fin de semana). El
// backend ya acepta `fecha` explícita en todo (`fecha or date.today()`), así
// que esto es puramente un valor por defecto en el frontend.
const FechaGlobalContext = createContext(null)

// Se guarda en localStorage: antes vivía solo en memoria y una recarga de la
// página la vaciaba sin aviso ("" = hoy), y lo que se cargaba después quedaba
// con la fecha de hoy en vez de la fecha atrasada que se estaba pasando. El
// aviso fijo de App.jsx evita el error contrario (olvidarla puesta).
const CLAVE = 'fabrica.fechaGlobal'

function leerGuardada() {
  try { return localStorage.getItem(CLAVE) || '' } catch { return '' }
}

export function FechaGlobalProvider({ children }) {
  const [fechaGlobal, setFechaGlobalEstado] = useState(leerGuardada)  // '' = usar hoy
  const setFechaGlobal = (valor) => {
    setFechaGlobalEstado(valor)
    try {
      if (valor) localStorage.setItem(CLAVE, valor)
      else localStorage.removeItem(CLAVE)
    } catch { /* sin almacenamiento: queda solo en memoria, como antes */ }
  }
  return (
    <FechaGlobalContext.Provider value={{ fechaGlobal, setFechaGlobal }}>
      {children}
    </FechaGlobalContext.Provider>
  )
}

// Hook de conveniencia: devuelve la fecha a mandar en un POST (o null si no
// hay fecha global fijada, para que el backend use hoy como siempre).
export function useFechaGlobal() {
  const ctx = useContext(FechaGlobalContext)
  if (!ctx) throw new Error('useFechaGlobal debe usarse dentro de FechaGlobalProvider')
  return {
    fechaGlobal: ctx.fechaGlobal,
    setFechaGlobal: ctx.setFechaGlobal,
    fechaParaEnviar: ctx.fechaGlobal || null,
  }
}
