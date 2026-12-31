
**Pfadi Koch** — eine Webapplikation für Pfadi-Lager, die den gesamten Kochprozess digital abbildet: vom Rezept über den Menüplan bis zur automatisch berechneten Einkaufsliste.

Der Kern: Du erfasst Rezepte mit Zutaten und Grundportionen, planst damit deinen Lager-Menüplan und bekommst automatisch eine skalierte Einkaufsliste für die richtige Personenanzahl — ohne manuelles Rechnen und ohne Excel-Tabellen, die niemand mehr findet.

Ergänzend: [[MVP Scope Stories|MVP-Scope]], [[Foundation Stories]], [[Datenbankschema]] und [[Release 2 Stories]].
## Inhaltsverzeichnis

1. Funktionale Anforderungen
2. Nicht-funktionale Anforderungen
3. Architektur

---

## Funktionale Anforderungen

### Rezeptverwaltung

MVP:
- Rezept erstellen mit Titel, Beschreibung, Zubereitung und Zutaten
- Rezept bearbeiten und löschen; bei Referenz durch einen Menüeintrag das Löschen mit HTTP 409 und verständlicher Aufforderung zum Entfernen aller Zuweisungen ablehnen
- Zutaten aus dem eigenen Katalog wählen oder manuell dort anlegen und mit Menge und Einheit erfassen (g, kg, ml, dl, l, EL, TL, Stk, Dose, Bund, Prise, Pkg); Zuordnung über ID, nie automatisches Zusammenführen ähnlich benannter Zutaten
- Grundportion pro Rezept definieren (z. B. Mengen für 10 Personen)
- Mahlzeiten-Typ zuweisen: Frühstück, Znüni, Mittagessen, Zvieri, Abendessen
- Allergene (Gluten, Laktose, Nüsse, Ei) und getrennt Ernährungsweisen (vegan, vegetarisch) manuell markieren; fehlende Angaben garantieren keine Sicherheit, kein Allergieabgleich im MVP
- Rezeptänderungen wirken über Live-Referenzen sofort auf geplante Mahlzeiten; betroffene bestehende Einkaufslisten werden als veraltet markiert
- Rezepte sind privat und nur für ihren Eigentümer zugänglich

Release 2:
- Rezept nach dem Lager bewerten (1–5 Sterne) und kommentieren, um für künftige Lager zu wissen was gut ankam
- Öffentliche Rezept-Galerie: pfadi-übergreifend Rezepte teilen und entdecken
- Kommentare und Notizen zu Rezepten hinterlassen
- Rezepte nach Titel, Mahlzeiten-Typ und Allergen filtern und durchsuchen
- Externe Zutaten-API evaluieren: OpenFoodFacts ist ein Kandidat, abhängig von Abdeckung generischer Zutaten, Datenqualität und Lizenzierung
- Rezept aus bestehendem duplizieren als Ausgangspunkt für ähnliche Gerichte
- Gerichte aufteilen: Mehrere Rezepte für dieselbe Mahlzeit teilen die Gesamtpersonenzahl auf.

Release 3:
- Einfrieren/Snapshots geplanter Rezepte und Versionierung: jede Änderung an einem Rezept wird gespeichert, ältere Versionen können wiederhergestellt werden
- Foto-Upload pro Rezept
- Zubereitung unterstützt Markdown mit Live-Vorschau beim Schreiben
- Rezept aus URL importieren (z. B. Migusto, Betty Bossi) — Zutaten und Zubereitung werden automatisch ausgelesen

### Menüplanverwaltung

MVP:
- Genau einen Menüplan pro Lager bei Bedarf erstellen und bearbeiten; keine Entwürfe oder Aktiv-Status
- Pro Tag und Mahlzeit ein Rezept zuweisen und die Zuweisung entfernen
- Personenanzahl pro Mahlzeit individuell definieren (Morgen kann abweichen von Abend)
- Automatische Skalierung aller Zutatenmengen basierend auf der definierten Personenanzahl
- Tages- und Gesamtübersicht des Menüplans anzeigen

Release 2:
- Allergiewarnung anzeigen wenn ein Rezept im Plan Allergene enthält die bei Teilnehmern vorkommen
- Rezepte per Drag & Drop zwischen Tagen und Mahlzeiten verschieben

