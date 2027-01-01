
## Ziel des MVP

Ein Pfadi-Koch kann Rezepte erfassen, einen Menüplan für ein Lager zusammenstellen und bekommt automatisch eine korrekt berechnete Einkaufsliste. Kein manuelles Rechnen, kein Excel-Chaos.

Der MVP ist fertig, wenn eine Person damit ein echtes Lager planen und einkaufen kann. Siehe auch [[Foundation Stories]], [[Datenbankschema]] und [[Pfadi Lager Kochwebsite Anforderungen|Anforderungen]].

---

## Benutzerrollen im MVP

Ein einziger Benutzertyp: der angemeldete Koch. Keine Gruppen, keine Rollen — das kommt in Release 2.

---

## User Stories

### Authentifizierung

**Als Koch möchte ich mich registrieren können**
damit ich einen persönlichen Zugang zur App habe.

- Ich kann mich mit E-Mail und Passwort registrieren
- Passwort wird sicher gehasht gespeichert
- Supabase Auth versendet eine Bestätigungs-E-Mail; erst nach Bestätigung ist der Login möglich

**Als Koch möchte ich mich einloggen und ausloggen können**
damit meine Daten geschützt sind und nur ich darauf zugreifen kann.

- Login mit E-Mail und Passwort
- Bei falschem Passwort erhalte ich eine verständliche Fehlermeldung
- Ausloggen beendet meine Session sofort
- Nicht eingeloggte Benutzer werden zur Login-Seite weitergeleitet
- Lager, Rezepte, Menüpläne und Einkaufslisten sind nur für ihren Eigentümer zugänglich

---

### Rezeptverwaltung

**Als Koch möchte ich ein neues Rezept erfassen können**
damit ich meine Lieblingsgerichte für Lager festhalte.

- Ich kann Titel, Beschreibung und Zubereitungsschritte eingeben
- Ich wähle Zutaten aus meinem eigenen Katalog oder erfasse sie dort manuell und füge sie mit Menge und Einheit hinzu (g, kg, ml, dl, l, EL, TL, Stk, Dose, Bund, Prise, Pkg)
- Zutaten werden über ihre ID zugeordnet; ähnlich benannte Einträge werden nie automatisch zusammengeführt
- Ich definiere für wie viele Personen die Mengen gelten (Grundportion)
- Ich wähle einen Mahlzeiten-Typ: Frühstück, Znüni, Mittagessen, Zvieri oder Abendessen
- Ich erfasse Allergene (Gluten, Laktose, Nüsse, Ei) und Ernährungsweisen (vegan, vegetarisch) manuell. In der Ansicht erscheinen sie als unterscheidbare Badges beim Rezepttitel. Fehlende Angaben garantieren keine Allergensicherheit. Ein Allergieabgleich erfolgt erst in Release 2

**Als Koch möchte ich meine Rezepte bearbeiten können**
damit ich sie verbessern oder korrigieren kann.

- Alle Felder des Rezepts sind nachträglich änderbar
- Ansicht und Bearbeitung verwenden dieselbe Reihenfolge: Rezeptangaben, Zutaten, Zubereitung
- Zutaten können hinzugefügt, bearbeitet und entfernt werden
- Änderungen werden sofort gespeichert und wirken sich über die Live-Referenz unmittelbar auf alle geplanten Verwendungen des Rezepts aus; betroffene bestehende Einkaufslisten werden als veraltet markiert

**Als Koch möchte ich ein Rezept löschen können**
damit ich meine Rezeptliste übersichtlich halten kann.

- Ich werde vor dem Löschen um Bestätigung gebeten
- Solange ein Menüeintrag das Rezept verwendet, wird das Löschen mit HTTP 409 und einer verständlichen Aufforderung abgelehnt, zuerst alle Zuweisungen zu entfernen
- Nach Entfernen aller Zuweisungen kann ich das Rezept löschen

**Als Koch möchte ich meine Rezepte durchsuchen können**
damit ich schnell das richtige Rezept finde.

- Ich kann nach Titel suchen
- Ich kann nach Mahlzeiten-Typ filtern

---

### Lagerverwaltung

**Als Koch möchte ich ein Lager erfassen können**
damit ich Menüpläne einem konkreten Lager zuordnen kann.

