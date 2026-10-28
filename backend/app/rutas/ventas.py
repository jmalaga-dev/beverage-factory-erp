"""
Rutas de ventas: registrar una venta (cabecera + lineas) y listarlas.
"""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.dependencias import get_sesion
from app.models import Cliente, Detalle_Venta, Produccion, Producto_Terminado, Venta
from app.servicios.ventas import registrar_venta
from app.decimales import CantidadEntrada, DineroEntrada

router = APIRouter(tags=["ventas"])


# Esquema de UNA linea de venta. id_cuenta solo se usa con reparto=False.
class LineaVentaEntrada(BaseModel):
    id_produccion: int
    cantidad: CantidadEntrada
    precio_real: CantidadEntrada
    id_cuenta: int | None = None


# Esquema de la venta completa: cabecera + lista de lineas
class VentaEntrada(BaseModel):
    id_cliente: int
    lineas: list[LineaVentaEntrada]
    fecha: date | None = None
    reparto: bool = True   # True = 70/30 automatico Fabrica/Casa (mejora 2.C)
    taxi: DineroEntrada = 0      # taxi/delivery: baja el ingreso neto (item 8)


@router.post("/ventas")
def crear_venta(datos: VentaEntrada, sesion: Session = Depends(get_sesion)):
    try:
        lineas = [
            {
                "id_produccion": linea.id_produccion,
                "cantidad": linea.cantidad,
                "precio_real": linea.precio_real,
                "id_cuenta": linea.id_cuenta,
            }
            for linea in datos.lineas
        ]
        venta = registrar_venta(
            sesion,
            id_cliente=datos.id_cliente,
            lineas=lineas,
            fecha=datos.fecha or date.today(),
            reparto=datos.reparto,
            taxi=datos.taxi,
        )
        return {"mensaje": "Venta registrada", "id_venta": venta.Id_Venta, "lineas": len(lineas)}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class LineaPreviewReparto(BaseModel):
    id_produccion: int
    cantidad: CantidadEntrada
    precio_real: CantidadEntrada


class PreviewRepartoEntrada(BaseModel):
    lineas: list[LineaPreviewReparto]
    taxi: DineroEntrada = 0


@router.post("/ventas/preview-reparto")
def preview_reparto_venta(datos: PreviewRepartoEntrada, sesion: Session = Depends(get_sesion)):
    """Muestra cómo se repartiría el ingreso NETO de una venta entre Fábrica y
    Casa (70/30 con recuperación de inversión), sin registrar nada. Acumula el
    saldo línea por línea.

    El taxi se reparte con `repartir()`, EXACTAMENTE como en registrar_venta():
    no promediado por botella, sino en centavos y por diferencia (la última
    línea absorbe el redondeo). Antes esta vista previa promediaba el taxi por
    botella —una copia vieja de la fórmula que registrar_venta() usaba antes de
    corregirla— y podía mostrar un reparto distinto del que en realidad se iba
    a registrar; con líneas de distinto precio, esa diferencia se nota más al
    acumular el saldo por producto de una línea a la siguiente."""
    from app.models import Produccion
    from app.servicios.saldo_producto import saldo_de_producto, dividir_ingreso
    from app.decimales import a_dinero, repartir

    lineas = datos.lineas
    taxi_por_linea = repartir(datos.taxi, [l.cantidad for l in lineas])

    saldo_por_producto = {}
    detalle = []
    total_fabrica = total_casa = 0.0
    for l, taxi_linea in zip(lineas, taxi_por_linea):
        produccion = sesion.get(Produccion, l.id_produccion)
        if produccion is None:
            raise HTTPException(status_code=400, detail=f"No existe lote {l.id_produccion}")
        pid = produccion.Id_Producto_Terminado
        if pid not in saldo_por_producto:
            saldo_por_producto[pid] = saldo_de_producto(sesion, pid)
        ingreso = a_dinero(l.cantidad * l.precio_real) - taxi_linea
        a_fab, a_casa = dividir_ingreso(saldo_por_producto[pid], ingreso)
        saldo_por_producto[pid] = saldo_por_producto[pid] + ingreso
        total_fabrica += float(a_fab)
        total_casa += float(a_casa)
        detalle.append({
            "id_produccion": l.id_produccion,
            "ingreso": round(float(ingreso), 2),
            "a_fabrica": round(float(a_fab), 2),
            "a_casa": round(float(a_casa), 2),
        })
    return {
        "detalle": detalle,
        "total_fabrica": round(total_fabrica, 2),
        "total_casa": round(total_casa, 2),
    }