Release 3:
- Ernährungsbalance pro Tag anzeigen (Kalorien, Protein, Kohlenhydrate) basierend auf Nährwertdaten der Zutaten-API
- Nährwert-Ziele pro Lager definieren (z. B. Sportlager: höherer Proteinbedarf)
- Menüplan aus einem vergangenen Lager als Vorlage laden und anpassen
- Konflikt-Warnung wenn dasselbe Rezept mehrfach an einem Tag eingeplant ist
- Live-Kollaboration: mehrere Personen bearbeiten denselben Menüplan gleichzeitig via WebSocket, Änderungen erscheinen sofort bei allen Beteiligten
- Presence-Anzeige: sichtbar wer gerade welchen Tag oder welche Mahlzeit bearbeitet

### Lagerverwaltung

MVP:
- Mehrere private Lager pro Benutzer verwalten
- Lager mit Name, Datum, Ort und Teilnehmeranzahl erfassen
- Menüplan einem Lager zuordnen

Release 2:
- Teilnehmer mit Allergien und Unverträglichkeiten dem Lager zuordnen

Release 3:
- Vergangene Lager als Archiv einsehen und Menüpläne wiederverwenden
- Aktivitäts-Log pro Lager: wer hat wann was geändert (Menüplan, Rezepte, Einkaufsliste)
- KI-Vorschläge: basierend auf vergangenen Lagern werden passende Rezepte für offene Mahlzeiten vorgeschlagen

### Einkauf und Mengenberechnung

MVP:
- Einkaufsliste automatisch aus einem Menüplan generieren
- Mengen zuerst nach Personenanzahl skalieren, danach dieselbe eindeutig identifizierte Zutat pro kompatibler Einheitengruppe summieren; mehrdeutige Namen nicht automatisch zusammenführen
- Kleine explizite Umrechnungstabelle mit Decimal für deterministische Berechnung: 1 kg = 1000 g, 1 dl = 100 ml, 1 l = 1000 ml, 1 EL = 15 ml, 1 TL = 5 ml; Ausgabe in g beziehungsweise ml. Beispiele: 100 g + 0.5 kg = 600 g, 1 EL + 1 TL = 20 ml
- Stk, Dose, Bund, Prise und Pkg jeweils getrennt halten; niemals Masse in Volumen oder Packungseinheiten ineinander beziehungsweise in Masse oder Volumen umrechnen, auch nicht anhand von Zutatendaten
- Einkaufsliste nach Kategorie sortieren (Gemüse, Milchprodukte, Fleisch, Backwaren usw.)
- Einzelne Mengen manuell überschreiben und markiert in kanonischer Einheit anzeigen
- Vor Neugenerierung eine Vorschau neu berechneter Mengen und gekennzeichneter erhaltener manueller Mengen anzeigen; Anpassungen nur für dieselbe Zutaten-ID und Einheitengruppe behalten, neue Gruppen unverändert lassen
- Entfallende Anpassungen einzeln anzeigen und ihr Verwerfen ausdrücklich bestätigen lassen; Abbrechen verändert weder Liste noch Anpassungen. Vorschau und Grundlagen vor atomarem Speichern transaktional erneut prüfen; bei Änderungen Konflikt melden und neue Vorschau verlangen
- Änderungen an Menüeinträgen oder verwendeten Rezepten und Zutaten kennzeichnen die Liste sichtbar als veraltet, zeigen den letzten Generierungszeitpunkt und weisen auf notwendige Neugenerierung hin

Release 2:
- Nährwertangaben pro Rezept über die Zutaten-API anzeigen
- Einkaufsliste auf Personen aufteilen: wer kauft welche Kategorien
- Geschätzte Kosten pro Zutat wenn Preisinformationen verfügbar sind
- Budgetplanung pro Lager: Gesamtkosten schätzen und mit tatsächlichen Ausgaben vergleichen

Release 3:
- Abhak-Funktion in der Einkaufsliste, live via WebSocket synchronisiert — alle sehen sofort was bereits im Einkaufswagen liegt
- QR-Code für die Einkaufsliste generieren — direkter Aufruf am Handy im Laden ohne Login


### Export und Drucken

