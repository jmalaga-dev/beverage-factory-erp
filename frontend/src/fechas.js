// fechas.js
// Fechas en el formato 'YYYY-MM-DD' que usan los <input type="date"> y que el
// backend recibe tal cual.
//
// Siempre en hora LOCAL, nunca en UTC. A las 11 de la noche en Bolivia (UTC-4)
// ya es el día siguiente en UTC, así que un toISOString() directo devolvería
// mañana; compensando el timezone offset antes de convertir se evita el
// corrimiento. Es el mismo idiom que ya usaban la fecha global y el cierre
// semanal, cada uno con su copia local: vive acá una sola vez.

function aISO(fecha) {
  return new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 10)
}

export function hoyISO() {
  return aISO(new Date())
}

// Fecha de hace `dias` días contada desde hoy.
export function haceDiasISO(dias) {
  const d = new Date()
  d.setDate(d.getDate() - dias)
  return aISO(d)
}

// Fecha de hace `dias` días contada desde una fecha ISO dada. La 'T00:00:00'
// es necesaria: sin hora, el navegador interpreta 'YYYY-MM-DD' como UTC y en
// una zona negativa la fecha queda un día atrás. setDate() con un número
// negativo resuelve solo el cambio de mes y de año.
export function menosDias(iso, dias) {
  const d = new Date(iso + 'T00:00:00')
  d.setDate(d.getDate() - dias)
  return aISO(d)
}
