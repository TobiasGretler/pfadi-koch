# Skill: FastAPI Endpoint

Dieser Skill gilt für jeden neuen FastAPI-Endpunkt im Pfadi Koch Backend.
Immer lesen, bevor eine neue Route oder ein neuer Service geschrieben wird.
Siehe auch [[react-component]] für das Frontend und [[Datenbankschema]] für das Datenmodell.

---

## Pflichtstruktur

Jeder Endpunkt besteht aus drei Teilen:

```
route (api/routes/)      → nur HTTP: Parameter lesen, Service aufrufen, Response zurückgeben
service (services/)      → gesamte Businesslogik
schema (schemas/)        → Pydantic: Create / Update / Response immer getrennt
```

Niemals Businesslogik in der Route. Niemals DB-Queries in der Route.

---

## Route

```python
# api/routes/recipes.py
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from pydantic import AwareDatetime
from app.schemas.recipe import RecipeCreate, RecipeUpdate, RecipeResponse
from app.services import recipe_service

router = APIRouter(prefix="/recipes", tags=["recipes"])


@router.get("", response_model=list[RecipeResponse])
async def list_recipes(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await recipe_service.get_all(db, current_user.id)


@router.get("/{id}", response_model=RecipeResponse)
async def get_recipe(
    id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await recipe_service.get_by_id(db, id, current_user.id)


@router.post("", response_model=RecipeResponse, status_code=201)
async def create_recipe(
    data: RecipeCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await recipe_service.create(db, data, current_user.id)


@router.patch("/{id}", response_model=RecipeResponse)
async def update_recipe(
    id: int,
    data: RecipeUpdate,
    expected_updated_at: AwareDatetime,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await recipe_service.update(db, id, data, current_user.id, expected_updated_at=expected_updated_at)


@router.delete("/{id}", status_code=204)
async def delete_recipe(
    id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await recipe_service.delete(db, id, current_user.id)
```

Regeln für Routes:
- Immer `async def`
- Immer `get_db` und `get_current_user` als Dependency
- `POST` gibt `status_code=201` zurück
- `DELETE` gibt `status_code=204` zurück (kein Body)
- `PATCH` für Updates, nicht `PUT`
- Rezept- und Menüzuweisungsänderungen vergleichen die geladene Revision unter der Inhabersperre. Bei veraltetem Stand `409` melden, bevor Daten geändert werden.
- Keine try/except in Routes — Exceptions kommen aus dem Service

---

## Service

```python
# services/recipe_service.py
from uuid import UUID
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException

from app.models.recipe import Recipe
from app.models.menu_entry import MenuEntry
from app.schemas.recipe import RecipeCreate, RecipeUpdate


async def get_all(db: AsyncSession, user_id: UUID) -> list[Recipe]:
    result = await db.execute(
        select(Recipe).where(Recipe.user_id == user_id).order_by(Recipe.created_at.desc())
    )
    return result.scalars().all()


async def get_by_id(db: AsyncSession, recipe_id: int, user_id: UUID) -> Recipe:
    result = await db.execute(
        select(Recipe).where(Recipe.id == recipe_id, Recipe.user_id == user_id)
    )
    recipe = result.scalar_one_or_none()
    if not recipe:
        raise HTTPException(status_code=404, detail="Rezept nicht gefunden")
    return recipe


async def create(db: AsyncSession, data: RecipeCreate, user_id: UUID) -> Recipe:
    recipe = Recipe(**data.model_dump(), user_id=user_id)
    db.add(recipe)
    await db.commit()
    await db.refresh(recipe)
    return recipe


async def update(db: AsyncSession, recipe_id: int, data: RecipeUpdate, user_id: UUID) -> Recipe:
    recipe = await get_by_id(db, recipe_id, user_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(recipe, field, value)
    await db.commit()
    await db.refresh(recipe)
    return recipe


async def delete(db: AsyncSession, recipe_id: int, user_id: UUID) -> None:
    recipe = await get_by_id(db, recipe_id, user_id)
    referenced = await db.scalar(
        select(MenuEntry.id).where(MenuEntry.recipe_id == recipe.id).limit(1)
    )
    if referenced is not None:
        raise HTTPException(status_code=409, detail="Rezept ist einem Menü zugewiesen. Bitte zuerst alle Zuweisungen entfernen.")
    await db.delete(recipe)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        # Nur die benannte FK-Verletzung durch eine parallele Zuweisung übersetzen.
        cause = exc.orig.__cause__
        if getattr(cause, "constraint_name", None) == "menu_entries_recipe_id_fkey":
            raise HTTPException(status_code=409, detail="Rezept ist einem Menü zugewiesen. Bitte zuerst alle Zuweisungen entfernen.") from exc
        raise
```

