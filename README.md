# Pfadi Koch

Webanwendung für Menüplanung und Einkauf im Pfadilager. Anforderungen und User Stories stehen in `docs/`, der Arbeitsstand in `MVP Kanban.md`.

## Lokale Entwicklung

Benötigt werden Docker mit Compose oder Python 3.12, PostgreSQL und Node.js mit pnpm. Für die normale lokale Entwicklung ist ein Supabase-Projekt mit E-Mail/Passwort-Anmeldung und aktivierter E-Mail-Bestätigung nötig. Als Site URL `http://localhost:5173` und als Redirect URL `http://localhost:5173/login` zulassen.

Vor dem ersten Start `POSTGRES_PASSWORD` setzen (beispielsweise mit `openssl rand -hex 32`). Bestehende Volumes behalten Datenbankname, Benutzer und Passwort vom ersten Start. `SUPABASE_URL` und `SUPABASE_ANON_KEY` auf die Projekt-URL und den **Publishable-/Anon-Key** setzen. Diese Werte sind auch im Browser sichtbar. Keine Service-Role-Keys oder `.env`-Dateien einchecken.

```sh
cp .env.example .env
# .env wie oben beschrieben ausfüllen.
docker compose up -d --build --wait
```

Compose startet PostgreSQL, spielt die Migrationen ein und startet die Entwicklungsserver mit Reload. Die Website ist unter <http://localhost:5173>, die API-Dokumentation unter <http://localhost:8000/docs> und PostgreSQL unter `localhost:5432` erreichbar. `docker compose down` stoppt die Dienste; die Daten bleiben im Volume `postgres_data` erhalten. Dieses Setup ist nur für lokale Entwicklung bestimmt.

### Entwicklung ohne Anwendungscontainer

```sh
docker compose up -d db
cd backend
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
alembic upgrade head
uvicorn app.main:app --reload
```

