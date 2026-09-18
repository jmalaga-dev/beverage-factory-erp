// Evalúa una expresión aritmética simple escrita en una caja de texto, para
// poder tipear "45*3", "72*3" o "500*0.25" en vez de calcular a mano el total
// (items 2 y 11 — replica lo que en Excel se hacía con celdas). Solo permite
// dígitos, punto, los operadores + - * / y paréntesis: al no aceptar letras, la
// expresión no puede referenciar nada del entorno, así que evaluarla con
// Function es seguro en esta app local de un solo usuario (la coma se toma como
// separador decimal). Devuelve un número finito, o NaN si está vacía o es
// inválida — quien la use decide qué hacer con el NaN (avisar, ignorar).

// Decimales a los que se recorta el resultado. JavaScript calcula en punto
// flotante binario, así que "80/6" da 13.333333333333334 y "24.3*3" da
// 72.89999999999999: colas de 16 dígitos que NO son precisión, son el error de
// representación del binario. El resultado de esta caja se manda al backend y
// se guarda, y un saldo es un acumulado: la cola se queda pegada para siempre
// (era justo el error que aparecía en las planillas del Excel). Recortando acá,
// en el único lugar donde se evalúan estas operaciones, "80/6" guarda
// 13,333333 y "24.3*3" guarda 72,9.
//
// 6 y no 2 porque la misma caja se usa para cantidades y horas, donde un
// tercer decimal puede ser real (un lote repartido entre lo que rindió). Es la
// misma precisión con la que el backend reparte cantidades entre lotes; los
// montos de dinero los recorta el backend a centavos aparte.
const DECIMALES = 6

export function evaluar(texto) {
  if (texto === null || texto === undefined) return NaN
  const limpio = String(texto).trim().replace(/,/g, '.')
  if (limpio === '') return NaN
  if (!/^[0-9+\-*/.()\s]+$/.test(limpio)) return NaN
  try {
    const valor = Function(`"use strict";return (${limpio})`)()
    if (typeof valor !== 'number' || !isFinite(valor)) return NaN
    // Number(toFixed) y no Math.round(x*1e6)/1e6: multiplicar por un millón
    // vuelve a pasar por el binario y puede correr el último dígito. toFixed
    // redondea sobre la representación decimal, y Number vuelve a número (no
    // se devuelve el texto: quien llama espera un número para comparar y sumar).
    return Number(valor.toFixed(DECIMALES))
  } catch {
    return NaN
  }
}
