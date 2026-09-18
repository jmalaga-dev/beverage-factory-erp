"""
Rutas de jornadas de trabajo (registro de horas; no mueven dinero).
"""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.dependencias import get_sesion
from app.models import Registro_Trabajador, Trabajador
from app.servicios.jornadas_lote import registrar_jornadas_lote
from app.servicios.trabajadores import editar_jornada, eliminar_jornada, registrar_jornada
from app.decimales import CantidadEntrada

router = APIRouter(tags=["jornadas"])


class JornadaEntrada(BaseModel):
    id_trabajador: int
    horas: CantidadEntrada
    fecha: date | None = None


@router.post("/jornadas")
def crear_jornada(datos: JornadaEntrada, sesion: Session = Depends(get_sesion)):
    """Registra una jornada de trabajo (solo horas, no mueve dinero)."""
    try:
        jornada = registrar_jornada(
            sesion,
            id_trabajador=datos.id_trabajador,
            horas=datos.horas,
            fecha=datos.fecha or date.today(),
        )
        return {"mensaje": "Jornada registrada", "id_jornada": jornada.Id_Registro_Trabajador}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class LineaJornadaLote(BaseModel):
    id_trabajador: int
    horas: CantidadEntrada | None = None   # None o 0 = esa persona no vino ese dia (se omite)


class JornadasLoteEntrada(BaseModel):
    lineas: list[LineaJornadaLote]
    fecha: date | None = None


@router.post("/jornadas-lote")
def crear_jornadas_lote(datos: JornadasLoteEntrada, sesion: Session = Depends(get_sesion)):
    """Registra una jornada por cada trabajador con horas > 0 (pase de lista
    diario, mejora 10.9). Las lineas en 0/vacio se omiten sin error."""
    try:
        lineas = [{"id_trabajador": l.id_trabajador, "horas": l.horas} for l in datos.lineas]
        resultado = registrar_jornadas_lote(sesion, lineas=lineas, fecha=datos.fecha or date.today())
        return {
            "mensaje": f"{len(resultado)} jornada(s) registrada(s)",
            "lineas": [
                {"id_trabajador": r["id_trabajador"], "id_jornada": r["id_jornada"]}
                for r in resultado
            ],
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/jornadas")
def listar_jornadas(sesion: Session = Depends(get_sesion)):
    jornadas = sesion.query(Registro_Trabajador).all()
    resultado = []
    for j in jornadas:
        trabajador = sesion.get(Trabajador, j.Id_Trabajador)
        pagada = j.Id_Pago_Trabajador is not None
        sin_usar = j.Horas_Restante_Registro_Trabajador == j.Horas_Registro_Trabajador
        resultado.append({
            "id_jornada": j.Id_Registro_Trabajador,
            "id_trabajador": j.Id_Trabajador,
            "nombre_trabajador": trabajador.Nombre_Trabajador if trabajador else "?",
            "fecha": str(j.Fecha_Registro_Trabajador),
            "horas": float(j.Horas_Registro_Trabajador),
            "horas_restantes": float(j.Horas_Restante_Registro_Trabajador or 0),
            "pagada": pagada,
            "intacta": pagada is False and sin_usar,  # se puede editar/eliminar
        })
    return resultado


class JornadaEdicion(BaseModel):
    id_trabajador: int | None = None
    horas: CantidadEntrada | None = None
    fecha: date | None = None


@router.patch("/jornadas/{id_jornada}")
def actualizar_jornada(id_jornada: int, datos: JornadaEdicion, sesion: Session = Depends(get_sesion)):
    """Corrige una jornada mal registrada. Solo si esta intacta (sin usar y sin pagar)."""
    try:
        jornada = editar_jornada(
            sesion,
            id_jornada=id_jornada,
            id_trabajador=datos.id_trabajador,
            horas=datos.horas,
            fecha=datos.fecha,
        )
        return {"mensaje": "Jornada actualizada", "id_jornada": jornada.Id_Registro_Trabajador}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/jornadas/{id_jornada}")
def borrar_jornada(id_jornada: int, sesion: Session = Depends(get_sesion)):
    """Anula una jornada mal registrada. Solo si esta intacta (sin usar y sin pagar)."""
    try:
        eliminar_jornada(sesion, id_jornada=id_jornada)
        return {"mensaje": "Jornada eliminada"}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
