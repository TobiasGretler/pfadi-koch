---
kanban-plugin: board
---

## Als Nächstes – Vorbereitung

- [ ] Reale Lagerbeispiele und erwartete Einkaufslisten festhalten – [[Todo — Vorbereitung|MVP-Validierung]]
- [ ] GitHub-Repository erstellen und mit dem lokalen Repository verbinden – [[Todo — Vorbereitung|Projektsetup]]
- [ ] Supabase-Projekt erstellen und Zugangsdaten sicher konfigurieren – [[Todo — Vorbereitung|Vorbereitung]]

## Foundation – danach

## MVP – danach

- [ ] Mengenberechnung mit Lagerbeispielen testen – [[MVP Scope Stories#Einkauf und Mengenberechnung|Berechnungsregeln]]
- [ ] Rezept und eigene Zutaten erfassen – [[MVP Scope Stories#Rezeptverwaltung|Rezept-Stories]]
- [ ] Rezept bearbeiten – [[MVP Scope Stories#Rezeptverwaltung|Rezept-Stories]]
- [ ] Rezept löschen, inklusive Schutz bei Menüzuweisung – [[MVP Scope Stories#Rezeptverwaltung|Rezept-Stories]]
- [ ] Rezepte nach Titel und Mahlzeiten-Typ durchsuchen – [[MVP Scope Stories#Rezeptverwaltung|Rezept-Stories]]
- [ ] Lager erfassen – [[MVP Scope Stories#Lagerverwaltung|Lager-Stories]]
- [ ] Mehrere Lager anzeigen, bearbeiten und löschen – [[MVP Scope Stories#Lagerverwaltung|Lager-Stories]]
- [ ] Menüplan für ein Lager erstellen – [[MVP Scope Stories#Menüplanverwaltung|Menüplan-Stories]]
- [ ] Rezepte und Personenanzahl in den Menüplan eintragen und Zuweisungen entfernen – [[MVP Scope Stories#Menüplanverwaltung|Menüplan-Stories]]
- [ ] Tages- und Gesamtübersicht des Menüplans anzeigen – [[MVP Scope Stories#Menüplanverwaltung|Menüplan-Stories]]
- [ ] Einkaufsliste aus dem Menüplan berechnen – [[MVP Scope Stories#Einkauf und Mengenberechnung|Einkaufs-Stories]]
- [ ] Einkaufsliste nach Kategorie gruppieren – [[MVP Scope Stories#Einkauf und Mengenberechnung|Einkaufs-Stories]]
- [ ] Mengen manuell anpassen, Veraltet-Status und sichere Neugenerierung umsetzen – [[MVP Scope Stories#Einkauf und Mengenberechnung|Einkaufs-Stories]]
- [ ] Vollständigen MVP mit dem 5-Tage-Lager und allen weiteren Kriterien abnehmen – [[MVP Scope Stories#Akzeptanzkriterien für den MVP-Abschluss|MVP-Abnahme]]


## UX – Abnahme

- [ ] **UX-09 · Reales Lager ohne Anleitung planen.** Ein Koch plant ein echtes Fünf-Tage-Lager mit wechselnden Personenzahlen. Zeit bis zur ersten Mahlzeit und brauchbaren Einkaufsliste, Umwege und Hilfebedarf erfassen; Liste unabhängig nachrechnen. Auf dem Smartphone Bezugsgrösse im Rezept, Veraltet-Hinweis und Vorschau beobachten. Betreiberangaben, Kontakt und Datenschutz auf Staging prüfen. – [[Todo — Vorbereitung#UX-Abnahme im realen Lager (UX-09)|Pilotablauf]]

## In Arbeit

- [ ] F-04 Supabase Auth Integration – [[Foundation Stories#F-04 Supabase Auth Integration|Akzeptanzkriterien]]; lokaler GoTrue-Test vorhanden, gehostetes Projekt noch konfigurieren und prüfen
- [ ] F-06 Login und Registrierung – [[Foundation Stories#F-06 Login und Registrierung|Akzeptanzkriterien]]; lokaler Bestätigungsablauf mit Mailpit, externe Zustellung und Redirect im Zielprojekt noch prüfen; umfasst [[MVP Scope Stories#Authentifizierung|MVP-Authentifizierung]]

## Erledigt

- [x] **UX-01 · Einstieg und Registrierung.** Die Startseite erklärt den Nutzen; Kontoerstellung, Passwortanforderung und E-Mail-Bestätigung sind klar.
- [x] **UX-02 · Vom Lager zur ersten Mahlzeit.** Nach der Lagererstellung direkt planen; neue Rezepte lassen sich im ursprünglichen Slot zuweisen; bestehende Lager direkt weiterplanen.
- [x] **UX-03 · Rezept mit Mahlzeitenkontext.** Geplante Personenzahl von den Grundmengen unterscheiden und zur selben Mahlzeit zurückkehren.
- [x] **UX-04 · Veraltete Einkaufsliste aktualisieren.** Status, Zeitpunkt und Vorschau-Aktion stehen vor den alten Mengen; Änderungen und entfallende Anpassungen stehen vor der vollständigen Vorschau.
- [x] **UX-05 · Ungespeicherte Eingaben schützen.** Entwürfe bei Navigation, Lagerwechsel und Abmelden nicht unbeabsichtigt verlieren.
- [x] **UX-06 · Eingaben und Fehler klar erkennen.** Kontrastreiche Feldgrenzen, sichtbarer Fokus, programmatisch zugeordnete Feldfehler und bleibende Rückmeldung bei blockierenden Fehlern.
- [x] **UX-07 · Im Lager zwischen Plan und Einkauf wechseln.** Menüplan, Einkaufsliste und Lagerdetails ohne erneute Lagerwahl öffnen; Tagesansicht und Direktlinks bleiben erhalten.
- [x] **UX-08 · Rezepte und Zutaten finden.** Rezeptsuche im Menüplan, Filter-Reset und erkennbare Katalogwahl statt automatischem Zusammenführen ähnlicher Zutaten.

- [x] F-01 Monorepo Setup – [[Foundation Stories#F-01 Monorepo Setup|Akzeptanzkriterien]]
- [x] F-02 Backend Grundgerüst – [[Foundation Stories#F-02 Backend Grundgerüst|Akzeptanzkriterien]]
- [x] F-03 Frontend Grundgerüst – [[Foundation Stories#F-03 Frontend Grundgerüst|Akzeptanzkriterien]]
- [x] F-05 App Layout und Navigation – [[Foundation Stories#F-05 App Layout und Navigation|Akzeptanzkriterien]]
- [x] F-07 Startseite / Dashboard – [[Foundation Stories#F-07 Startseite / Dashboard|Akzeptanzkriterien]]
- [x] F-08 Fehlerseiten – [[Foundation Stories#F-08 Fehlerseiten|Akzeptanzkriterien]]
- [x] F-09 Impressum und Datenschutz – [[Foundation Stories#F-09 Impressum und Datenschutz|Akzeptanzkriterien]]; vor Veröffentlichung Betreiberangaben konfigurieren und Datenschutzerklärung mit dem Hosting abgleichen





%% kanban:settings
```
{"kanban-plugin":"board"}
```
%%