Release 2:
- Einkaufsliste als Excel (.xlsx) exportieren
- Menüplan als Excel (.xlsx) exportieren
- Kochzettel pro Rezept als PDF exportieren (skalierte Mengen, Zubereitung, Allergene)
- Druckerfreundliche Ansicht für Menüplan und Einkaufsliste

### Benutzerverwaltung und Gruppen

MVP:
- Supabase Auth für Registrierung, Login und Logout mit E-Mail und Passwort; Bestätigung der E-Mail vor dem Login erforderlich
- Ein angemeldeter Benutzer verwaltet nur eigene Lager, Rezepte, Menüpläne und Einkaufslisten; keine Gruppen oder Rollen

Release 2:
- Passwort zurücksetzen via E-Mail
- Benutzer per E-Mail-Link in eine Gruppe einladen
- Gruppen erstellen und verwalten (z. B. eine Pfadi-Abteilung)
- Rollen innerhalb einer Gruppe: Admin, Bearbeiter, Leser
- Admin kann Benutzer aus der Gruppe entfernen und Rollen ändern
- Ein Benutzer kann Mitglied mehrerer Gruppen sein

### Zutaten-API Anbindung

Release 2:
- OpenFoodFacts als Kandidaten für eine externe API anhand tatsächlicher Abdeckung generischer Zutaten, Datenqualität und Lizenzierung evaluieren; eine Anbindung ist vom Ergebnis abhängig
- Bei geeigneter API Zutaten suchen und für Nährwerte und Standardeinheiten verknüpfen; manuelle Erfassung bleibt möglich

---

## Nicht-funktionale Anforderungen

### Sicherheit

MVP:
- Geschützte API-Endpunkte erfordern Authentifizierung; Registrierung, Bestätigung und Login sind ohne bestehende Session zugänglich
- Zugriff auf Lager, Rezepte, Menüpläne und Einkaufslisten serverseitig auf den Eigentümer beschränken
- Supabase Auth verwaltet Passwörter und Sessions; das Backend prüft die Authentifizierung
- Eingaben werden serverseitig validiert (keine SQL-Injection, kein XSS)
- HTTPS für alle Verbindungen in der Produktion
- Secrets und API-Keys werden ausschliesslich als Umgebungsvariablen verwaltet

Release 2:
- Rollenbasierte Zugriffskontrolle für Gruppen

### Performance

Release 3:
- Seitenaufbau unter 2 Sekunden im Normalbetrieb
- API-Antwortzeiten unter 300 ms für einfache CRUD-Operationen
- Mengenberechnung und Einkaufslistengenerierung unter 1 Sekunde auch bei grossen Menüplänen
- Excel- und PDF-Export unter 5 Sekunden

### Zuverlässigkeit und Betrieb

MVP:
- Datenbankschema mit Migrations verwalten (Alembic)
- Automatische Backups der Datenbank (täglich, via Hosting-Anbieter)
- Fehler werden serverseitig geloggt
- API gibt strukturierte Fehlermeldungen zurück (kein roher Stacktrace an den Client)

### Wartbarkeit und Codequalität

MVP:
- Backend und Frontend in separaten Repositories oder als Monorepo mit klarer Trennung
- Linting und Formatierung automatisiert (Ruff für Python, ESLint + Prettier für TypeScript)
- Umgebungskonfiguration via .env-Dateien, nie hartcodiert im Code
- OpenAPI-Dokumentation wird automatisch durch FastAPI generiert
- TypeScript-Typen für die API werden aus dem OpenAPI-Schema generiert

### Benutzerfreundlichkeit

MVP:
- Responsive Design: funktioniert auf Desktop und Tablet (Mobiloptimierung nice-to-have)
- Wichtige Aktionen in maximal 3 Klicks erreichbar
- Fehlermeldungen sind verständlich und zeigen was der Benutzer tun soll
- Formularvalidierung direkt im Frontend mit sofortigem Feedback

### Skalierbarkeit

Release 4:
- Architektur erlaubt spätere Anbindung einer Mobile App ohne Backend-Änderungen
- Datenmodell unterstützt mehrere Gruppen und Hunderte von Rezepten ohne Performance-Einbussen
- Stateless Backend: mehrere Instanzen parallel betreibbar
- WebSocket-Events laufen über Redis Pub/Sub sodass Live-Kollaboration auch mit mehreren Backend-Instanzen funktioniert

