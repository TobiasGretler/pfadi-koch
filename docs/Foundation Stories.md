
## Foundation Stories

Diese Stories kommen vor allen Feature-Stories.
Sie schaffen das Grundgerüst, auf dem alles andere aufbaut. Die Feature-Stories stehen im [[MVP Scope Stories|MVP-Scope]].

---

### F-01 Monorepo Setup

**Als Entwickler möchte ich ein funktionierendes Monorepo aufsetzen**
damit Backend und Frontend in einem Repo leben und lokal mit einem Befehl starten.

Akzeptanzkriterien:
- Repo-Struktur existiert: `backend/`, `frontend/`, `docs/`, `CLAUDE.md`
- `docker-compose.yml` startet PostgreSQL auf Port 5432
- `docker-compose.yml` enthält health check für die Datenbank
- `.env.example` dokumentiert alle benötigten Umgebungsvariablen
- `.gitignore` ignoriert `.env`, `__pycache__`, `node_modules`, `.venv`
- README.md erklärt, wie man das Projekt lokal startet

---

### F-02 Backend Grundgerüst

**Als Entwickler möchte ich ein lauffähiges FastAPI-Projekt haben**
damit ich sofort mit der Implementierung von Endpunkten beginnen kann.

Akzeptanzkriterien:
- `uvicorn app.main:app --reload` startet ohne Fehler
- `GET /health` gibt `{"status": "ok"}` zurück
- OpenAPI-Dokumentation erreichbar unter `/docs`
- Datenbankverbindung via SQLAlchemy async funktioniert
- Alembic ist konfiguriert, erste leere Migration existiert
- Alle Umgebungsvariablen werden via `pydantic-settings` geladen
- Strukturiertes Logging ist eingerichtet (kein `print()`)
- CORS ist konfiguriert für `localhost:5173` (Vite Dev-Server)

---

### F-03 Frontend Grundgerüst

**Als Entwickler möchte ich ein lauffähiges React-Projekt haben**
damit ich sofort mit der Implementierung von Komponenten beginnen kann.

Akzeptanzkriterien:
- `pnpm run dev` startet ohne Fehler auf Port 5173
- TypeScript-Kompilierung ohne Fehler (`pnpm run type-check`)
- Tailwind CSS ist konfiguriert und funktioniert
- shadcn/ui ist initialisiert (`components/ui/` existiert)
- react-router-dom ist eingerichtet mit einer Basis-Routing-Struktur
- TanStack Query Provider ist in `main.tsx` eingebunden
- `lib/api.ts` existiert mit axios-Instanz und Supabase Auth Interceptor
- `pnpm run generate:types` generiert Typen aus dem Backend OpenAPI-Schema

---

### F-04 Supabase Auth Integration

**Als Entwickler möchte ich Supabase Auth im Backend und Frontend integriert haben**
damit alle weiteren Features auf einem funktionierenden Auth-System aufbauen.

Akzeptanzkriterien:
- Backend validiert Supabase JWT in `core/security.py`
- `get_current_user` Dependency gibt den eingeloggten User zurück
- Geschützte Routen geben `401` zurück wenn kein gültiger Token vorhanden
- Backend prüft bei jeder privaten Ressource die Zugehörigkeit zum angemeldeten Benutzer; fremde Ressourcen sind nicht zugänglich
- Supabase Auth verwaltet Passwörter und E-Mail-Verifizierung; die Anwendung speichert keine Passwörter
- Frontend hat `lib/supabase.ts` mit initialisiertem Supabase Client
- Supabase Auth State wird in der App überwacht (Session-Refresh)
- Nicht eingeloggte User werden zur Login-Seite weitergeleitet

---

### F-05 App Layout und Navigation

**Als Koch möchte ich eine konsistente Navigation haben**
damit ich mich in der App zurechtfinde und schnell zwischen Bereichen wechseln kann.

Akzeptanzkriterien:
- Persistente Seitenleiste oder Header-Navigation auf allen eingeloggten Seiten
- Navigationspunkte: Rezepte, Lager, Menüplan, Einkaufsliste
- Aktiver Navigationspunkt ist visuell hervorgehoben
- Logout-Button ist in der Navigation sichtbar
- Layout ist responsive (funktioniert auf Desktop und Tablet)
- Nicht eingeloggte Seiten (Login, Register) haben kein App-Layout

---

### F-06 Login und Registrierung

**Als Koch möchte ich mich registrieren und einloggen können**
damit ich auf meine persönlichen Daten zugreifen kann.

Akzeptanzkriterien:
- `/login` zeigt ein Formular mit E-Mail und Passwort
- `/register` zeigt ein Formular mit E-Mail, Passwort und Passwort-Bestätigung
- Validierung: E-Mail-Format, Passwort mindestens 8 Zeichen
- E-Mail-Bestätigung ist für die Registrierung erforderlich; vor bestätigter Adresse ist kein Login möglich
- Nach der Registrierung wird erklärt, dass zuerst der Bestätigungslink in der E-Mail geöffnet werden muss; danach kann sich der Benutzer einloggen
- Fehler von Supabase werden verständlich angezeigt, ohne unnötig preiszugeben, ob eine E-Mail-Adresse registriert ist
- Nach erfolgreichem Login: Weiterleitung zur Startseite
- Nach erfolgreichem Logout: Weiterleitung zur Login-Seite
- Bereits eingeloggte User, die `/login` aufrufen, werden zur Startseite weitergeleitet

---

### F-07 Startseite / Dashboard

**Als Koch möchte ich nach dem Login eine sinnvolle Startseite sehen**
damit ich sofort einen Überblick habe und schnell zur wichtigsten Aufgabe komme.

Akzeptanzkriterien:
- Begrüssung mit dem Namen oder der E-Mail des eingeloggten Users
- Schnellzugriff: "Neues Rezept", "Neues Lager"
- Liste der letzten 3 Lager mit direktem Link zum Menüplan
- Leerer State wenn noch keine Daten vorhanden: freundliche Anleitung was als erstes zu tun ist

---

### F-08 Fehlerseiten

**Als Koch möchte ich verständliche Fehlerseiten sehen**
damit ich weiss was schiefgelaufen ist und was ich tun kann.

Akzeptanzkriterien:
- `404`-Seite mit Link zurück zur Startseite
- Globale Error Boundary in React fängt unerwartete Fehler ab
- Error Boundary zeigt eine verständliche Meldung statt einem leeren Bildschirm
- API-Fehler werden als Toast angezeigt, nicht als leere Seite

---

### F-09 Impressum und Datenschutz

**Als Betreiber möchte ich ein Impressum und eine Datenschutzerklärung haben**
damit die App den rechtlichen Anforderungen entspricht.

Akzeptanzkriterien:
- `/impressum` ist öffentlich zugänglich (kein Login nötig)
- `/datenschutz` ist öffentlich zugänglich (kein Login nötig)
- Beide Seiten zeigen die öffentlichen Betreiberangaben aus der Konfiguration. Fehlende Angaben werden vor der Veröffentlichung sichtbar markiert.
- Die Datenschutzerklärung beschreibt Anmeldung, Planungsdaten, lokale Sitzung und die getrennte Löschung von Konto und Anwendungsdaten.
- Links zu Impressum und Datenschutz im Footer der Login-Seite
