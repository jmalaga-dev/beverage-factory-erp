"""
precios_sospechosos.py
Deteccion y revision de compras con precio sospechoso (mejora 5.2).

Hay compras del historico migrado con un precio unitario varias veces mas
barato o mas caro que el resto de esa materia prima: una cantidad o un precio
mal tipeado en el Excel (ej. 0.15 kg cargado en una materia que se mide en
gramos). Como el costo de produccion sale del precio de cada lote (FIFO),
esos errores ensucian la simulacion (1.5) y la comparacion de proveedores.

CRITERIO (decidido con el usuario, oct 2026):
- Precio unitario = precio total / cantidad.
- Referencia = MEDIANA del precio unitario de las DEMAS compras de esa materia
  en +-12 meses alrededor de la fecha de la compra, si hay al menos 3. Si no,
  la mediana de todo su historial (si ahi hay 3). Si tampoco, no se juzga: no
  hay con que comparar.
- Sospechosa si cuesta FACTOR veces mas o FACTOR veces menos que la referencia
  (3 por defecto, ajustable desde la pantalla). Un precio 0 siempre lo es.
- Se usa la mediana y no la media +- desviaciones: con 3 a 6 compras, un solo
  error de 1000x infla la desviacion y la media, y el error se esconde a si
  mismo. La mediana no se mueve. Y se mide en "veces" (cociente) y no en Bs,
  porque los precios van de centavos a cientos segun la materia.
- La ventana es simetrica (antes Y despues de la compra) para que la
  inflacion de 5 anios no marque como "barata" toda compra vieja.

CORRECCION: la compra NUNCA se edita (inmutabilidad del historico: su lote ya
alimento producciones cuyo costo quedo cerrado). Se le anota una revision en
Revision_Precio_Compra: DUDOSA (sale de las estadisticas de precio) o
CORRECTA (se miro y es real; deja de aparecer como pendiente). Stock, dinero
y costos ya calculados no cambian en ningun caso.
"""

from datetime import date
from decimal import Decimal
from statistics import median

from sqlalchemy import select

from app.config import (
    FACTOR_PRECIO_SOSPECHOSO,
    MIN_VECINAS_PRECIO_SOSPECHOSO,
    VENTANA_PRECIO_SOSPECHOSO_MESES,
)
from app.models import Compra, Materia_Prima, Proveedor, Revision_Precio_Compra

ESTADOS_REVISION = ["DUDOSA", "CORRECTA"]

# La ventana en dias (12 meses = 365 dias). Los meses calendario exactos no
# cambian nada en un criterio que ya es aproximado por naturaleza.
DIAS_VENTANA = round(VENTANA_PRECIO_SOSPECHOSO_MESES * 365.25 / 12)


def excluir_dudosas(consulta):
    """
    Filtra de una consulta sobre Compra las marcadas DUDOSA. Es el unico
    lugar que define "fuera de las estadisticas": lo usan la simulacion, la
    comparacion de proveedores y el precio sugerido al comprar. NO se usa en
    costos, stock ni balance, que siguen con el precio real de cada lote.
    """
    dudosas = select(Revision_Precio_Compra.Id_Compra).where(
        Revision_Precio_Compra.Estado_Revision == "DUDOSA"
    )
    return consulta.filter(Compra.Id_Compra.not_in(dudosas))


def _unitario(compra):
    return Decimal(compra.Precio_Compra) / Decimal(compra.Cantidad_Compra)


def _referencia(otras, fecha):
    """
    Mediana de referencia para una compra en `fecha`, a partir de `otras`
    (lista de (fecha, unitario) de la misma materia, ya sin la compra misma ni
    las dudosas). Devuelve (mediana, n, alcance) o None si no hay con que
    comparar. alcance: "VENTANA" (+-12 meses) o "HISTORIAL" (todo).
    """
    cerca = [u for f, u in otras if abs((f - fecha).days) <= DIAS_VENTANA]
    if len(cerca) >= MIN_VECINAS_PRECIO_SOSPECHOSO:
        return median(cerca), len(cerca), "VENTANA"
    if len(otras) >= MIN_VECINAS_PRECIO_SOSPECHOSO:
        return median(u for _, u in otras), len(otras), "HISTORIAL"
    return None


def _veces(unitario, mediana):
    """Cuantas veces se aleja el precio de la mediana, siempre >= 1, para
    que "3 veces mas caro" y "3 veces mas barato" pesen igual. None si alguno
    es 0 (no hay cociente; el precio 0 se marca aparte)."""
    if unitario <= 0 or mediana <= 0:
        return None
    return max(unitario / mediana, mediana / unitario)