In einem zweiten Terminal:

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm run dev
```

Beide Dienste verwenden die `.env` im Repository-Stamm. Für neue Frontend-API-Typen das Backend starten und im Verzeichnis `frontend/` `pnpm run generate:types` ausführen.

## Staging und Produktion

Staging und Produktion verwenden getrennte PostgreSQL-Datenbanken, Supabase-Auth-Projekte und Secrets. Keine Produktionsdaten für Staging-Tests übernehmen. Stabile HTTPS-Adressen für Website und API festlegen. Im zugehörigen Supabase-Projekt E-Mail/Passwort und E-Mail-Bestätigung aktivieren, die Website als Site URL setzen und den exakten Pfad `/login` auf dieser Domain als Redirect URL zulassen.

### Backend (z. B. Railway)

1. Den Root Directory des Dienstes auf `/backend` setzen und `Dockerfile` verwenden. Das letzte Image-Target `production` startet nur Uvicorn (ohne Reload und ohne Migrationen beim Start), bindet an `0.0.0.0` und lauscht auf dem vom Hoster gesetzten `PORT` (sonst `8000`). Den Startbefehl des Images beibehalten und einen HTTPS-Endpunkt für die API einrichten.
2. Die Variablen am laufenden Backend-Dienst hinterlegen, nicht als Build-Argumente:

   | Variable | Wert |
   | --- | --- |
   | `DATABASE_URL` | Private PostgreSQL-DSN für die Anwendungsdatenbank. Passwortbestandteile in der URL percent-encodieren. |
   | `SUPABASE_URL` | Projekt-URL von Supabase Auth, ohne `/auth/v1`. |
   | `SUPABASE_ANON_KEY` | Publishable-/Anon-Key desselben Supabase-Projekts; kein Service-Role-Key. |
   | `CORS_ORIGINS` | Exakte HTTPS-Origin der Website (ohne Pfad oder abschliessenden Slash), bei mehreren Origins komma-getrennt. Keine Platzhalter-Origin. |

   Für Supabase PostgreSQL eine [direkte Verbindung](https://supabase.com/docs/guides/database/connecting-to-postgres) verwenden, bei einem reinen IPv4-Netz den **Session-Pooler** auf Port 5432. Nicht den Transaction-Pooler verwenden. Für `DATABASE_URL` TLS via `?ssl=require` erzwingen (asyncpg erwartet hier `ssl`, nicht `sslmode`). Wenn der Betreiber ein CA-Zertifikat bereitstellt, die Identität des Datenbankservers mit `ssl=verify-full` und einem lesbar bereitgestellten `PGSSLROOTCERT` prüfen. Die Anwendungsrolle muss zur bestehenden Schema-Struktur passen: Die Anwendung arbeitet als Eigentümerin ihrer Tabellen, prüft Zugriff im Backend und schützt die Tabellen per RLS vor Zugriff über die Data API.
3. Vor dem ersten Start und bei jeder neuen Version genau **einen** Release-Schritt `alembic upgrade head` auf der Zieldatenbank ausführen, nicht pro Replikat oder Neustart. Bei Railway als [Pre-Deploy Command](https://docs.railway.com/deployments/pre-deploy-command) einrichten. Vor Änderungen an einer bestehenden Datenbank zuerst das Ziel und den Stand mit `alembic current` prüfen und ein Backup erstellen. Releases mit Migrationen nicht parallel auslösen. Bei fehlgeschlagener Migration die neue Version nicht starten. Für Änderungen, die nicht mit der noch laufenden Version vereinbar sind, ein Wartungsfenster einplanen.
4. `/ready` auf der **API-Domain** als [Deployment-Healthcheck](https://docs.railway.com/deployments/healthchecks) einstellen. `/health` zeigt nur, ob der API-Prozess antwortet. `/ready` prüft in einem kurzen Zeitfenster eine PostgreSQL-Abfrage und eine gültige Antwort von Supabase Auth auf `/auth/v1/settings` mit dem konfigurierten Publishable-/Anon-Key. Bei Ausfall oder fehlender Auth-Konfiguration antwortet `/ready` mit HTTP 503 ohne interne Details. Die Probe prüft weder den Migrationsstand noch einen echten Login; beides separat prüfen.

Auf einem anderen Container-Host: Image mit `docker build --target production -t pfadi-koch-api ./backend` bauen. Mit der sicher bereitgestellten `DATABASE_URL` einmalig im Release-Job `docker run --rm -e DATABASE_URL pfadi-koch-api alembic upgrade head` ausführen und dann denselben Image-Stand mit den obigen Laufzeitvariablen starten. Die lokale Compose-Konfiguration dafür nicht verwenden.

### Frontend (z. B. Vercel)

In [Vercel](https://vercel.com/docs/frameworks/frontend/vite) den Root Directory `frontend` und Node.js 22.x wählen, in der jeweiligen Umgebung `ENABLE_EXPERIMENTAL_COREPACK=1` setzen, damit die in `package.json` festgelegte pnpm-Version verwendet wird. `frontend/vercel.json` legt Vite, `pnpm run build`, den Ausgabeordner `dist` sowie den SPA-Rewrite für direkte Aufrufe wie `/login` fest. Bei einem anderen statischen Hoster `pnpm install --frozen-lockfile` und `pnpm run build` in `frontend/` ausführen, `dist/` ausliefern und HTML-Navigationen ohne passende Datei auf `/index.html` umschreiben. Statische Dateien wie JS und CSS bleiben direkt erreichbar.

| Build-Variable | Wert |
| --- | --- |
| `VITE_API_URL` | Öffentliche HTTPS-Origin des Backends, ohne `/api/v1`. |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Dieselbe Auth-Projekt-URL und derselbe Publishable-/Anon-Key wie im Backend. |
| `VITE_OPERATOR_NAME`, `VITE_OPERATOR_ADDRESS`, `VITE_OPERATOR_EMAIL` | Öffentliche Betreiberangaben für Impressum und Datenschutz. |

Alle `VITE_`-Werte landen im Browser-Bundle. Weder Datenbank-DSNs noch private Schlüssel gehören an den Frontend-Host. Nach Änderungen neu bauen. Vorschau-Deployments brauchen eigene Staging-Werte und zugelassene Origins und Redirects; sie dürfen nicht versehentlich Produktion verwenden.

### Backup und Wiederherstellung

- Tägliche automatisierte Backups aktivieren, Aufbewahrung und Zuständigkeit festlegen und den letzten erfolgreichen Lauf vor der Freigabe prüfen. Bei Supabase hängen [integrierte Backups](https://supabase.com/docs/guides/platform/backups) vom Tarif ab. Falls sie fehlen, geplante verschlüsselte Exporte ausserhalb des Datenbank-Hosts aufbewahren. Vor Migrationen oder dem gehosteten Staging-Test ein aktuelles Backup erstellen.
- Einen Restore zuerst in eine separate, leere Datenbank proben; niemals dafür die laufende Datenbank überschreiben. Für PostgreSQL können die Anwendungstabellen samt Alembic-Stand als logisches Backup aus dem dedizierten `public`-Schema exportiert werden. Beispiel mit zwei vorher geprüften libpq-Verbindungsprofilen (`pfadi-stage` und `pfadi-restore-test`), Zugangsdaten ausserhalb des Repositorys und erzwungenem TLS für den gehosteten Zugriff:

  ```sh
  umask 077
  pg_dump --dbname=service=pfadi-stage --format=custom --schema=public --file=pfadi-stage.dump
  pg_restore --dbname=service=pfadi-restore-test --single-transaction --no-owner --no-privileges pfadi-stage.dump
  ```

  Das Restore-Profil für die vorgesehene Schema-Eigentümerrolle einrichten und die benötigten Berechtigungen der Zielumgebung separat setzen. RLS und verweigerten direkten Zugriff als `anon` und `authenticated` prüfen. Migrationsstand, Tabellen und Stichproben mit dem Backup vergleichen. Die Dateisicherung enthält personenbezogene Daten und gehört verschlüsselt und zugriffsgeschützt gespeichert, nicht ins Repository.
- Ein Export von `public` enthält **keine Supabase-Auth-Konten**. Deren Backup und Wiederherstellung separat mit dem Auth-Anbieter einplanen und vor einer Umschaltung prüfen, dass die Auth-UUIDs weiter zu den Einträgen in `users` passen. Ausfallzeit und möglichen Datenverlust beim Rücksprung dokumentieren. Die Anwendung erst nach verifiziertem Restore auf das Ziel umstellen.

### Checkliste vor Veröffentlichung

- [ ] Backend unter HTTPS: `/health` und `/ready` liefern 200. `alembic current` entspricht `alembic heads`; der Restore wurde getestet.
- [ ] Webseite unter HTTPS: Direkte Aufrufe und Neuladen von `/login`, `/impressum` und `/datenschutz` funktionieren. E-Mail-Bestätigung führt zurück zur richtigen Website, Login und Logout funktionieren; API-Aufrufe gehen an die richtige Umgebung.
- [ ] Zwei getrennte Staging-Testkonten verwenden: Konto A legt Lager, Rezept, Menü und Einkaufsliste an. Konto B sieht diese Inhalte weder in Listen noch über direkte URLs oder die API und kann sie nicht ändern. Ohne Anmeldung sind geschützte API-Endpunkte nicht zugänglich.
- [ ] Betreiberangaben sind vollständig; Impressum und Datenschutzerklärung stimmen mit den tatsächlich verwendeten Diensten, Verarbeitungsorten, Aufbewahrungsfristen und geltendem Recht überein. Eine Kontolöschung muss sowohl die Supabase-Identität als auch den Eintrag in der Anwendungstabelle `users` erfassen.

## Überprüfung in der lokalen Entwicklung

Mit installierten Entwicklungsabhängigkeiten `backend/.venv` aktivieren und im Projektstamm `pnpm --dir frontend exec playwright install chromium` und `bash scripts/e2e.sh` ausführen. Das Skript benötigt Docker Compose und die freien Loopback-Ports 5432, 8000, 5173, 54321 und 8025. Es richtet einen isolierten Stack mit PostgreSQL, Supabase Auth und Mailpit ein. Es verwendet weder ein gehostetes Projekt noch echten E-Mail-Versand und entfernt nur das temporäre Projekt samt Volumes. Für ein bereits installiertes Chromium `CHROME_BIN` setzen.

Für reine Backend-Tests `TEST_DATABASE_URL` auf einen separaten PostgreSQL-Server mit `CREATEDB` setzen und in `backend/` `pytest` ausführen. Die Tests legen eigene Datenbanken an und entfernen sie wieder. Ebenfalls in `backend/`: `ruff check .` und `ruff format --check .`; in `frontend/`: `pnpm lint`, `pnpm format:check`, `pnpm type-check`, `pnpm test` und `pnpm build`. Python-Locks mit `uv pip compile --python-version 3.12 requirements.in -o requirements.txt` und analog für `requirements-dev.in` und `requirements-dev.txt` aktualisieren.

Der private Zutatenkatalog ist unter `GET /api/v1/ingredients` verfügbar. Rezeptzeilen enthalten entweder eine `ingredient_id` oder einen neuen `name` und optional `category`, jeweils zusammen mit `amount` und `unit`. Bestehende Namen müssen ausdrücklich ausgewählt werden. Migration `0005` behält die IDs doppelter Einträge bei und unterscheidet deren Namen; vor Upgrades persistenter Datenbanken ein Backup erstellen.
