## Übersicht

Das Schema ist in drei Phasen aufgeteilt. Das MVP enthält nur, was für die
Kernfunktion nötig ist. Spätere Tabellen sind dokumentiert, aber noch
nicht migriert. Siehe auch [[MVP Scope Stories|MVP-Scope]] und [[Pfadi Lager Kochwebsite Anforderungen|Anforderungen]].

Supabase Auth und die Anwendungsdatenbank können auf getrennten Servern liegen.
Die lokale Tabelle `users` übernimmt nur die verifizierte UUID. Es gibt keinen
datenbankübergreifenden Fremdschlüssel und keine automatische Löschsynchronisation.
RLS sperrt direkten Zugriff auf die Anwendungstabellen für normale Data-API-Rollen.
FastAPI arbeitet als Tabelleneigentümer und prüft jeden Zugriff.
Alle Zugriffe auf untergeordnete Daten prüfen die Ownership über Rezept bzw.
Lager; beim Zuweisen müssen Rezept, Zutat und Lager demselben Nutzer gehören.
Diese Prüfungen gelten auch für Schreibzugriffe und verknüpfte IDs.

---

## Konventionen

- Primärschlüssel: `id` als `SERIAL` (Integer, auto-increment)
- Zeitstempel werden wo angegeben gespeichert
- Soft-Delete wird nicht verwendet — gelöscht ist gelöscht
- Fremdschlüssel haben immer `ON DELETE CASCADE` ausser explizit anders notiert
- Enums werden als `VARCHAR` mit Check-Constraint gespeichert
- Alle Texte `VARCHAR` mit sinnvoller Maximallänge, lange Texte als `TEXT`

---

## MVP — Tabellen

### users

Der erste Schreibzugriff legt den lokalen Benutzer an. Lesen erzeugt keine Daten.
Eine Anmeldung setzt eine bestätigte E-Mail voraus.

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

### ingredients

Zutaten werden aus dem eigenen Katalog gewählt oder dort manuell neu angelegt.
Beim Zusammenfassen identifiziert nur dieselbe Zutaten-ID eine Zutat;
ähnliche Namen werden nie automatisch zusammengeführt. OpenFoodFacts ist
für Release 2 ein Kandidat, vorbehaltlich einer Prüfung der tatsächlichen
Abdeckung allgemeiner Zutaten, Datenqualität und Lizenzierung.

```sql
CREATE TABLE ingredients (
  id              SERIAL PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name            VARCHAR(255) NOT NULL,
  category        VARCHAR(100),           -- Gemüse, Milchprodukte, Fleisch, ...
  unit_default    VARCHAR(20),            -- g, kg, dl, Stk — Vorschlagswert
  created_at      TIMESTAMPTZ DEFAULT now(),

  CONSTRAINT ingredients_name_unique UNIQUE (user_id, name)
);
```

Kategorien (Richtwerte, erweiterbar):
```
Gemüse, Früchte, Milchprodukte, Fleisch, Fisch, Backwaren,
Hülsenfrüchte, Getreide, Gewürze, Öle, Getränke, Diverses
```

---

### recipes

Kernstück der Applikation.

```sql
CREATE TABLE recipes (
  id             SERIAL PRIMARY KEY,
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title          VARCHAR(255) NOT NULL,
  description    TEXT,
  instructions   TEXT,
  base_servings  INTEGER NOT NULL CHECK (base_servings > 0),
  meal_type      VARCHAR(20) NOT NULL CHECK (
                   meal_type IN ('breakfast', 'lunch', 'dinner', 'snack_am', 'snack_pm')
                 ),
  allergens JSON NOT NULL CHECK (jsonb_typeof(allergens::jsonb) = 'array' AND allergens::jsonb <@ '["gluten","lactose","nuts","egg"]'::jsonb),
  dietary_labels JSON NOT NULL CHECK (jsonb_typeof(dietary_labels::jsonb) = 'array' AND dietary_labels::jsonb <@ '["vegan","vegetarian"]'::jsonb),
  created_at     TIMESTAMPTZ DEFAULT now(),
  updated_at     TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_recipes_user_id ON recipes(user_id);
CREATE INDEX idx_recipes_meal_type ON recipes(meal_type);
```