---

## Architektur

### Übersicht

Im MVP kommuniziert die React-SPA über HTTP/JSON mit dem FastAPI-Backend; Supabase Auth übernimmt die Authentifizierung. Das Backend verantwortet Businesslogik, Mengenberechnung und Datenzugriff. Zutaten-API (Release 2) und WebSocket-Live-Kollaboration (Release 3) sind spätere Erweiterungen.

```
Browser (React SPA) ── Authentifizierung ── Supabase Auth
        │ HTTP/JSON
        ▼
FastAPI Backend ── PostgreSQL
```

Für spätere Live-Kollaboration ist Redis Pub/Sub als Message-Broker bei mehreren Backend-Instanzen vorgesehen.

### Backend

**Sprache und Framework:** Python 3.12 mit FastAPI

FastAPI wird gewählt, weil es von Haus aus asynchron ist, automatisch eine OpenAPI-Dokumentation generiert, Dependency Injection für Auth und Datenbankzugriff mitbringt und sich für Excel-Export sowie API-Anbindung mit Python-Libraries deutlich einfacher anfühlt als Node.js-Alternativen.

**Datenbank:** PostgreSQL

**ORM:** SQLAlchemy 2.0 (async) mit Alembic für Migrations

**Wichtige Libraries:** Die folgenden Beispiele umfassen auch Libraries für spätere Releases.

- `fastapi` — Web-Framework inkl. nativer WebSocket-Unterstützung
- `sqlalchemy` — ORM
- `alembic` — Datenbankmigrationen
- `pydantic` — Datenvalidierung und Serialisierung
- Supabase Auth — Authentifizierung und Session-Verwaltung
- `httpx` — Async HTTP-Client für Zutaten-API und URL-Import
- `pandas` + `openpyxl` — Excel-Export
- `reportlab` oder `weasyprint` — PDF-Export
- Kleine explizite Umrechnungstabelle mit `Decimal` — deterministische Einheitenkonvertierung im MVP statt `pint`
- `redis` — Pub/Sub Message-Broker für WebSocket-Events
- `beautifulsoup4` — HTML-Parsing für Rezept-URL-Import
- `pillow` — Bildverarbeitung für Foto-Uploads

**Mögliche Struktur inklusive späterer Erweiterungen:** Gruppen, Export, WebSocket, Upload und Import gehören nicht zum MVP.

```
backend/
  app/
    api/
      routes/
        recipes.py
        menus.py
        camps.py
        users.py
        groups.py
        ingredients.py
        export.py
        websocket.py      # WebSocket-Endpunkte
        upload.py         # Foto-Upload
        import.py         # Rezept-URL-Import
    core/
      config.py
      security.py
      database.py
      redis.py            # Redis-Verbindung und Pub/Sub
    models/               # SQLAlchemy-Modelle
    schemas/              # Pydantic-Schemas
    services/             # Businesslogik
      quantity.py         # Mengenberechnung und Einheitenkonvertierung
      export.py           # Excel- und PDF-Generierung
      ingredient_api.py   # Anbindung externe API
      recipe_import.py    # URL-Scraping
      ai_suggestions.py   # KI-Rezeptvorschläge
      versioning.py       # Rezept-Versionierung
    main.py
  alembic/
  tests/
  .env
  requirements.txt
```

**Authentifizierung:** Supabase Auth verwaltet Registrierung, E-Mail-Bestätigung und Sessions. Das Backend prüft Tokens und Eigentümerschaft bei geschützten Anfragen; Gruppenrollen folgen in Release 2.

### Frontend

**Sprache und Build-Tool:** TypeScript mit Vite

Next.js wird bewusst nicht verwendet. Die App steckt hinter einem Login, es gibt keine SEO-Anforderungen und kein SSR nötig. Eine React SPA mit Vite ist schlanker, schneller im Development und ohne Framework-Konventionen einfacher zu verstehen und erweitern.

Package manager pnpm

**Framework:** React 18

**Wichtige Libraries:**

