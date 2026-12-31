
**Projektdokumentation**

- [x] `CLAUDE.md` schreiben — Stack, Konventionen, aktueller Stand, was noch nicht existiert
- [x] [[MVP Scope Stories|MVP-Scope]] nochmals klar als eigenes Dokument — was ist Phase 1, was kommt später
- [x] Detailliertes [[Datenbankschema]] ausschreiben (alle Felder, Typen, Relationen)
- [x] API-Endpunktliste — alle Routes, die das MVP braucht, mit Methode, Pfad und kurzer Beschreibung

**Skills**

- [x] [[fastapi-endpoint]] — Struktur, Async, Dependency Injection, keine Businesslogik in Routes
- [ ] `sqlalchemy-model.md` — Konventionen, Typen, Naming, Timestamps
- [ ] `pydantic-schema.md` — Create / Update / Response immer getrennt
- [x] [[react-component]] — Struktur, shadcn, Tailwind, keine Inline-Styles
- [ ] `tanstack-query-hook.md` — wie API-Hooks aussehen sollen
- [ ] `error-handling.md` — Backend HTTPException, Frontend Toast/Fehlermeldung

**MVP-Validierung**

- [ ] Reale Lagerbeispiele und erwartete Einkaufslisten festhalten, einschliesslich unterschiedlicher Teilnehmerzahlen, inkompatibler Einheiten und manueller Overrides
- [ ] Mengenberechnung anhand dieser Beispiele testen
- [ ] Privaten End-to-End-Ablauf Rezept → Lager → Menüplan → Einkaufsliste umsetzen, danach Overrides und vollständige MVP-Abnahme ergänzen

**Projektsetup**

- [ ] `.env.example` definieren — welche Umgebungsvariablen braucht das Projekt
- [ ] `docker-compose.yml` Anforderungen — PostgreSQL und benötigte Ports; Redis erst für spätere Live-Kollaboration evaluieren
- [x] Entscheiden: Monorepo (ein Repo, zwei Ordner) oder zwei separate Repos

**Offene technische Entscheide**

- [ ] Zutaten-API für Release 2 evaluieren — OpenFoodFacts anhand echter Zutaten, Abdeckung, Datenqualität und Lizenz prüfen; eigene API nicht voraussetzen
- [x] Auth-Library festlegen — eigenes JWT in FastAPI oder Supabase Auth
- [x] Bilderspeicherung für Foto-Upload — S3, Supabase Storage oder lokal


- [ ]  Supabase Projekt erstellen und Keys holen — ohne die kann Auth nicht getestet werden
- [ ]  `.env.example` als echte `.env` lokal befüllen
- [ ]  GitHub Repo erstellen und Grundstruktur pushen

**Kann Claude Code beim Start direkt erledigen:**

- [ ]  `docker-compose.yml` generieren lassen
- [ ]  Backend-Grundgerüst ([[Foundation Stories#F-02 Backend Grundgerüst|F-02]]) — erster `claude` Auftrag
- [ ]  Frontend-Grundgerüst ([[Foundation Stories#F-03 Frontend Grundgerüst|F-03]]) — zweiter `claude` Auftrag