Regeln für Services:
- Immer `async def`
- `get_by_id` wirft `404` wenn nicht gefunden — alle anderen Services rufen diese Funktion auf
- Ownership immer prüfen: `user_id` in der Query, nie nur nach `id` suchen; auch verknüpfte Zutaten, Lager und Rezepte müssen demselben Nutzer gehören.
- Nur bestätigte Supabase-E-Mail-Adressen dürfen sich anmelden und geschützte Endpunkte nutzen. Alle Daten sind im MVP privat.
- Rezeptlöschung ist bei jeder Menüzuweisung mit 409 blockiert; FK-Verletzungen durch konkurrierende Zuweisungen ebenfalls als 409 behandeln.
- Ein Menüplan pro Lager wird bei Bedarf angelegt, ohne Entwürfe oder Aktiv-Flag. Pro Plan höchstens eine Einkaufsliste.
- Zutaten aus dem privaten Katalog auswählen oder manuell erstellen; nur gleiche Zutaten-ID aggregieren, keine ähnlichen Namen automatisch zusammenführen.
- Mengen mit `Decimal` und expliziter Umrechnungstabelle skalieren und nach Einheitengruppe aggregieren: g, ml bzw. jeweils Stk, Dose, Bund, Prise, Pkg; EL = 15 ml, TL = 5 ml. Keine Masse-Volumen- oder Packungsumrechnung.
- Menüeinträge verweisen auf das aktuelle Rezept. Änderungen an Menüeinträgen und berechnungsrelevanten Daten verwendeter Rezepte oder Zutaten markieren die gespeicherte Liste in derselben Transaktion als veraltet.
- Vor Neugenerierung berechnete und erhaltene manuelle Mengen getrennt anzeigen; Overrides nur bei gleicher Zutaten-ID und Gruppe in kanonischer Einheit erhalten. Entfallende Overrides vor dem Verwerfen auflisten und ausdrücklich bestätigen lassen; Abbruch verändert nichts.
- Die bestätigte Vorschau transaktional auf zwischenzeitliche Änderungen prüfen. Bei Konflikt keine Änderungen übernehmen und eine neue Vorschau verlangen; andernfalls Neugenerierung und Statusaktualisierung atomar speichern.
- Manuelle Einkaufsmengen als Dezimalstrings annehmen, nicht als JSON-Zahlen. `null` entfernt eine Anpassung.
- `model_dump(exclude_unset=True)` bei Updates — nur geänderte Felder schreiben
- Die Antwort vor dem Commit aus den geschriebenen Zeilen bilden, wenn ein paralleles Löschen oder Schreiben die Antwort sonst verfälschen könnte.

---

## Schema

```python
# schemas/recipe.py
from pydantic import BaseModel, Field
from datetime import datetime
from uuid import UUID
from typing import Literal


class RecipeBase(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    description: str | None = None
    instructions: str | None = None
    base_servings: int = Field(gt=0)
    meal_type: str
    allergens: list[Literal["gluten", "lactose", "nuts", "egg"]] = Field(default_factory=list)
    dietary_labels: list[Literal["vegan", "vegetarian"]] = Field(default_factory=list)


class RecipeCreate(RecipeBase):
    pass


class RecipeUpdate(BaseModel):
    # Alle Felder optional — nur was geschickt wird, wird geändert
    title: str | None = Field(default=None, min_length=3, max_length=255)
    description: str | None = None
    instructions: str | None = None
    base_servings: int | None = Field(default=None, gt=0)
    meal_type: str | None = None
    allergens: list[Literal["gluten", "lactose", "nuts", "egg"]] | None = None
    dietary_labels: list[Literal["vegan", "vegetarian"]] | None = None


class RecipeResponse(RecipeBase):
    id: int
    user_id: UUID
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
```

Regeln für Schemas:
- Immer drei Klassen: `XCreate`, `XUpdate`, `XResponse`
- `XUpdate` hat alle Felder als optional
- `XResponse` hat immer `model_config = {"from_attributes": True}`
- Validierung direkt im Schema mit `Field(min_length=..., gt=0, ...)`
- IDs und Timestamps gehören nur in `XResponse`, nie in `XCreate`
- Allergene (`gluten`, `lactose`, `nuts`, `egg`) und Ernährungslabels (`vegan`, `vegetarian`) getrennt validieren; Allergie-Abgleich erst in Release 2. Fehlende manuelle Angaben sind keine Sicherheitsgarantie.

---

## Router registrieren

```python
# main.py
from app.api.routes import recipes, menus, camps, shopping

app.include_router(recipes.router, prefix="/api/v1")
app.include_router(menus.router, prefix="/api/v1")
app.include_router(camps.router, prefix="/api/v1")
app.include_router(shopping.router, prefix="/api/v1")
```

---

## Fehlerbehandlung

```python
# Diese HTTP-Status-Codes verwenden
404  # Ressource nicht gefunden
400  # Ungültige Eingabe (Businesslogik-Fehler)
403  # Keine Berechtigung
409  # Konflikt (z. B. Duplikat)

# Beispiele
raise HTTPException(status_code=404, detail="Menüplan nicht gefunden")
raise HTTPException(status_code=400, detail="Grundportion muss grösser als 0 sein")
raise HTTPException(status_code=409, detail="Rezept ist einem Menü zugewiesen. Bitte zuerst alle Zuweisungen entfernen.")
```

Niemals:
- `500` manuell werfen
- Rohen Stacktrace zurückgeben
- `print()` für Debugging — `logging` verwenden