def listar_compras_sospechosas(sesion, factor=None, incluir_revisadas=False):
    """
    Compras cuyo precio unitario se aleja `factor` veces o mas de su
    referencia, o que tienen precio 0, con el contexto para decidir si es un
    error: la mediana, contra cuantas compras se comparo, si el lote ya se
    consumio y la revision que tenga.

    Por defecto solo las SIN revisar (lo pendiente de mirar). Con
    `incluir_revisadas` vienen tambien las ya marcadas, sospechosas o no con
    el factor actual, para poder deshacer una revision.
    """
    factor = Decimal(str(factor if factor is not None else FACTOR_PRECIO_SOSPECHOSO))
    if factor <= 1:
        raise ValueError("El factor tiene que ser mayor que 1")

    revisiones = {r.Id_Compra: r for r in sesion.query(Revision_Precio_Compra).all()}
    compras = sesion.query(Compra).filter(Compra.Cantidad_Compra > 0).all()

    por_materia = {}
    for c in compras:
        por_materia.setdefault(c.Id_Materia_Prima, []).append(c)

    materias = {m.Id_Materia_Prima: m for m in sesion.query(Materia_Prima).all()}
    proveedores = {p.Id_Proveedor: p.Nombre_Proveedor for p in sesion.query(Proveedor).all()}

    resultado = []
    for id_mp, lista in por_materia.items():
        # Las dudosas no sirven de referencia para nadie: un error no debe
        # hacer parecer normal a otro error parecido.
        validas = [
            (c.Id_Compra, c.Fecha_Compra, _unitario(c))
            for c in lista
            if getattr(revisiones.get(c.Id_Compra), "Estado_Revision", None) != "DUDOSA"
        ]
        for c in lista:
            rev = revisiones.get(c.Id_Compra)
            if rev is not None and not incluir_revisadas:
                continue
            unitario = _unitario(c)
            otras = [(f, u) for i, f, u in validas if i != c.Id_Compra]
            ref = _referencia(otras, c.Fecha_Compra)
            mediana, n, alcance = ref if ref else (None, 0, None)

            if unitario == 0:
                motivo = "PRECIO_CERO"
                veces = None
            else:
                veces = _veces(unitario, mediana) if mediana is not None else None
                if veces is None or veces < factor:
                    motivo = None
                else:
                    motivo = "CARO" if unitario > mediana else "BARATO"

            if motivo is None and rev is None:
                continue

            mp = materias.get(id_mp)
            resultado.append({
                "id_compra": c.Id_Compra,
                "id_materia_prima": id_mp,
                "nombre_materia": mp.Descripcion_Materia_Prima if mp else "?",
                "unidad": mp.Unidad_Materia_Prima if mp else "",
                "fecha": c.Fecha_Compra.isoformat(),
                "cantidad": float(c.Cantidad_Compra),
                "precio_total": float(c.Precio_Compra),
                "precio_unitario": float(unitario),
                "mediana": float(mediana) if mediana is not None else None,
                "veces": round(float(veces), 1) if veces is not None else None,
                "motivo": motivo,              # CARO / BARATO / PRECIO_CERO / None
                "n_referencia": n,
                "alcance_referencia": alcance,  # VENTANA / HISTORIAL / None
                # Si se consumio, su precio ya esta dentro del costo de alguna
                # produccion: la revision no lo cambia (se avisa en pantalla).
                "consumida": float(c.Cantidad_Compra - c.Cantidad_Restante_Compra),
                "restante": float(c.Cantidad_Restante_Compra),
                "migrada": c.Id_Movimiento is None,
                "proveedor": proveedores.get(c.Id_Proveedor),
                "estado_revision": rev.Estado_Revision if rev else None,
                "nota_revision": rev.Nota_Revision if rev else None,
                "fecha_revision": rev.Fecha_Revision.isoformat() if rev else None,
            })

    # Lo mas grosero primero: precio 0, despues por cuantas veces se aleja.
    resultado.sort(key=lambda r: (
        r["motivo"] != "PRECIO_CERO",
        -(r["veces"] or 0),
        r["nombre_materia"],
    ))
    return resultado


def rango_precio_materia(sesion, id_materia_prima, fecha=None):
    """
    Rango "normal" de precio unitario para una compra NUEVA de esa materia en
    `fecha` (por defecto hoy): mediana de referencia y los limites
    mediana/factor .. mediana*factor. Lo usa el aviso de Compras antes de
    registrar. Mismo criterio que el detector, sin las dudosas.
    """
    if sesion.get(Materia_Prima, id_materia_prima) is None:
        raise ValueError(f"No existe materia prima con Id {id_materia_prima}")
    fecha = fecha or date.today()
    filas = excluir_dudosas(
        sesion.query(Compra.Fecha_Compra, Compra.Precio_Compra, Compra.Cantidad_Compra)
        .filter(Compra.Id_Materia_Prima == id_materia_prima, Compra.Cantidad_Compra > 0)
    ).all()
    otras = [(f, Decimal(p) / Decimal(c)) for f, p, c in filas]
    ref = _referencia(otras, fecha)
    factor = Decimal(str(FACTOR_PRECIO_SOSPECHOSO))
    if ref is None:
        return {"mediana": None, "minimo": None, "maximo": None,
                "n": len(otras), "alcance": None, "factor": float(factor)}
    mediana, n, alcance = ref
    return {
        "mediana": float(mediana),
        "minimo": float(mediana / factor),
        "maximo": float(mediana * factor),
        "n": n,
        "alcance": alcance,
        "factor": float(factor),
    }


def revisar_compra(sesion, id_compra, estado, nota=None):
    """
    Marca una compra como DUDOSA o CORRECTA, o borra su revision (estado
    None) para devolverla a "sin revisar". Solo toca Revision_Precio_Compra:
    la compra, su stock, su movimiento y los costos que alimento quedan igual.
    Borrar la revision si es un DELETE real, porque es una anotacion y no un
    hecho del negocio (no hay historial que perder).
    """
    if estado is not None and estado not in ESTADOS_REVISION:
        raise ValueError(f"Estado inválido: usar {', '.join(ESTADOS_REVISION)} o vacío")
    if sesion.get(Compra, id_compra) is None:
        raise ValueError(f"No existe compra con Id {id_compra}")
    nota = (nota or "").strip() or None

    try:
        rev = sesion.get(Revision_Precio_Compra, id_compra)
        if estado is None:
            if rev is not None:
                sesion.delete(rev)
        elif rev is None:
            rev = Revision_Precio_Compra(
                Id_Compra=id_compra, Estado_Revision=estado,
                Nota_Revision=nota, Fecha_Revision=date.today(),
            )
            sesion.add(rev)
        else:
            rev.Estado_Revision = estado
            rev.Nota_Revision = nota
            rev.Fecha_Revision = date.today()
        sesion.commit()
    except Exception:
        sesion.rollback()
        raise
    return estado
