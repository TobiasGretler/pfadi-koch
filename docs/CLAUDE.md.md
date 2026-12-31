
Dieses Dokument ist die gemeinsame Quelle für Projektkonventionen, den dokumentierten Stand und offene Entscheide. Die Einstiegspunkte `../CLAUDE.md` und `../AGENTS.md` verweisen für Claude Code beziehungsweise OpenAI Codex darauf. Dieses Dokument allein wird nicht automatisch als `CLAUDE.md` erkannt.

Siehe auch [[Pfadi Lager Kochwebsite Anforderungen|Anforderungen]], [[MVP Scope Stories|MVP-Scope]] und [[Datenbankschema]].

---

## Projekt

**Name:** Pfadi Koch
**Beschreibung:** Webapplikation für Pfadi-Lager-Kochplanung. Koch erfasst Rezepte,
plant einen Menüplan und bekommt automatisch eine skalierte Einkaufsliste.

---

## Repo-Struktur (Monorepo)

```
pfadi-koch/
  backend/      # Python, FastAPI
  frontend/     # React, TypeScript, Vite
  docs/         # Anforderungen, MVP, Architektur
  CLAUDE.md     # Einstiegspunkt für Claude Code
  AGENTS.md     # Einstiegspunkt für OpenAI Codex
  docker-compose.yml
  .env.example
```

---

## Stack

### Backend
- Python 3.12
- FastAPI (async)
- SQLAlchemy 2.0 async + Alembic
- PostgreSQL
- Supabase Auth (JWT-Validierung via Supabase)
- Explizite Umrechnungstabelle und `Decimal` für die begrenzten MVP-Einheiten
- pydantic v2

### Frontend
- React 18
- TypeScript
- Vite
- pnpm (nie npm oder yarn)
- react-router-dom v6
- TanStack Query v5
- react-hook-form + zod
- shadcn/ui + Tailwind CSS
- axios

### Infrastruktur
- Docker Compose (lokale Entwicklung: PostgreSQL)
- Deployment: Vercel (Frontend) + Railway (Backend)
- Supabase (Auth + PostgreSQL in Produktion)

---

## Aktueller Stand

**Phase: MVP**

Implementiert:
- Projektgrundgerüst mit FastAPI, PostgreSQL-Migrationen und React-Oberfläche
- Supabase-Auth-Anbindung, private Lager und Rezepte, Dashboard und Navigation
- Rezepte suchen, bearbeiten und löschen; bei Menüzuweisungen ist die Löschung gesperrt
- Lager bearbeiten und löschen; Mahlzeiten pro Tag mit eigener Personenanzahl planen
- Einkaufslisten berechnen, nach Kategorie anzeigen, Mengen überschreiben und eine Neugenerierung vor dem Speichern prüfen
- Rezepte sind direkt aus dem Menüplan lesbar. Auf kleinen Bildschirmen steht die Tagesansicht im Vordergrund.

Für die Abnahme offen:
- Bestätigungs-E-Mail und Anmeldung mit gehostetem Supabase Auth wurden vom Nutzer bestätigt. Abmeldung, Persistenz und Zugriffsschutz mit zwei Konten im gehosteten Aufbau abnehmen.
- Ein reales Lager mit unabhängig ermittelter Einkaufsliste abnehmen. Der automatisierte Fünf-Tage-Fall verwendet Beispieldaten.

Nächste Schritte:
- Realistische Lagerbeispiele mit erwarteten Einkaufslisten dokumentieren, inklusive inkompatibler Einheiten und manueller Mengen
- Mengenberechnung anhand dieser Beispiele isoliert testen
- Staging-Backend an das gehostete PostgreSQL anbinden und die Anwendung mit einem Koch erproben

---

## Was bewusst noch nicht existiert

- Gruppen, Rollen sowie öffentliche Freigabe und Galerie (Release 2)
- Zutaten-API Anbindung (Release 2; OpenFoodFacts ist ein zu evaluierender Kandidat, keine zugesagte Datenquelle)
- Excel / PDF Export (Release 2)
- WebSocket / Live-Kollaboration (Release 3)
- Foto-Upload (Release 3)
- Rezept-Versionierung (Release 3)
- Redis (wird erst mit WebSocket benötigt)

---

## Backend-Konventionen

### Struktur
```
backend/
  app/
    api/
      routes/       # nur HTTP-Handling, keine Businesslogik
    core/
      config.py     # Settings via pydantic-settings
      database.py   # AsyncSession, get_db Dependency
      security.py   # Supabase JWT validieren
    models/         # SQLAlchemy-Modelle
    schemas/        # Pydantic-Schemas (immer getrennt: Create / Update / Response)
    services/       # gesamte Businesslogik
  alembic/
  tests/
  main.py
  requirements.txt
```

