import { Link } from 'react-router-dom'
import { Footer } from '../components/Layout'
export function LegalPage({ privacy }: { privacy: boolean }) {
  const name = import.meta.env.VITE_OPERATOR_NAME?.trim()
  const address = import.meta.env.VITE_OPERATOR_ADDRESS?.trim()
  const email = import.meta.env.VITE_OPERATOR_EMAIL?.trim()
  const validEmail = email && /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email)
  return (
    <div className="flex min-h-screen flex-col">
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <Link to="/login" className="font-semibold text-forest underline">
          ← Zur Anmeldung
        </Link>
        <h1 className="mt-8 text-3xl font-bold">{privacy ? 'Datenschutz' : 'Impressum'}</h1>
        <article className="mt-6 space-y-5 rounded-xl border bg-white p-6 leading-relaxed text-stone-700 [overflow-wrap:anywhere]">
          <h2 className="text-lg font-semibold">
            {privacy ? 'Verantwortliche Stelle' : 'Betreiber und Kontakt'}
          </h2>
          {name && address && validEmail ? (
            <address className="not-italic">
              <strong>{name}</strong>
              <p className="whitespace-pre-line">{address}</p>
              <a className="text-forest underline" href={`mailto:${email}`}>
                {email}
              </a>
            </address>
          ) : (
            <p role="status">
              Lokale Einrichtung: Die Betreiberangaben sind unvollständig. Diese Version ist nicht
              zur Veröffentlichung bestimmt.
            </p>
          )}
          {privacy ? (
            <>
              <h2 className="text-lg font-semibold">Konto und Anmeldung</h2>
              <p>
                Pfadi Koch nutzt Supabase Auth für die Registrierung, die Bestätigung deiner
                E-Mail-Adresse und die Anmeldung. Der Anmeldedienst verarbeitet deine
                E-Mail-Adresse, dein Passwort und technische Verbindungsdaten. Die Lagerdatenbank
                ordnet deine Einträge einer Benutzer-ID zu und speichert kein Passwort.
              </p>
              <h2 className="text-lg font-semibold">Planungsdaten</h2>
              <p>
                Für die Lagerküche speichern wir Lagernamen, Orte, Daten und Personenzahlen sowie
                Rezepte, Zutaten, Menüpläne und Einkaufslisten. Erfasse keine Namen oder
                Gesundheitsdaten einzelner Teilnehmender in den Freitextfeldern.
              </p>
              <h2 className="text-lg font-semibold">Speicherung und Zugriff</h2>
              <p>
                Dein Browser speichert die Sitzung lokal, damit du angemeldet bleibst. Melde dich
                auf gemeinsam genutzten Geräten nach der Arbeit ab. Bei der Übertragung erhalten die
                eingesetzten Server deine IP-Adresse und technische Angaben zur Anfrage.
              </p>
              <p>
                Die Planungsdaten bleiben über die Abmeldung hinaus gespeichert. Das Löschen des
                Anmeldekontos allein entfernt die getrennt gespeicherten Planungsdaten nicht
                automatisch.
              </p>
              <h2 className="text-lg font-semibold">Auskunft, Berichtigung und Löschung</h2>
              <p>
                Für Auskunft oder eine Kopie deiner Daten, Berichtigungen und die Löschung deines
                Kontos samt Planungsdaten wende dich an die oben genannte Stelle. Gib deine
                Anmeldeadresse an, aber niemals dein Passwort.
              </p>
            </>
          ) : (
            <>
              <p>
                Pfadi Koch unterstützt die Planung von Mahlzeiten und Einkäufen für Lager. Für
                Fragen zum Betrieb und zu den Inhalten dieser Website wende dich an die angegebene
                Kontaktstelle.
              </p>
              <p>
                Prüfe Mengen und Allergenangaben vor dem Einkauf und der Zubereitung anhand der
                tatsächlich verwendeten Produkte.
              </p>
              <Link className="inline-block text-forest underline" to="/datenschutz">
                Wie wir deine Daten verwenden
              </Link>
            </>
          )}
        </article>
      </main>
      <Footer />
    </div>
  )
}
export function NotFound() {
  return (
    <main className="mx-auto max-w-xl p-8">
      <p className="font-semibold text-forest">404</p>
      <h1 className="mt-2 text-3xl font-bold">Seite nicht gefunden</h1>
      <p className="mt-3 text-stone-600">Diese Seite gibt es nicht oder sie wurde verschoben.</p>
      <Link className="mt-5 inline-block font-semibold text-forest underline" to="/">
        Zur Startseite
      </Link>
    </main>
  )
}