Allergene und Ernährungslabels sind getrennte, manuell erfasste Angaben.
Fehlende Angaben garantieren weder Allergenfreiheit noch die Eignung für
eine Ernährungsweise; sie ersetzen keine eigene Prüfung. Ein automatischer
Allergie-Abgleich gehört erst zu Release 2. Öffentliche Rezepte und Teilen
sind im MVP nicht vorgesehen.

Meal type Mapping:
```
breakfast  → Frühstück
snack_am   → Znüni
lunch      → Mittagessen
snack_pm   → Zvieri
dinner     → Abendessen
```

SQLAlchemy Model:
```python
class Recipe(Base):
    __tablename__ = "recipes"

    id            : Mapped[int]       = mapped_column(primary_key=True)
    user_id       : Mapped[uuid.UUID] = mapped_column(UUID, ForeignKey("users.id"))
    title         : Mapped[str]       = mapped_column(String(255))
    description   : Mapped[str|None]  = mapped_column(Text)
    instructions  : Mapped[str|None]  = mapped_column(Text)
    base_servings : Mapped[int]
    meal_type     : Mapped[str]       = mapped_column(String(20))
    allergens     : Mapped[list[str]] = mapped_column(JSON, default=list)
    dietary_labels: Mapped[list[str]] = mapped_column(JSON, default=list)
    created_at    : Mapped[datetime]  = mapped_column(default=func.now())
    updated_at    : Mapped[datetime]  = mapped_column(default=func.now(), onupdate=func.now())

    user        : Mapped["User"]               = relationship(back_populates="recipes")
    ingredients : Mapped[list["RecipeIngredient"]] = relationship(back_populates="recipe", cascade="all, delete-orphan")
```

---

### recipe_ingredients

Verknüpfung Rezept ↔ Zutat mit Menge für die Grundportion.

```sql
CREATE TABLE recipe_ingredients (
  id            SERIAL PRIMARY KEY,
  recipe_id     INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
  amount        NUMERIC(10, 3) NOT NULL CHECK (amount > 0),
  unit          VARCHAR(20) NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'dl', 'l', 'EL', 'TL', 'Stk', 'Dose', 'Bund', 'Prise', 'Pkg')),
  note          VARCHAR(255),             -- optional: "gehackt", "in Würfel"
  sort_order    INTEGER DEFAULT 0,        -- Reihenfolge in der Zutatenliste

  CONSTRAINT recipe_ingredients_unique UNIQUE (recipe_id, ingredient_id, unit)
);

CREATE INDEX idx_recipe_ingredients_recipe_id ON recipe_ingredients(recipe_id);
```

Erlaubte Einheiten:
```
Gewicht:  g, kg
Volumen:  ml, dl, l, EL, TL
Stück:    Stk, Dose, Bund, Prise, Pkg
```

SQLAlchemy Model:
```python
class RecipeIngredient(Base):
    __tablename__ = "recipe_ingredients"

    id            : Mapped[int]     = mapped_column(primary_key=True)
    recipe_id     : Mapped[int]     = mapped_column(ForeignKey("recipes.id"))
    ingredient_id : Mapped[int]     = mapped_column(ForeignKey("ingredients.id"))
    amount        : Mapped[Decimal] = mapped_column(Numeric(10, 3))
    unit          : Mapped[str]     = mapped_column(String(20))
    note          : Mapped[str|None]= mapped_column(String(255))
    sort_order    : Mapped[int]     = mapped_column(default=0)

    recipe     : Mapped["Recipe"]     = relationship(back_populates="ingredients")
    ingredient : Mapped["Ingredient"] = relationship()
```

---

### camps

Ein Lager gehört einem User. Enthält Metadaten und ist der Container
für Menüplan und Einkaufsliste.