### Regeln
- Alle Funktionen und Endpunkte sind async
- Businesslogik gehört ausschliesslich in services/, nie in routes/
- Pydantic-Schemas immer aufteilen: `RecipeCreate`, `RecipeUpdate`, `RecipeResponse`
- Fehler immer als `HTTPException` mit klarer message, nie roher Stacktrace
- Umgebungsvariablen nur via `core/config.py` lesen, nie direkt `os.environ`
- Mengen mit `Decimal` und einer expliziten MVP-Umrechnungstabelle berechnen: Masse in g, Volumen in ml (EL = 15 ml, TL = 5 ml); Stk, Dose, Bund, Prise und Pkg bleiben getrennt. Keine Masse-Volumen- oder Packungsumrechnung im MVP. Eine allgemeine Einheitenbibliothek erst bei erweitertem Bedarf evaluieren.
- Jede geschützte Route prüft via `current_user` das Supabase JWT und die bestätigte E-Mail; Registrierung und E-Mail-Bestätigung sind davon ausgenommen.
- MVP: einzelne authentifizierte Nutzer, alle Daten privat; Ownership auch bei verknüpften IDs prüfen. Ein Menüplan pro Lager, bei Bedarf angelegt, ohne Entwürfe oder Aktiv-Flag.
- Rezeptlöschung bei Menüzuweisung mit verständlichem 409 ablehnen; zuerst alle Zuweisungen entfernen.
- Allergene (gluten, lactose, nuts, egg) und Ernährungslabels (vegan, vegetarian) getrennt halten; kein Allergie-Abgleich vor Release 2. Angaben sind manuell und unvollständige Tags keine Sicherheitsgarantie.
- Zutaten aus dem privaten Katalog auswählen oder manuell erfassen; nur gleiche Zutaten-ID und Einheitengruppe aggregieren, nie ähnliche Namen automatisch zusammenführen.
- Menüeinträge verweisen im MVP auf das aktuelle Rezept: Änderungen gelten auch für bestehende Pläne und markieren betroffene Einkaufslisten sichtbar als veraltet. Zeitpunkt der letzten Generierung anzeigen; Einfrieren und Versionierung sind später vorgesehen.
- Einkaufsliste pro Menüplan eindeutig speichern. Bei Neugenerierung berechnete und erhaltene manuelle Mengen getrennt anzeigen und Overrides markieren. Entfernte Overrides vor dem Verwerfen anzeigen und explizit bestätigen lassen; Abbruch ändert nichts. Die bestätigte Vorschau transaktional erneut prüfen und bei zwischenzeitlichen Änderungen einen Konflikt melden statt unbemerkt zu überschreiben.
- Änderungen an Rezepten und Menüzuweisungen müssen die beim Öffnen geladene Revision angeben. Eine veraltete Fassung darf neuere Änderungen nicht überschreiben oder löschen.

### Beispiel Route
```python
@router.get("/{id}", response_model=RecipeResponse)
async def get_recipe(
    id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await recipe_service.get_by_id(db, id, current_user.id)
```

### Beispiel Service
```python
async def get_by_id(db: AsyncSession, recipe_id: int, user_id: str) -> Recipe:
    result = await db.execute(
        select(Recipe).where(Recipe.id == recipe_id, Recipe.user_id == user_id)
    )
    recipe = result.scalar_one_or_none()
    if not recipe:
        raise HTTPException(status_code=404, detail="Rezept nicht gefunden")
    return recipe
```

---

## Frontend-Konventionen

### Struktur
```
frontend/
  src/
    components/     # wiederverwendbare UI-Komponenten
      recipes/
      menus/
      camps/
      shopping/
      shared/
    pages/          # eine Datei pro Route
    hooks/          # TanStack Query Hooks pro Ressource
    lib/
      api.ts        # axios-Instanz mit Auth-Header
      utils.ts
    types/          # generierte API-Typen (nicht manuell editieren)
```

### Regeln
- pnpm verwenden, nie npm
- Komponenten immer als funktionale Komponenten mit TypeScript
- Kein `any` — TypeScript-Typen konsequent verwenden
- API-Calls ausschliesslich via TanStack Query Hooks in `hooks/`
- Formulare mit `react-hook-form` + `zod` Schema, nie unkontrollierte Inputs
- Styling nur mit Tailwind-Klassen, keine Inline-Styles
- shadcn/ui für alle Standard-UI-Elemente (Button, Input, Dialog usw.)
- Fehlermeldungen immer über Toast anzeigen, nie `alert()`
- Auth-Token wird von Supabase JS Client verwaltet, nie manuell in localStorage

