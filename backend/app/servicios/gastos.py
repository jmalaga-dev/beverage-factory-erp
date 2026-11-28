"""
gastos.py
Logica de negocio para registrar un gasto diario y para consultar el historial
de los ya registrados.
Un gasto sale de UNA cuenta, pertenece a un grupo (etiqueta validada para
analisis), y descuenta el saldo. No toca inventario.
"""

from app.models import (
    Gasto_Extra, Gasto_Extra_Mes, Cuenta, Movimiento, Grupo_Movimiento,
    Compra, Pago_Trabajador_Movimiento,
)


def _aplicar_gasto(sesion, id_cuenta, monto, descripcion, id_grupo=None, fecha=None):
    """
    Aplica un gasto SIN hacer commit: valida y descuenta la cuenta. Se deja
    sin commit para poder COMPONER varios gastos en una sola transaccion
    (la tabla de gastos = N gastos que se registran todos o ninguno; ver
    gastos_lote.py).

    Parametros:
        sesion: la sesion de SQLAlchemy
        id_cuenta: de que cuenta sale el dinero
        monto: cuanto se gasta
        descripcion: en que se gasto
        id_grupo: etiqueta de grupo (comida, mantenimiento, limpieza...), opcional
        fecha: fecha del gasto

    Devuelve: el objeto Movimiento creado (sin commit).
    Lanza ValueError si algo no es valido.
    """

    # ----- 1. VALIDACIONES -----

    cuenta = sesion.get(Cuenta, id_cuenta)
    if cuenta is None:
        raise ValueError(f"No existe cuenta con Id {id_cuenta}")

    if monto <= 0:
        raise ValueError("El monto del gasto debe ser mayor a cero")

    # Si se indica grupo, debe existir (lista validada)
    if id_grupo is not None:
        grupo = sesion.get(Grupo_Movimiento, id_grupo)
        if grupo is None:
            raise ValueError(f"No existe grupo de movimiento con Id {id_grupo}")

    # Validacion clave: la cuenta debe tener saldo suficiente
    if cuenta.Saldo_Actual_Cuenta < monto:
        raise ValueError(
            f"Saldo insuficiente. La cuenta '{cuenta.Nombre_Cuenta}' tiene "
            f"{cuenta.Saldo_Actual_Cuenta} Bs y el gasto es de {monto} Bs"
        )

    # ----- 2. EJECUTAR (sin commit) -----

    # Movimiento de SALIDA (sale de la cuenta, sin destino: gasto real)
    movimiento = Movimiento(
        Fecha_Movimiento=fecha,
        Tipo_Movimiento="SALIDA",
        Id_Cuenta_Origen=id_cuenta,
        Id_Cuenta_Destino=None,
        Monto_Movimiento=monto,
        Descripcion_Movimiento=descripcion,
        Id_Grupo_Movimiento=id_grupo,
    )
    sesion.add(movimiento)

    # Descontar el saldo de la cuenta
    cuenta.Saldo_Actual_Cuenta = cuenta.Saldo_Actual_Cuenta - monto

    return movimiento


def registrar_gasto(sesion, id_cuenta, monto, descripcion, id_grupo=None, fecha=None):
    """Registra un gasto suelto y hace commit. Envuelve a _aplicar_gasto."""
    try:
        movimiento = _aplicar_gasto(
            sesion, id_cuenta, monto, descripcion, id_grupo=id_grupo, fecha=fecha,
        )
        sesion.commit()
        return movimiento
    except Exception as e:
        sesion.rollback()
        raise e


def _aplicar_gasto_externo(sesion, id_cuenta, monto, descripcion,
                           quien_pago, id_grupo=None, fecha=None):
    """
    Aplica SIN commit un gasto que pagó alguien de afuera (ej. la cónyuge): el
    gasto se registra igual (cuenta en los reportes de gastos), pero NO reduce
    tus cuentas — lo financia un aporte externo del mismo monto (item 10b,
    replica el "gasto de otro lado que dio ingreso" del Excel).

    Concretamente: un INGRESO_EXTERNO que entra a la cuenta (+monto) y la
    SALIDA del gasto (-monto). El saldo de la cuenta queda IGUAL (neto cero);
    el gasto aparece como gasto y queda registrado quién lo cubrió.

    Sin commit para poder COMPONER varias líneas en una sola transacción (la
    tabla de gastos puede mezclar líneas propias y externas; ver gastos_lote.py),
    mismo patrón que _aplicar_gasto y _aplicar_compra.

    Devuelve: el Movimiento de SALIDA (el gasto en sí).
    """
    cuenta = sesion.get(Cuenta, id_cuenta)
    if cuenta is None:
        raise ValueError(f"No existe cuenta con Id {id_cuenta}")
    if monto <= 0:
        raise ValueError("El monto del gasto debe ser mayor a cero")
    if not quien_pago or not quien_pago.strip():
        raise ValueError("Indicá quién pagó el gasto (el aporte externo)")
    if id_grupo is not None and sesion.get(Grupo_Movimiento, id_grupo) is None:
        raise ValueError(f"No existe grupo de movimiento con Id {id_grupo}")

    # 1) El aporte externo entra a la cuenta (dinero de fuera de la fábrica)
    ingreso = Movimiento(
        Fecha_Movimiento=fecha,
        Tipo_Movimiento="INGRESO_EXTERNO",
        Id_Cuenta_Origen=None,
        Id_Cuenta_Destino=id_cuenta,
        Monto_Movimiento=monto,
        Descripcion_Movimiento=f"Aporte de {quien_pago.strip()} para: {descripcion}",
    )
    sesion.add(ingreso)
    cuenta.Saldo_Actual_Cuenta = cuenta.Saldo_Actual_Cuenta + monto

    # 2) El gasto sale (SALIDA, cuenta como gasto igual que cualquier otro)
    gasto = Movimiento(
        Fecha_Movimiento=fecha,
        Tipo_Movimiento="SALIDA",
        Id_Cuenta_Origen=id_cuenta,
        Id_Cuenta_Destino=None,
        Monto_Movimiento=monto,
        Descripcion_Movimiento=f"{descripcion} (pagado por {quien_pago.strip()})",
        Id_Grupo_Movimiento=id_grupo,
    )
    sesion.add(gasto)
    cuenta.Saldo_Actual_Cuenta = cuenta.Saldo_Actual_Cuenta - monto

    return gasto