```sql
CREATE TABLE camps (
  id          SERIAL PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(255) NOT NULL,
  location    VARCHAR(255),
  start_date  DATE NOT NULL,
  end_date    DATE NOT NULL,
  headcount   INTEGER NOT NULL CHECK (headcount > 0),
  created_at  TIMESTAMPTZ DEFAULT now(),

  CONSTRAINT camps_dates_valid CHECK (end_date >= start_date)
);

CREATE INDEX idx_camps_user_id ON camps(user_id);
```

---

### menu_plans

Pro Lager gibt es genau einen Menüplan, der bei Bedarf angelegt wird.
Bis zur Anlage existiert noch keiner; Entwürfe und Aktiv-Flags gibt es nicht.

```sql
CREATE TABLE menu_plans (
  id          SERIAL PRIMARY KEY,
  camp_id     INTEGER NOT NULL UNIQUE REFERENCES camps(id) ON DELETE CASCADE,
  name        VARCHAR(255) NOT NULL DEFAULT 'Menüplan',
  created_at  TIMESTAMPTZ DEFAULT now(),
  updated_at  TIMESTAMPTZ DEFAULT now()
);

```

---

### menu_entries

Eine Mahlzeit im Menüplan: welches Rezept, an welchem Tag,
zu welcher Mahlzeit, für wie viele Personen. Ein verwendetes Rezept kann
nicht gelöscht werden: zuerst alle Zuweisungen entfernen, sonst verständlicher
HTTP-Status 409. Die Referenz ist live: Rezeptänderungen wirken sich sofort
auf alle geplanten Verwendungen aus; betroffene bestehende Einkaufslisten
werden als veraltet markiert. Ein Einfrieren von Rezeptständen und
Rezeptversionierung sind erst für Release 3 vorgesehen. Mehrere Gerichte
pro Mahlzeit sind für Release 2 vorgesehen.

```sql
CREATE TABLE menu_entries (
  id           SERIAL PRIMARY KEY,
  menu_plan_id INTEGER NOT NULL REFERENCES menu_plans(id) ON DELETE CASCADE,
  recipe_id    INTEGER NOT NULL REFERENCES recipes(id) ON DELETE RESTRICT,
  day          INTEGER NOT NULL CHECK (day >= 1),   -- Tag 1, Tag 2, ...
  meal_type    VARCHAR(20) NOT NULL CHECK (
                 meal_type IN ('breakfast', 'lunch', 'dinner', 'snack_am', 'snack_pm')
               ),
  headcount    INTEGER NOT NULL CHECK (headcount > 0),
  created_at   TIMESTAMPTZ DEFAULT now(),

  CONSTRAINT menu_entries_unique UNIQUE (menu_plan_id, day, meal_type)
);

CREATE INDEX idx_menu_entries_menu_plan_id ON menu_entries(menu_plan_id);
```

---

### shopping_lists

Pro Menüplan wird höchstens eine Liste gespeichert. Änderungen an dessen
Menüeinträgen oder an für die Berechnung relevanten Daten verwendeter Rezepte
und Zutaten setzen `is_stale` in derselben Transaktion auf `true`; die
Oberfläche zeigt den Veraltet-Status und den Zeitpunkt der letzten Generierung
an. Vor einer Neugenerierung wird eine Vorschau erstellt. Beim Bestätigen
werden deren Grundlagen und Overrides in einer Transaktion erneut geprüft;
konkurrierende Änderungen führen zu einem Konflikt und einer erneuten Vorschau
statt zur Übernahme einer veralteten Vorschau. Die Transaktion synchronisiert
sich mit relevanten Änderungen, übernimmt Positionen und Overrides und setzt
`generated_at` und `is_stale = false` atomar. So kann eine konkurrierende
Änderung nicht unbemerkt verloren gehen. Abbrechen verändert nichts.

```sql
CREATE TABLE shopping_lists (
  id           SERIAL PRIMARY KEY,
  menu_plan_id INTEGER NOT NULL UNIQUE REFERENCES menu_plans(id) ON DELETE CASCADE,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_stale     BOOLEAN NOT NULL DEFAULT false
);
```