### Beispiel TanStack Query Hook
```typescript
export function useRecipes() {
  return useQuery({
    queryKey: ['recipes'],
    queryFn: () => api.get<RecipeResponse[]>('/recipes').then(r => r.data),
  })
}

export function useCreateRecipe() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: RecipeCreate) => api.post('/recipes', data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['recipes'] }),
  })
}
```

### TypeScript-Typen aus OpenAPI generieren
```bash
# Nach jedem Backend-Änderung ausführen
pnpm run generate:types
# entspricht:
npx openapi-typescript http://localhost:8000/openapi.json -o src/types/api.ts
```

---

## Arbeitsweise: TDD

Jedes Feature wird nach TDD implementiert — ohne Ausnahme.

```
1. Test schreiben → schlägt fehl (Red)
2. Minimalen Code schreiben damit Test besteht (Green)
3. Aufräumen ohne Tests zu brechen (Refactor)
```

Reihenfolge bei jedem neuen Feature:
1. Unit Test für die Service-Logik
2. Integration Test für den API-Endpunkt
3. Komponenten-Test für das Formular oder die UI
4. E2E Test nur für kritische User-Flows

Wenn Claude Code ein Feature implementiert, immer in dieser Reihenfolge:
```
"Schreib zuerst den Test. Zeig ihn mir zur Bestätigung. Dann implementiere."
```

---

## QA Stack

### Backend
- `pytest` + `pytest-asyncio` — Test-Runner
- `httpx` — async HTTP-Client für Integration Tests
- Testdatenbank: separate PostgreSQL-Instanz via Docker Compose

### Frontend
- `vitest` — Test-Runner (Vite-nativ, kein Jest)
- `@testing-library/react` — Komponenten testen
- `@testing-library/user-event` — Benutzerinteraktionen
- `msw` (Mock Service Worker) — API-Calls mocken

### E2E
- `playwright` — kritische User-Flows

### Teststruktur
```
backend/
  tests/
    unit/          # Service-Logik isoliert
    integration/   # API-Endpunkte gegen Testdatenbank
    conftest.py    # Fixtures: DB, Client, Auth-Token

frontend/
  src/
    components/RecipeCard.tsx
    components/RecipeCard.test.tsx   # Test neben der Komponente
    hooks/useRecipes.ts
    hooks/useRecipes.test.ts

e2e/
  auth.spec.ts
  recipes.spec.ts
  shopping-list.spec.ts
```

### Mindestabdeckung pro Feature
| Bereich | Mindestens |
|---|---|
| Service-Logik | Happy Path + Edge Cases (0, negativ, leer) |
| API-Endpunkt | 200/201 + 401 + 404 |
| Formular | Erfolgreich abschicken + Validierungsfehler sichtbar |

### Tests laufen bei jedem Commit
```
pytest                    # Backend Unit + Integration
vitest run                # Frontend
tsc --noEmit              # TypeScript
ruff check . && eslint    # Linting
```

Kein Merge auf `main` wenn Tests rot sind.

---

## Git-Konventionen

Conventional Commits — immer:

```
feat:     neues Feature
fix:      Bugfix
chore:    Setup, Konfiguration, Dependencies
refactor: Umbau ohne Verhaltensänderung
test:     Tests hinzufügen oder anpassen
docs:     Dokumentation
```

Beispiele:
```
feat: add POST /recipes endpoint
fix: correct unit conversion for dl to ml
chore: add docker-compose setup
feat: implement shopping list generation
```

Branches:
```
main          produktionsreifer Code
dev           aktueller Entwicklungsstand
feature/xyz   neues Feature
fix/xyz       Bugfix
```

---

## Lokale Entwicklung

```bash
# Datenbank starten
docker compose up -d db

# Backend
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
alembic upgrade head
uvicorn app.main:app --reload

# Frontend in einem zweiten Terminal ab Projektwurzel
cd frontend
pnpm install --frozen-lockfile
pnpm run generate:types
pnpm run dev
```

---

## Umgebungsvariablen

Alle Variablen sind in `.env.example` dokumentiert.
Niemals echte Werte committen — nur `.env.example` gehört ins Repo.

```
# Backend (.env)
DATABASE_URL=postgresql+asyncpg://user:pass@localhost:5432/pfadikoch
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_ANON_KEY=xxx

# Frontend (.env)
VITE_API_URL=http://localhost:8000
VITE_SUPABASE_URL=https://xxx.supabase.co
VITE_SUPABASE_ANON_KEY=xxx
```

---

## Offene Entscheide

- Deployment-Anbieter Backend: Railway favorisiert, noch nicht final
- Zutaten-API: MVP ohne API. Für Release 2 OpenFoodFacts anhand echter Zutaten, Abdeckung, Datenqualität und Lizenz prüfen; Wahl und eine allfällige eigene API sind offen.
