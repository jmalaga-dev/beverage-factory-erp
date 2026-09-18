"""
compras_lote.py
Registrar VARIAS compras de materia prima de una sola vez, como tabla
(mejora: tabla de compras + gasto por prioridad Fabrica->Casa).

A diferencia de compra_dividida.py (que reparte UN precio entre varias
materias primas), aca cada linea ya trae su propio precio; lo que se reparte
es DE QUE CUENTA sale cada linea. Si ni juntando ambas cuentas alcanza, no se
registra nada (todo o nada).

Bloque C: la cuenta FABRICA se DRENA hasta cero antes de tocar CASA. Cuando
una linea no entra completa en lo que queda, se parte.

**Partir una compra parte el LOTE, no solo el pago.** Una fila de Compra es un
lote de inventario y enlaza UN solo Id_Movimiento, asi que no puede pagarse
desde dos cuentas. La linea partida se registra entonces como DOS compras del
mismo insumo, mismo proveedor y misma fecha, cada una pagada entera por su
cuenta, repartiendo la cantidad en la misma proporcion que el precio. El
precio unitario resultante es identico en las dos (y al de la linea original),
asi que el costeo, el stock consolidado y el FIFO no cambian: lo unico que
cambia es que el historial de compras muestra dos filas en vez de una. Es el
mismo mecanismo que ya usa la compra dividida por pliego (3.8), que tambien
registra N Compra en una sola transaccion.

La logica de "que cuenta(s) le tocan a cada linea" es generica (ver reparto.py,
compartida con gastos_lote.py, que usa el orden inverso: Casa->Fabrica).

A CREDITO y PEDIDO PENDIENTE por linea
--------------------------------------
Las dos opciones que ya existian en el formulario de una sola compra (5.1)
ahora tambien valen linea por linea en la tabla. Antes la tabla forzaba
"contado y recibido", asi que para cualquiera de los dos casos habia que salir
a cargar esa compra aparte y la ventaja de la tabla se perdia justo en la
compra menos comoda.

Lo que cambia en el reparto, y es la razon por la que no era gratis: la cuenta
no se drena con el PRECIO de la linea sino con lo que se PAGA AHORA. Una compra
de mil pagando cien consume cien de billetera, no mil; el resto es deuda al
proveedor y no toca ninguna cuenta. Asi que el reparto por prioridad se calcula
sobre el monto pagado, y una linea que se paga entera a credito (paga 0 ahora)
queda FUERA del reparto: no consume saldo, no puede partirse, y no debe empujar
a las lineas siguientes a la segunda billetera. Es el mismo tratamiento que
gastos_lote.py le da a una linea que pago otra persona.

Cuando una linea a credito PARCIAL se parte entre las dos cuentas, se parte en
la proporcion del PAGO (que es lo que el reparto decidio), y el precio y la
cantidad se parten en esa misma proporcion. Cada mitad queda con el mismo
precio unitario y con su propio faltante a deuda, que sumados dan el faltante
de la linea original.

"Pedido pendiente" no afecta el reparto en nada: el dinero sale igual (o se
debe igual); lo unico que cambia es que el lote entra con restante 0 y no se ve
como stock hasta recibirlo.
"""

from decimal import Decimal

from app.decimales import ESCALA_CANTIDAD, ESCALA_DINERO, repartir
from app.servicios.compras import _aplicar_compra
from app.servicios.reparto import cuenta_unica_de_rol, asignar_cuentas_por_linea

# Rol ficticio de la linea que no sale de ninguna cuenta porque se paga entera
# a credito. No es un rol de cuenta real: es la marca de "esta linea no entro
# al reparto", igual que EXTERNO en la tabla de gastos.
ROL_CREDITO = "CREDITO"


def _pago_ahora(linea):
    """Cuanto se paga AHORA por esa linea: el monto pagado si vino, y si no el
    precio entero (contado, comportamiento de siempre). Es lo que drena la
    billetera, y por lo tanto lo que se reparte."""
    monto_pagado = linea.get("monto_pagado")
    if monto_pagado is None:
        return linea["precio_total"]
    return monto_pagado