---

### shopping_items

Positionen werden nach Skalierung anhand von Zutaten-ID und Einheitsgruppe
zusammengefasst. `unit` ist zugleich der Gruppenschlüssel: `g` für Masse,
`ml` für Volumen und je eine eigene Gruppe für `Stk`, `Dose`, `Bund`,
`Prise` und `Pkg`. Overrides sind in dieser kanonischen Einheit gespeichert.
Bei Neugenerierung bleiben sie nur für dieselbe Zutaten-ID und Gruppe erhalten.
Die Vorschau zeigt neu berechnete Mengen sowie erhaltene manuelle Mengen
gekennzeichnet an und benennt entfallende Overrides samt Zutaten-ID und Einheit.
Würden Overrides entfernt, ist vor deren Verwerfen eine ausdrückliche
Bestätigung erforderlich; bei Abbruch bleibt die Liste unverändert. Die
Bestätigung gilt nur für die geprüfte Vorschau: Ändern sich deren Grundlagen
oder Overrides zwischen Vorschau und Commit, wird ein Konflikt gemeldet und
eine neue Vorschau samt gegebenenfalls erneuter Bestätigung verlangt.
Auch zwischenzeitliche manuelle Anpassungen, die auf den ursprünglichen Wert
zurückgesetzt wurden, machen die Vorschau ungültig. Migration `0008` prüft
zudem vor dem Upgrade, ob eine Mahlzeit ausserhalb ihres Lagerzeitraums liegt.

```sql
CREATE TABLE shopping_items (
  id               SERIAL PRIMARY KEY,
  shopping_list_id INTEGER NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
  ingredient_id    INTEGER NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
  amount           NUMERIC(44, 13) NOT NULL CHECK (amount > 0),
  unit             VARCHAR(20) NOT NULL CHECK (unit IN ('g', 'ml', 'Stk', 'Dose', 'Bund', 'Prise', 'Pkg')),
  amount_override  NUMERIC(44, 13) CHECK (amount_override >= 0), -- NULL = kein Override
  override_revision BIGINT NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT shopping_items_group_unique UNIQUE (shopping_list_id, ingredient_id, unit)
);

CREATE INDEX idx_shopping_items_list_id ON shopping_items(shopping_list_id);
```

---

## Release 2 — Zusätzliche Tabellen

Noch nicht migriert. Schema ist definiert zur Orientierung.

```sql
-- Gruppen
CREATE TABLE groups (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE user_groups (
  user_id    UUID REFERENCES users(id) ON DELETE CASCADE,
  group_id   INTEGER REFERENCES groups(id) ON DELETE CASCADE,
  role       VARCHAR(20) CHECK (role IN ('admin', 'editor', 'viewer')),
  PRIMARY KEY (user_id, group_id)
);

-- Gruppenfreigabe und öffentliche Rezeptgalerie erst in Release 2;
-- Ownership und Zugriffskontrolle bei der Erweiterung ausdrücklich gestalten.

-- Lager-Teilnehmer mit Allergenen
CREATE TABLE participants (
  id         SERIAL PRIMARY KEY,
  camp_id    INTEGER REFERENCES camps(id) ON DELETE CASCADE,
  name       VARCHAR(255) NOT NULL,
  allergens  VARCHAR(50)[] DEFAULT '{}'
);

-- Rezept-Bewertung
CREATE TABLE recipe_ratings (
  id         SERIAL PRIMARY KEY,
  recipe_id  INTEGER REFERENCES recipes(id) ON DELETE CASCADE,
  user_id    UUID REFERENCES users(id) ON DELETE CASCADE,
  camp_id    INTEGER REFERENCES camps(id) ON DELETE SET NULL,
  stars      INTEGER CHECK (stars BETWEEN 1 AND 5),
  comment    TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (recipe_id, user_id, camp_id)
);

-- Mögliche spätere Ingredient-Felder nach Evaluation einer externen Quelle:
-- api_id, nutrition_per_100g (JSONB), price_per_unit, price_synced_at
```

