"""
Rutas de pagos a trabajadores: pago sugerido y registro del pago semanal.
"""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.dependencias import get_sesion
from app.servicios.pagos import (
    calcular_pago_sugerido, listar_trabajadores_con_deuda, previsualizar_pago,
    registrar_pago_semanal,
)
from app.decimales import DineroEntrada

router = APIRouter(tags=["pagos"])


@router.get("/trabajadores-con-deuda")
def ver_trabajadores_con_deuda(sesion: Session = Depends(get_sesion)):
    """Trabajadores con jornadas sin pagar, para el desplegable de Pagos (item 12)."""
    return [
        {**t, "monto_sugerido": float(t["monto_sugerido"])}
        for t in listar_trabajadores_con_deuda(sesion)
    ]


@router.get("/trabajadores/{id_trabajador}/pago-sugerido")
def ver_pago_sugerido(id_trabajador: int, sesion: Session = Depends(get_sesion)):
    """Calcula cuanto se le debe a un trabajador (horas pendientes x tarifa)."""
    try:
        sugerido, pendientes = calcular_pago_sugerido(sesion, id_trabajador)
        return {
            "id_trabajador": id_trabajador,
            "monto_sugerido": float(sugerido),
            "jornadas_pendientes": len(pendientes),
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class PagoEntrada(BaseModel):
    id_trabajador: int
    # None = repartir por prioridad Fabrica -> Casa (2C); un Id = todo de esa cuenta.
    id_cuenta: int | None = None
    monto_real: DineroEntrada
    fecha: date | None = None


class PagoPreviewEntrada(BaseModel):
    monto_real: DineroEntrada


@router.post("/pagos/preview")
def previsualizar_pago_ruta(datos: PagoPreviewEntrada, sesion: Session = Depends(get_sesion)):
    """Calcula, sin registrar nada, de qué cuenta(s) saldría el pago por
    prioridad (Fábrica primero, el resto de Casa)."""
    try:
        previa = previsualizar_pago(sesion, datos.monto_real)
        return {
            "tramos": [{**t, "monto": float(t["monto"])} for t in previa["tramos"]],
            "saldo_fabrica": float(previa["saldo_fabrica"]),
            "saldo_casa": float(previa["saldo_casa"]),
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/pagos")
def crear_pago(datos: PagoEntrada, sesion: Session = Depends(get_sesion)):
    """Registra el pago semanal a un trabajador. Sin cuenta, sale por
    prioridad (un movimiento por cuenta usada); con cuenta, todo de ella."""
    try:
        pago = registrar_pago_semanal(
            sesion,
            id_trabajador=datos.id_trabajador,
            id_cuenta=datos.id_cuenta,
            monto_real=datos.monto_real,
            fecha=datos.fecha or date.today(),
        )
        return {
            "mensaje": "Pago registrado",
            "id_pago": pago.Id_Pago_Trabajador,
            "sugerido": float(pago.Monto_Sugerido_Pago),
            "real": float(pago.Monto_Real_Pago),
            "cuentas": [
                {"nombre": m.cuenta_origen.Nombre_Cuenta, "monto": float(m.Monto_Movimiento)}
                for m in pago.movimientos
            ],
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