def _validar(lineas):
    """Valida lo que el reparto no puede ver por si mismo. Se hace ANTES de
    repartir, asi el error no depende de cuanto saldo habia."""
    for linea in lineas:
        monto_pagado = linea.get("monto_pagado")
        if monto_pagado is None:
            continue
        if monto_pagado < 0:
            raise ValueError("El monto pagado de una línea no puede ser negativo")
        if monto_pagado > linea["precio_total"]:
            raise ValueError(
                "El monto pagado de una línea no puede superar su precio total "
                f"(se pagan {monto_pagado} Bs de {linea['precio_total']} Bs)"
            )


def _asignar(sesion, lineas):
    """Resuelve las cuentas Fabrica/Casa y decide de cual(es) sale cada linea
    de compra (drena Fabrica primero, Casa despues).

    Las lineas que no pagan nada ahora (credito total) se apartan antes de
    repartir y se reinsertan en su posicion con el rol ficticio CREDITO: no
    consumen saldo, asi que no pueden mover de cuenta a las que vienen
    despues."""
    _validar(lineas)
    cuenta_fabrica = cuenta_unica_de_rol(sesion, "FABRICA")
    cuenta_casa = cuenta_unica_de_rol(sesion, "CASA")

    indices_con_pago = [i for i, l in enumerate(lineas) if _pago_ahora(l) > 0]
    con_pago = [{"monto": _pago_ahora(lineas[i])} for i in indices_con_pago]

    tramos_con_pago, total_fabrica, total_casa = asignar_cuentas_por_linea(
        con_pago, "FABRICA", cuenta_fabrica.Saldo_Actual_Cuenta,
        "CASA", cuenta_casa.Saldo_Actual_Cuenta,
    )

    asignaciones = [None] * len(lineas)
    for pos, i in enumerate(indices_con_pago):
        asignaciones[i] = tramos_con_pago[pos]
    for i, linea in enumerate(lineas):
        if asignaciones[i] is None:
            asignaciones[i] = [{"rol": ROL_CREDITO, "monto": _pago_ahora(linea)}]

    return cuenta_fabrica, cuenta_casa, asignaciones, total_fabrica, total_casa


def _repartir_en_proporcion_al_pago(total, tramos, escala, que):
    """
    Reparte `total` entre los tramos en la misma proporcion que el PAGO (que es
    lo que decidio el reparto por prioridad). Envuelve a `repartir()`
    (decimales.py), que ya implementa "el ultimo absorbe el redondeo" -- no se
    reescribe ese algoritmo aca, solo se agrega la validacion propia de esta
    pantalla (que ningun tramo quede en cero o negativo). Los pesos son
    `tramo["monto"]`: repartir() ya sabe sumarlos para sacar la proporcion, no
    hace falta pasarle el total pagado aparte.

    Se usa dos veces por linea partida: para la cantidad del lote y para su
    precio. Con una linea de contado precio y pago son iguales, asi que el
    precio repartido coincide con los montos del reparto; con una linea a
    credito parcial el precio es mayor, y cada tramo se queda con su parte del
    precio y con su parte del faltante que va a deuda.
    """
    partes = repartir(total, [tramo["monto"] for tramo in tramos], escala)
    for parte in partes:
        if parte <= 0:
            raise ValueError(
                f"No se puede partir la compra entre dos cuentas: {que} "
                f"({total}) es demasiado chica para repartirla. Cargá esa línea "
                "por separado eligiendo la cuenta a mano."
            )
    return partes


def previsualizar_compras_lote(sesion, lineas):
    """Calcula, SIN registrar nada, de que cuenta saldria cada linea. Sirve
    para mostrar la suma en vivo en el frontend antes de confirmar."""
    if not lineas:
        raise ValueError("Agrega al menos una línea")
    cuenta_fabrica, cuenta_casa, asignaciones, total_fabrica, total_casa = _asignar(sesion, lineas)
    return {
        "asignaciones": asignaciones,
        "total_fabrica": total_fabrica,
        "total_casa": total_casa,
        "saldo_fabrica": cuenta_fabrica.Saldo_Actual_Cuenta,
        "saldo_casa": cuenta_casa.Saldo_Actual_Cuenta,
    }


