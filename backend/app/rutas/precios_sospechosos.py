"""
Rutas de compras con precio sospechoso (mejora 5.2). El criterio y el porque
de cada decision estan en servicios/precios_sospechosos.py.
"""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.dependencias import get_sesion
from app.servicios.precios_sospechosos import (
    listar_compras_sospechosas,
    rango_precio_materia,
    revisar_compra,
)

router = APIRouter(tags=["precios sospechosos"])


@router.get("/compras-sospechosas")
def compras_sospechosas(factor: float | None = None, todas: bool = False,
                        sesion: Session = Depends(get_sesion)):
    """Compras cuyo precio unitario se aleja `factor` veces (3 por defecto)
    de la mediana de esa materia, o con precio 0. Por defecto solo las sin
    revisar; `todas=true` agrega las ya marcadas DUDOSA o CORRECTA."""
    try:
        return listar_compras_sospechosas(sesion, factor=factor, incluir_revisadas=todas)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/rango-precio-materia/{id_materia_prima}")
def rango_precio(id_materia_prima: int, fecha: date | None = None,
                 sesion: Session = Depends(get_sesion)):
    """Rango normal de precio unitario para una compra nueva de esa materia
    (aviso de Compras). `mediana` null = no hay historial para comparar."""
    try:
        return rango_precio_materia(sesion, id_materia_prima, fecha)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class RevisionEntrada(BaseModel):
    # None = quitar la revision (vuelve a "sin revisar").
    estado: str | None = None
    nota: str | None = None


@router.patch("/compras/{id_compra}/revision-precio")
def revisar_precio(id_compra: int, datos: RevisionEntrada, sesion: Session = Depends(get_sesion)):
    """Marca la compra DUDOSA (sale de las estadisticas de precio) o
    CORRECTA (es real). No cambia la compra, su stock ni ningun costo."""
    try:
        estado = revisar_compra(sesion, id_compra, datos.estado, datos.nota)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    mensajes = {
        "DUDOSA": "Compra marcada como dudosa: ya no cuenta en las estadísticas de precio",
        "CORRECTA": "Compra marcada como correcta",
        None: "Revisión quitada: la compra vuelve a estar sin revisar",
    }
    return {"mensaje": mensajes[estado], "id_compra": id_compra, "estado": estado}