- Ich kann Name, Ort, Start- und Enddatum erfassen
- Ich definiere die Gesamtanzahl Teilnehmer als Standardwert

**Als Koch möchte ich mehrere Lager verwalten können**
damit ich vergangene und zukünftige Lager getrennt halte.

- Ich sehe eine Übersicht all meiner Lager
- Ich kann ein Lager bearbeiten und löschen
- Die Lagerbearbeitung verwendet dieselbe Formularstruktur und dieselben Speicheraktionen wie die Rezeptbearbeitung

---

### Menüplanverwaltung

**Als Koch möchte ich einen Menüplan für ein Lager erstellen können**
damit ich alle Mahlzeiten strukturiert planen kann.

- Pro Lager gibt es genau einen Menüplan, der bei Bedarf erstellt wird; Entwürfe und Aktiv-Status gibt es nicht
- Der Menüplan zeigt alle Tage des Lagers mit den Mahlzeiten-Slots

**Als Koch möchte ich Rezepte in den Menüplan eintragen können**
damit klar ist was an welchem Tag gekocht wird.

- Ich weise pro Tag und Mahlzeit ein Rezept zu
- Ich kann die Personenanzahl pro Mahlzeit individuell festlegen
- Ich kann eine Zuweisung wieder entfernen

**Als Koch möchte ich eine Übersicht des gesamten Menüplans sehen**
damit ich auf einen Blick sehe was das ganze Lager über gekocht wird.

- Tagesansicht: alle Mahlzeiten eines Tages mit Rezeptnamen
- Gesamtansicht: alle Tage des Lagers

---

### Einkauf und Mengenberechnung

**Als Koch möchte ich eine Einkaufsliste aus dem Menüplan generieren können**
damit ich nicht manuell ausrechnen muss was ich einkaufen muss.

- Mit einem Klick wird die Einkaufsliste aus dem Menüplan berechnet
- Mengen werden auf die definierte Personenanzahl pro Mahlzeit skaliert
- Erst danach werden dieselben eindeutig identifizierten Zutaten nach kompatibler Einheitengruppe summiert; mehrdeutige Namen werden nicht automatisch zusammengeführt
- Eine kleine explizite Umrechnungstabelle mit Decimal berechnet deterministisch: 1 kg = 1000 g, 1 dl = 100 ml, 1 l = 1000 ml, 1 EL = 15 ml und 1 TL = 5 ml. Masse wird in g und Volumen in ml ausgegeben; 100 g + 0.5 kg = 600 g, 1 EL + 1 TL = 20 ml
- Stk, Dose, Bund, Prise und Pkg bleiben jeweils eigene Gruppen. Masse und Volumen sowie Packungseinheiten werden niemals ineinander umgerechnet, auch nicht anhand von Zutatendaten

**Als Koch möchte ich die Einkaufsliste nach Kategorie sortiert sehen**
damit ich im Laden effizient einkaufen kann.

- Zutaten sind nach Kategorie gruppiert: Gemüse, Milchprodukte, Fleisch, Backwaren usw.
- Zutatenname und rechtsbündige Menge mit Einheit stehen in einer kompakten Zeile; manuelle Mengen bleiben erkennbar

**Als Koch möchte ich einzelne Mengen in der Einkaufsliste anpassen können**
damit ich Mengen nach eigenem Ermessen korrigieren kann.

- Über «Mengen bearbeiten» kann ich mehrere Mengen in derselben Einkaufsliste anpassen. Beim Speichern werden nur geänderte Mengen übertragen; mit einem leeren Feld kann ich eine manuelle Menge auf den berechneten Wert zurücksetzen
- Die manuelle Anpassung wird sichtbar gekennzeichnet und in der kanonischen Einheit angezeigt
- Beim Neugenerieren bleibt sie nur für dieselbe Zutat und Einheitengruppe erhalten; neue Gruppen bleiben unverändert
- Vor dem Neugenerieren sehe ich eine Vorschau der neu berechneten Mengen und der gekennzeichneten, erhaltenen manuellen Mengen. Würden Anpassungen entfallen, werden sie einzeln angezeigt und ihr Verwerfen muss ausdrücklich bestätigt werden
- Abbrechen verändert weder Liste noch Anpassungen. Vor dem atomaren Speichern werden die Vorschau und ihre Grundlagen transaktional erneut geprüft; bei zwischenzeitlichen Änderungen wird ein Konflikt gemeldet und eine neue Vorschau verlangt
- Änderungen an Menüeinträgen oder den verwendeten Rezepten und Zutaten markieren die Liste sichtbar als veraltet; sie zeigt den Zeitpunkt der letzten Generierung und weist auf die notwendige Neugenerierung hin