- `react-router-dom` — Clientseitiges Routing
- `@tanstack/react-query` — Server-State, Caching, API-Calls
- `react-hook-form` + `zod` — Formulare und Validierung
- `shadcn/ui` — UI-Komponenten (copy-paste, kein Lock-in)
- `tailwindcss` — Styling
- `axios` oder nativer `fetch` — HTTP
- `@dnd-kit/core` — Drag & Drop für Menüplan
- `@uiw/react-md-editor` — Markdown-Editor mit Live-Vorschau für Zubereitung
- `recharts` — Ernährungsbalance-Diagramme
- `qrcode` — QR-Code-Generierung für Einkaufsliste

**TypeScript-Typen aus OpenAPI:** FastAPI generiert unter `/openapi.json` automatisch ein Schema. Daraus werden TypeScript-Interfaces generiert:

```bash
npx openapi-typescript http://localhost:8000/openapi.json -o src/types/api.ts
```

Dieser Schritt läuft im CI bei jedem Backend-Deploy automatisch, damit Frontend-Typen immer aktuell sind.

**Mögliche Struktur inklusive späterer Erweiterungen:** Galerie und WebSocket gehören nicht zum MVP.

```
frontend/
  src/
    components/
      recipes/
      menus/
      camps/
      shopping/
      shared/
    pages/
      RecipesPage.tsx
      RecipeGalleryPage.tsx
      MenuPlanPage.tsx
      CampPage.tsx
      ShoppingListPage.tsx
      SettingsPage.tsx
    hooks/              # React Query Hooks pro Ressource
      useWebSocket.ts   # WebSocket-Verbindung und Events
    types/              # Generierte API-Typen
    lib/
      api.ts            # Axios-Instanz mit Auth-Header
      websocket.ts      # WebSocket-Client
      utils.ts
    App.tsx
    main.tsx
  index.html
  vite.config.ts
  tailwind.config.ts
  tsconfig.json
```

### Datenbank (Übersicht Datenmodell)

Konzeptionelle Übersicht inklusive späterer Erweiterungen; im MVP gehören Lager, Rezepte, Menüpläne und Einkaufslisten einem Benutzer. Supabase Auth verwaltet Benutzer und Passwörter. Pro Lager besteht höchstens ein bei Bedarf angelegter Menüplan. Gruppen, öffentliche Rezepte und Teilnehmer folgen in Release 2; Versionen, Fotos, Aktivitätslog und Nährwertziele sind spätere Erweiterungen.

```
User              — id, email (Supabase Auth)
Group             — id, name, created_at
UserGroup         — user_id, group_id, role (admin | editor | viewer)
Camp              — id, owner_id, name, location, start_date, end_date, headcount
CampNutritionGoal — id, camp_id, calories, protein, carbs, fat
Participant       — id, camp_id, name, allergies[]
Recipe            — id, owner_id, title, description, base_servings, meal_type, allergen_tags, dietary_labels
RecipeVersion     — id, recipe_id, version_number, snapshot_json, created_at, created_by
RecipeIngredient  — id, recipe_id, ingredient_id, amount, unit
RecipePhoto       — id, recipe_id, url, created_at
RecipeRating      — id, recipe_id, user_id, camp_id, stars, comment, created_at
Ingredient        — id, owner_id, name, category; API-Verknüpfung und Nährwerte später
MenuPlan          — id, camp_id, name
MenuEntry         — id, menu_plan_id, recipe_id, day, meal_type, headcount
ShoppingList      — id, menu_plan_id, generated_at, stale
ShoppingItem      — id, shopping_list_id, ingredient_id, amount, unit, override_amount (nullable)
ActivityLog       — id, camp_id, user_id, action, entity_type, entity_id, created_at
Comment           — id, recipe_id, user_id, text, created_at
```

### Deployment

**Backend:** Railway oder Render (Docker-Container und PostgreSQL als Managed Service); Redis erst für spätere Live-Kollaboration.

**Frontend:** Vercel oder Netlify (statisches Build, automatisch bei Git-Push)

**Lokale Entwicklung:**

```bash
# Backend
cd backend && uvicorn app.main:app --reload

# Frontend
cd frontend && pnpm run dev

# Datenbank
docker compose up
```

Ein `docker-compose.yml` kann lokal PostgreSQL starten; Redis wird erst für die spätere Live-Kollaboration benötigt.
