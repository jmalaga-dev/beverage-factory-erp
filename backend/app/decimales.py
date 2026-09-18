"""
decimales.py
Punto UNICO donde se decide con cuantos decimales se guarda cada numero.

El problema que resuelve
-----------------------
Las columnas numericas son `Numeric` sin escala: PostgreSQL guarda fielmente
todos los decimales que le manden, y hasta ahora nadie recortaba nada. Eso dejo
entrar dos clases de basura:

  1) Colas de float de 16 digitos que llegan desde el navegador. La caja de
     texto que acepta operaciones evalua "80/6" con el float de JavaScript y
     manda 13.333333333333334; un precio tecleado como una operacion terminaba
     guardado con 15 decimales.
  2) Colas de Decimal de 28 digitos que genera el backend solo, en cada
     division sin cuantizar (el taxi por botella, el costo por botella de un
     item de absorcion, las horas heredadas por unidad, el reparto de un pliego).

Ninguna de las dos es inofensiva: el saldo de una cuenta es un acumulado, asi
que una cola se queda pegada para siempre y ademas se PROPAGA -- cuando una
linea se parte entre dos billeteras, el limite del reparto es el saldo sucio, y
los dos tramos nacen sucios. Es el mismo sintoma que se arrastraba del Excel.

Por que se resuelve en el tipo de la columna y no en cada servicio
------------------------------------------------------------------
Hay una docena de servicios que escriben dinero (gastos, compras, ventas,
pagos, deudas, transferencias, absorcion, prorrateo, cierre, devoluciones...).
Cuantizar "en cada uno" es una regla que hay que recordar aplicar, y el dia que
se agregue el servicio trece vuelve el problema. Envolviendo el tipo de la
columna, el recorte pasa en el unico lugar por el que TODOS tienen que pasar:
el momento de escribir en la base. No hay forma de saltearlo.

Las dos escalas
---------------
DINERO (2 decimales): todo monto que se mueve o se acumula. El boliviano tiene
centavos; un tercer decimal en un saldo no es precision, es ruido.

CANTIDAD (6 decimales): cantidades, horas y precios UNITARIOS. No se recortan a
2 porque un unitario legitimamente puede tener mas decimales (dividir un lote
entre las unidades que rindio) y recortarlo ahi si distorsionaria el costeo. 6
es la misma precision con la que el FIFO reparte cantidades entre lotes.
"""

from decimal import Decimal, ROUND_HALF_UP
from typing import Annotated

from pydantic import AfterValidator
from sqlalchemy import Numeric
from sqlalchemy.types import TypeDecorator

# Las dos escalas, como Decimal listo para quantize()
ESCALA_DINERO = Decimal("0.01")
ESCALA_CANTIDAD = Decimal("0.000001")


def redondear(valor, escala):
    """Recorta `valor` a `escala` decimales, con redondeo comercial (0.005 sube).

    Acepta Decimal, int, float o str y devuelve siempre Decimal (o None si
    entra None, para no inventar un 0 donde la columna admite NULL). El float
    se convierte via str a proposito: Decimal(0.1) da el binario exacto
    (0.1000000000000000055511151231257827), mientras Decimal(str(0.1)) da el
    0.1 que la persona escribio.
    """
    if valor is None:
        return None
    if isinstance(valor, Decimal):
        d = valor
    elif isinstance(valor, float):
        d = Decimal(str(valor))
    else:
        d = Decimal(valor)
    return d.quantize(escala, rounding=ROUND_HALF_UP)


def a_dinero(valor):
    """Redondea a centavos. Para montos que se mueven o se acumulan."""
    return redondear(valor, ESCALA_DINERO)


def a_cantidad(valor):
    """Redondea a 6 decimales. Para cantidades, horas y precios unitarios."""
    return redondear(valor, ESCALA_CANTIDAD)


def repartir(total, pesos, escala=ESCALA_DINERO):
    """
    Reparte `total` en partes proporcionales a `pesos`, de forma que las partes
    sumen EXACTAMENTE el total (sin centavos perdidos ni inventados).

    Todas las partes menos la ultima se cuantizan; la ultima absorbe la
    diferencia. Es el mismo criterio que ya usaban el prorrateo mensual y la
    compra dividida, escrito una sola vez para poder reutilizarlo (lo necesita
    el reparto del taxi entre las lineas de una venta).

    Con `pesos` que suman cero devuelve ceros: no hay proporcion que aplicar.
    """
    total = redondear(total, escala)
    suma_pesos = sum(pesos, Decimal(0))
    if suma_pesos == 0:
        return [Decimal(0).quantize(escala) for _ in pesos]

    partes = []
    asignado = Decimal(0)
    for i, peso in enumerate(pesos):
        if i == len(pesos) - 1:
            parte = total - asignado
        else:
            parte = redondear(total * Decimal(peso) / suma_pesos, escala)
            asignado += parte
        partes.append(parte)
    return partes


class _NumericoRedondeado(TypeDecorator):
    """Columna Numeric que recorta a una escala fija al ESCRIBIR.

    Solo se toca `process_bind_param` (Python -> base). La lectura no se toca:
    lo que ya esta guardado se devuelve tal cual, para que la limpieza de los
    datos historicos sea una migracion explicita y revisable, y no algo que
    pase a escondidas en cada SELECT.
    """

    impl = Numeric
    cache_ok = True
    escala = ESCALA_DINERO

    def process_bind_param(self, value, dialect):
        return redondear(value, self.escala)


class Dinero(_NumericoRedondeado):
    """2 decimales. Montos que se mueven o se acumulan."""
    escala = ESCALA_DINERO


class Cantidad(_NumericoRedondeado):
    """6 decimales. Cantidades, horas y precios unitarios."""
    escala = ESCALA_CANTIDAD


# ---------------------------------------------------------
# Los mismos dos recortes, para los esquemas de entrada de las rutas
# ---------------------------------------------------------
# Las columnas ya recortan al escribir, asi que esto no es lo que protege la
# base. Sirve para lo que NO se escribe: las rutas de vista previa
# (/gastos-lote/preview, /compras-lote/preview) calculan y devuelven montos sin
# tocar la base, y el reparto que muestran tiene que ser el mismo que se va a
# registrar. Si la vista previa dijera "Casa 30,5000000000007" y el registro
# guardara 30,50, la pantalla estaria mintiendo.
#
# Se valida DESPUES de convertir a Decimal (AfterValidator), asi Pydantic ya
# resolvio el texto o el numero del JSON y aca solo se recorta.

DineroEntrada = Annotated[Decimal, AfterValidator(a_dinero)]
CantidadEntrada = Annotated[Decimal, AfterValidator(a_cantidad)]