def registrar_gasto_cubierto_externo(sesion, id_cuenta, monto, descripcion,
                                     quien_pago, id_grupo=None, fecha=None):
    """Registra un gasto cubierto por un aporte externo y hace commit.
    Envuelve a _aplicar_gasto_externo. Atómico."""
    try:
        gasto = _aplicar_gasto_externo(
            sesion, id_cuenta, monto, descripcion, quien_pago,
            id_grupo=id_grupo, fecha=fecha,
        )
        sesion.commit()
        return gasto
    except Exception as e:
        sesion.rollback()
        raise e

def ids_movimientos_no_gasto(sesion):
    """
    Ids de movimientos de SALIDA que NO hay que contar como gasto.

    "Gasto" en este sistema se define POR DESCARTE: es una SALIDA que no es el
    pago de una compra, ni el pago a un trabajador, ni el pago de un servicio
    del mes, ni una salida que despues se anulo. Las tres primeras tienen su
    propia tabla y su propio vinculo (Compra.Id_Movimiento,
    Pago_Trabajador_Movimiento, Gasto_Extra_Mes.Id_Movimiento), asi que no
    hay que adivinar por la descripcion: se descartan por el vinculo real.

    La misma regla la aplica balance.py para calcular los gastos de la semana.
    Alla los conjuntos se arman restringidos a las fechas de la foto, porque de
    paso se necesitan los totales de compras/pagos/servicios de esa semana;
    aca se arman completos, que es lo correcto para EXCLUIR: el pago de una
    compra sigue sin ser un gasto aunque la compra sea de otro mes.
    """
    ids = set()
    consultas = (
        sesion.query(Compra.Id_Movimiento),
        # Un pago puede tener varias SALIDA (una por cuenta, migracion 033).
        sesion.query(Pago_Trabajador_Movimiento.Id_Movimiento),
        sesion.query(Gasto_Extra_Mes.Id_Movimiento),
        # Anuladas (migracion 030): la plata volvio a la cuenta, no fue un gasto.
        sesion.query(Movimiento.Id_Movimiento_Anulado).filter(
            Movimiento.Tipo_Movimiento == "ANULACION_SALIDA"
        ),
    )
    for consulta in consultas:
        ids.update(v for (v,) in consulta if v is not None)
    return ids


def listar_gastos(sesion, desde=None, hasta=None):
    """
    Historial de gastos registrados, opcionalmente entre dos fechas.

    Hasta ahora la pantalla de gastos solo escribia: no habia forma de ver
    desde la app que se habia cargado, y para responder "¿ya puse este gasto?"
    habia que abrir la base a mano. Devuelve una fila por MOVIMIENTO, no por
    linea de la tabla de gastos: una linea que se pago entre las dos billeteras
    son dos movimientos, y verlos separados es justamente lo que dice de que
    cuenta salio cada parte.

    Las fechas son inclusivas en los dos extremos (un rango de un solo dia
    trae los gastos de ese dia).
    """
    excluidos = ids_movimientos_no_gasto(sesion)

    q = sesion.query(Movimiento).filter(Movimiento.Tipo_Movimiento == "SALIDA")
    if desde is not None:
        q = q.filter(Movimiento.Fecha_Movimiento >= desde)
    if hasta is not None:
        q = q.filter(Movimiento.Fecha_Movimiento <= hasta)

    filas = []
    for m in q.order_by(Movimiento.Fecha_Movimiento.desc(),
                        Movimiento.Id_Movimiento.desc()).all():
        if m.Id_Movimiento in excluidos:
            continue
        cuenta = sesion.get(Cuenta, m.Id_Cuenta_Origen) if m.Id_Cuenta_Origen else None
        grupo = sesion.get(Grupo_Movimiento, m.Id_Grupo_Movimiento) if m.Id_Grupo_Movimiento else None
        filas.append({
            "id_movimiento": m.Id_Movimiento,
            "fecha": m.Fecha_Movimiento,
            "descripcion": m.Descripcion_Movimiento or "",
            "monto": m.Monto_Movimiento,
            "cuenta": cuenta.Nombre_Cuenta if cuenta else "—",
            "grupo": grupo.Nombre_Grupo_Movimiento if grupo else "(sin grupo)",
        })
    return filas