---

## Release 3 — Zusätzliche Tabellen

```sql
-- Rezept-Versionierung
CREATE TABLE recipe_versions (
  id             SERIAL PRIMARY KEY,
  recipe_id      INTEGER REFERENCES recipes(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot       JSONB NOT NULL,    -- kompletter Snapshot des Rezepts
  created_at     TIMESTAMPTZ DEFAULT now(),
  created_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (recipe_id, version_number)
);

-- Foto-Upload
CREATE TABLE recipe_photos (
  id         SERIAL PRIMARY KEY,
  recipe_id  INTEGER REFERENCES recipes(id) ON DELETE CASCADE,
  url        VARCHAR(500) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Aktivitäts-Log
CREATE TABLE activity_logs (
  id          SERIAL PRIMARY KEY,
  camp_id     INTEGER REFERENCES camps(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  action      VARCHAR(50) NOT NULL,     -- created, updated, deleted
  entity_type VARCHAR(50) NOT NULL,     -- recipe, menu_entry, shopping_item
  entity_id   INTEGER,
  created_at  TIMESTAMPTZ DEFAULT now()
);

-- shopping_items bekommt: checked BOOLEAN, assigned_to UUID
```

---

## Relationen Übersicht

```
User
  ├── recipes[]
  └── camps[]
       └── menu_plan (bei Bedarf)
            ├── menu_entries[]
            │    └── recipe
            └── shopping_list (bei Bedarf)
                 └── shopping_items[]
                      └── ingredient

Recipe
  └── recipe_ingredients[]
       └── ingredient
```

---

## Mengenberechnung — Logik

Die Skalierung passiert im Python/FastAPI-Service, nicht in PostgreSQL.
Rezeptmengen liegen zwischen 0.001 und 9999999.999 mit höchstens drei
Nachkommastellen. Grundportion und Personenanzahl liegen jeweils zwischen
1 und 2147483647. Die Umrechnung erfolgt mit `Decimal`; bei der Division
durch die Grundportion bleiben Brüche bis zur Gruppensumme exakt erhalten.
Erst die Summe wird auf 13 Nachkommastellen gerundet (bei Gleichstand
aufrunden). So bleibt selbst 0.001 / 2147483647 positiv (0.0000000000005).

Berechnete Mengen und Overrides müssen kleiner als 10³¹ sein. Die 31
Vorkommastellen reichen auch bei maximaler Personenanzahl, Faktor 1000
und mehreren kompatiblen Einheiten je Mahlzeit über alle Menüeinträge
mit `INTEGER`-ID. Nur Overrides dürfen null als Zahlenwert haben.
Eine Rückmigration auf `NUMERIC(10, 3)` ist nur ohne Wertverlust möglich.

Umrechnungstabelle und mathematische Grundformel:

```python
# Grundformel
skalierte_menge = (rezept_menge / base_servings) * headcount

# Beispiel
# Rezept: 500g Mehl für 10 Personen
# Mahlzeit: 25 Personen
# → (500 / 10) * 25 = 1250g Mehl

# Faktoren zur jeweiligen kanonischen Einheit, ausschliesslich Decimal:
faktoren = {
    "g": ("g", Decimal("1")), "kg": ("g", Decimal("1000")),
    "ml": ("ml", Decimal("1")), "dl": ("ml", Decimal("100")),
    "l": ("ml", Decimal("1000")), "EL": ("ml", Decimal("15")),
    "TL": ("ml", Decimal("5")),
    "Stk": ("Stk", Decimal("1")), "Dose": ("Dose", Decimal("1")),
    "Bund": ("Bund", Decimal("1")), "Prise": ("Prise", Decimal("1")),
    "Pkg": ("Pkg", Decimal("1")),
}
# Pro Zutaten-ID und kanonischer Einheit umrechnen und summieren:
# 1250 g + 0.5 kg = 1750 g.
# Keine Masse-Volumen- oder Verpackungsumrechnung ableiten.
```