---

## Akzeptanzkriterien für den MVP-Abschluss

Der MVP gilt als abgeschlossen, wenn Folgendes ohne Probleme funktioniert:

1. Ein neuer Benutzer registriert sich; vor Bestätigung der E-Mail ist Login nicht möglich, danach schon. Fremde Lager, Rezepte, Menüpläne und Einkaufslisten bleiben unzugänglich
2. Der Benutzer kann 5 Rezepte mit je 4–6 Zutaten erfassen
3. Der Benutzer kann ein 5-tägiges Lager mit Menüplan erstellen
4. Jeder Tag hat mindestens 3 Mahlzeiten mit je einem Rezept
5. Nach Skalierung ergibt dieselbe Zutat mit 100 g und 0.5 kg zusammen 600 g; 1 EL und 1 TL ergeben 20 ml. Masse und Volumen sowie Stk, Dose, Bund, Prise und Pkg bleiben getrennt; ähnlich benannte Zutaten mit verschiedenen IDs werden nicht zusammengeführt
6. Die Mengenberechnung stimmt bei unterschiedlicher Personenanzahl pro Mahlzeit
7. Eine Rezeptänderung wirkt sofort auf geplante Mahlzeiten; eine betroffene Einkaufsliste zeigt «veraltet» und ihren letzten Generierungszeitpunkt. Die Vorschau zeigt neue Berechnungen und erhaltene markierte manuelle Mengen. Entfallende Anpassungen werden vor dem Verwerfen einzeln angezeigt und erfordern ausdrückliche Bestätigung; Abbrechen lässt alles unverändert. Zwischenzeitliche Änderungen führen zu einem Konflikt und einer neuen Vorschau statt zum Speichern einer veralteten Vorschau
8. Das Löschen eines zugewiesenen Rezepts ergibt eine verständliche 409-Antwort; nach Entfernen aller Zuweisungen gelingt es
9. Ein Lager hat genau einen bei Bedarf erstellten Menüplan, ohne Entwurf oder Aktiv-Status
10. Allergene und Ernährungsweisen werden manuell gepflegt; eine fehlende Markierung wird nicht als Sicherheitsgarantie dargestellt

## Meilensteine

1. **Berechnungsbeispiele:** Skalierung, Decimal-Umrechnungen und getrennte Einheiten anhand konkreter Beispiele nachvollziehen.
2. **Privater vertikaler Durchstich:** Anmeldung, eigene Zutaten und Rezepte, Lager, Menüplan und generierte Einkaufsliste durchgängig nutzbar machen.
3. **Anpassungen und Feinschliff:** Manuelle Mengen, Veraltet-Markierung, sichere Vorschau und Bestätigung sowie Bedienbarkeit vervollständigen.

Die Meilensteine ersetzen keine der obigen vollständigen MVP-Abnahmen.

---

## Was bewusst nicht im MVP ist

- Gruppen und Rollen (Release 2)
- Öffentliche Rezeptfreigabe und Galerie (Release 2)
- Mehrere Gerichte mit aufgeteilter Personenzahl pro Mahlzeit (Release 2)
- Passwort-Reset via E-Mail (Release 2)
- Excel und PDF Export (Release 2)
- Externe Zutaten-API (Release 2): OpenFoodFacts als Kandidat nach Prüfung von Abdeckung generischer Zutaten, Datenqualität und Lizenzierung
- Allergen-Warnungen im Menüplan (Release 2)
- Drag & Drop (Release 2)
- Rezept-Bewertungen (Release 2)
- WebSocket Kollaboration (Release 3)
- Nährwertangaben pro Rezept (Release 2); Ernährungsbalance und Nährwertziele (Release 3)
- Foto-Upload und Einfrieren/Snapshots sowie Versionierung von Rezepten (Release 3)