def registrar_compras_lote(sesion, lineas, fecha=None):
    """
    Registra las compras en una sola transaccion atomica (todo o nada),
    drenando primero la cuenta FABRICA y luego CASA. Una linea que se paga
    entre las dos cuentas genera DOS Compra (ver la nota del encabezado).

    lineas: [{id_materia_prima, cantidad, precio_total, id_proveedor,
              monto_pagado?, recibida?}]
      monto_pagado: None o ausente = contado (se paga el precio entero).
                    Menor al precio = a credito, el faltante va a deuda.
      recibida: False = pedido pendiente (el lote no entra al stock todavia).
    """
    if not lineas:
        raise ValueError("Agrega al menos una línea")

    cuenta_fabrica, cuenta_casa, asignaciones, total_fabrica, total_casa = _asignar(sesion, lineas)
    cuentas = {"FABRICA": cuenta_fabrica, "CASA": cuenta_casa}

    try:
        resultado = []
        for linea, tramos in zip(lineas, asignaciones):
            recibida = linea.get("recibida", True)
            pago_total = _pago_ahora(linea)
            a_credito = pago_total < linea["precio_total"]

            if tramos[0]["rol"] == ROL_CREDITO:
                # No sale plata de ninguna cuenta: una sola Compra, entera, con
                # todo el precio a deuda. La cuenta que se pasa es indistinta
                # (con monto_pagado 0 no se genera ningun movimiento); se usa
                # Fabrica por ser la de mayor prioridad de una compra.
                compras = [{
                    "compra_obj": _aplicar_compra(
                        sesion,
                        id_materia_prima=linea["id_materia_prima"],
                        id_cuenta=cuenta_fabrica.Id_Cuenta,
                        cantidad=linea["cantidad"],
                        precio_total=linea["precio_total"],
                        fecha=fecha,
                        id_proveedor=linea["id_proveedor"],
                        monto_pagado=Decimal(0),
                        recibida=recibida,
                    ),
                    "cuenta": ROL_CREDITO,
                    "monto": Decimal(0),
                    "cantidad": linea["cantidad"],
                }]
            else:
                cantidades = _repartir_en_proporcion_al_pago(
                    linea["cantidad"], tramos, ESCALA_CANTIDAD, "la cantidad",
                )
                precios = _repartir_en_proporcion_al_pago(
                    linea["precio_total"], tramos, ESCALA_DINERO, "el precio",
                )
                compras = []
                for tramo, cantidad, precio in zip(tramos, cantidades, precios):
                    compra = _aplicar_compra(
                        sesion,
                        id_materia_prima=linea["id_materia_prima"],
                        id_cuenta=cuentas[tramo["rol"]].Id_Cuenta,
                        cantidad=cantidad,
                        precio_total=precio,
                        fecha=fecha,
                        id_proveedor=linea["id_proveedor"],
                        # Contado: None deja que _aplicar_compra pague el precio
                        # entero. A credito: se paga justo el tramo del reparto.
                        monto_pagado=(tramo["monto"] if a_credito else None),
                        recibida=recibida,
                    )
                    compras.append({"compra_obj": compra, "cuenta": tramo["rol"],
                                    "monto": tramo["monto"], "cantidad": cantidad})

            resultado.append({
                "tramos": compras,
                "partida": len(compras) > 1,
                "a_credito": a_credito,
                "pendiente": not recibida,
                "faltante": linea["precio_total"] - pago_total,
            })

        sesion.flush()   # asigna los Id_Compra de todos los tramos
        for r in resultado:
            for t in r["tramos"]:
                t["id_compra"] = t.pop("compra_obj").Id_Compra

        sesion.commit()
        return {
            "lineas": resultado,
            "total_fabrica": total_fabrica,
            "total_casa": total_casa,
        }
    except Exception as e:
        sesion.rollback()
        raise e