@router.get("/ultimo-precio-cliente/{id_cliente}")
def ultimo_precio_cliente(id_cliente: int, sesion: Session = Depends(get_sesion)):
    """Último precio al que ese cliente compró cada producto terminado (mejora
    10.4). Devuelve un mapa {id_producto_terminado: precio}. El precio es por
    PRODUCTO (no por lote): la venta anterior pudo salir de otro lote. Sirve
    para predeterminar el precio de venta a ese cliente; si el producto no
    aparece, no hay historial y el frontend cae al precio sugerido."""
    filas = (
        sesion.query(
            Produccion.Id_Producto_Terminado,
            Detalle_Venta.Precio_Venta_Real,
        )
        .join(Venta, Detalle_Venta.Id_Venta == Venta.Id_Venta)
        .join(Produccion, Detalle_Venta.Id_Produccion == Produccion.Id_Produccion)
        .filter(Venta.Id_Cliente == id_cliente)
        .order_by(Venta.Fecha_Venta.asc(), Venta.Id_Venta.asc())
        .all()
    )
    # Recorriendo en orden ascendente, el último que pisa cada producto es el
    # más reciente.
    ultimo = {}
    for id_producto, precio in filas:
        ultimo[id_producto] = float(precio)
    return ultimo


@router.get("/ventas")
def listar_ventas(
    desde: date | None = None,
    hasta: date | None = None,
    sesion: Session = Depends(get_sesion),
):
    """Ventas con su total, opcionalmente en un rango de fechas (inclusive),
    de la mas nueva a la mas vieja. Sin rango devuelve todo (lo usa
    Devoluciones).

    Una sola consulta agrupada: antes eran dos consultas POR VENTA (cliente y
    detalle), y con miles de ventas la pantalla tardaba varios segundos."""
    q = (
        sesion.query(
            Venta.Id_Venta, Venta.Fecha_Venta, Venta.Taxi_Venta, Cliente.Nombre_Cliente,
            func.count(Detalle_Venta.Id_Venta),
            func.coalesce(func.sum(Detalle_Venta.Cantidad_Venta * Detalle_Venta.Precio_Venta_Real), 0),
        )
        .outerjoin(Cliente, Cliente.Id_Cliente == Venta.Id_Cliente)
        .outerjoin(Detalle_Venta, Detalle_Venta.Id_Venta == Venta.Id_Venta)
        .group_by(Venta.Id_Venta, Venta.Fecha_Venta, Venta.Taxi_Venta, Cliente.Nombre_Cliente)
    )
    if desde is not None:
        q = q.filter(Venta.Fecha_Venta >= desde)
    if hasta is not None:
        q = q.filter(Venta.Fecha_Venta <= hasta)
    resultado = []
    for id_venta, fecha, taxi_venta, nombre_cliente, n_lineas, bruto in q.order_by(
        Venta.Fecha_Venta.desc(), Venta.Id_Venta.desc()
    ):
        # "total" es lo que REALMENTE entro (neto), no lo que pago el cliente:
        # asi el listado coincide con los movimientos de caja de esa venta, y el
        # bruto se obtiene sumando el taxi en vez de restandolo. El bruto va
        # igual, para la pantalla de devoluciones (que reembolsa lo pagado).
        bruto = float(bruto)
        taxi = float(taxi_venta or 0)
        resultado.append({
            "id_venta": id_venta,
            "cliente": nombre_cliente or "?",
            "fecha": str(fecha),
            "lineas": n_lineas,
            "total": round(bruto - taxi, 2),
            "taxi": round(taxi, 2),
            "bruto": round(bruto, 2),
        })
    return resultado


@router.get("/ventas/{id_venta}")
def detalle_venta(id_venta: int, sesion: Session = Depends(get_sesion)):
    """Detalle de una venta: sus lineas con lote, producto, cantidad y precio.
    Lo usa la pantalla de Devoluciones para vincular la devolucion a la venta
    original (autocompletar el reembolso y validar la cantidad)."""
    venta = sesion.get(Venta, id_venta)
    if venta is None:
        raise HTTPException(status_code=404, detail=f"No existe venta con Id {id_venta}")
    cliente = sesion.get(Cliente, venta.Id_Cliente)
    detalles = sesion.query(Detalle_Venta).filter_by(Id_Venta=id_venta).all()
    lineas = []
    for d in detalles:
        produccion = sesion.get(Produccion, d.Id_Produccion)
        producto = sesion.get(Producto_Terminado, produccion.Id_Producto_Terminado) if produccion else None
        lineas.append({
            "id_produccion": d.Id_Produccion,
            # id_producto: lo usa "Repetir venta" para volver a resolver por FIFO
            # (el lote original puede estar agotado).
            "id_producto": produccion.Id_Producto_Terminado if produccion else None,
            "nombre_producto": producto.Descripcion_Producto_Terminado if producto else "?",
            "cantidad": float(d.Cantidad_Venta),
            "precio_real": float(d.Precio_Venta_Real),
        })
    bruto = sum(float(d.Cantidad_Venta) * float(d.Precio_Venta_Real) for d in detalles)
    taxi = float(venta.Taxi_Venta or 0)
    return {
        "id_venta": venta.Id_Venta,
        "id_cliente": venta.Id_Cliente,
        "cliente": cliente.Nombre_Cliente if cliente else "?",
        "fecha": str(venta.Fecha_Venta),
        "lineas": lineas,
        # El precio por linea es el BRUTO (lo que pago el cliente): es lo que se
        # reembolsa en una devolucion. El taxi ya se pago al taxista, no vuelve.
        "bruto": round(bruto, 2),
        "taxi": round(taxi, 2),
        "total": round(bruto - taxi, 2),
    }
