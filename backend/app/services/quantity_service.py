from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal, localcontext
from fractions import Fraction

from app.schemas.common import MAX_INT
from app.schemas.recipe import Unit

_FACTORS: dict[Unit, tuple[str, Decimal]] = {
    "g": ("g", Decimal(1)),
    "kg": ("g", Decimal(1000)),
    "ml": ("ml", Decimal(1)),
    "dl": ("ml", Decimal(100)),
    "l": ("ml", Decimal(1000)),
    "EL": ("ml", Decimal(15)),
    "TL": ("ml", Decimal(5)),
    "Stk": ("Stk", Decimal(1)),
    "Dose": ("Dose", Decimal(1)),
    "Bund": ("Bund", Decimal(1)),
    "Prise": ("Prise", Decimal(1)),
    "Pkg": ("Pkg", Decimal(1)),
}
_MAX_RECIPE_AMOUNT = Decimal("9999999.999")
_RECIPE_STEP = Decimal("0.001")
_PRECISION = 44
_SCALE = 13
_SCALE_FACTOR = 10**_SCALE
_LIMIT = 10**_PRECISION


@dataclass(frozen=True, slots=True)
class MealQuantity:
    ingredient_id: int
    amount: Decimal
    unit: Unit
    base_servings: int
    headcount: int


def _rounded_amount(total: Fraction) -> Decimal:
    # Round half up exactly once, including ties formed by recurring fractions.
    whole, remainder = divmod(total.numerator * _SCALE_FACTOR, total.denominator)
    if remainder * 2 >= total.denominator:
        whole += 1
    if whole >= _LIMIT:
        raise ValueError("Die Gesamtmenge ist zu gross.")
    return Decimal(whole).scaleb(-_SCALE)


def aggregate_quantities(items: Iterable[MealQuantity]) -> dict[tuple[int, str], Decimal]:
    """Scale each meal and combine only identical ingredients and compatible units."""
    totals: defaultdict[tuple[int, str], Fraction] = defaultdict(Fraction)
    with localcontext() as context:
        context.prec = _PRECISION
        for item in items:
            if not (
                type(item.headcount) is int
                and 1 <= item.headcount <= MAX_INT
                and type(item.base_servings) is int
                and 1 <= item.base_servings <= MAX_INT
            ):
                raise ValueError(
                    "Personenanzahl und Grundportion müssen zwischen 1 und 2147483647 liegen."
                )
            amount = item.amount
            if (
                not amount.is_finite()
                or not 0 < amount <= _MAX_RECIPE_AMOUNT
                or amount != amount.quantize(_RECIPE_STEP)
            ):
                raise ValueError("Ungültige Rezeptmenge.")
            unit, factor = _FACTORS[item.unit]
            # Keep the serving divisor exact rather than rounding each meal's share.
            totals[item.ingredient_id, unit] += (
                Fraction(amount * factor * item.headcount) / item.base_servings
            )
        return {key: _rounded_amount(total) for key, total in totals.items()}
