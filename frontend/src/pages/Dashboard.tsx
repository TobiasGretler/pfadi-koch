import { Link } from 'react-router-dom'
import { campDates, people } from '../lib/format'
import { useAuth } from '../lib/auth'
import { useCamps, useRecipes } from '../hooks/resources'
import { linkButton } from '@/components/ui/button'
import type { Camp } from '../lib/contracts'

const card = 'rounded-2xl border bg-white p-6 shadow-sm'
export function Dashboard() {
  const { session } = useAuth()
  const name = session?.user.user_metadata?.name
  const displayName = typeof name === 'string' ? name.trim() : ''
  const { data, isLoading, isError } = useCamps(3)
  return (
    <>
      <p className="text-sm font-semibold uppercase tracking-widest text-forest">
        Deine Lagerküche
      </p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
        {displayName ? `Hoi ${displayName}!` : 'Hoi und willkommen!'}
      </h1>
      {!displayName && session?.user.email && (
        <p className="mt-1 truncate text-sm text-stone-500">{session.user.email}</p>
      )}
      <p className="mt-3 text-stone-600">Alles bereit für dein nächstes Lager?</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className={card}>
          <svg
            aria-hidden="true"
            className="size-7 text-forest"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          >
            <path d="M3 4h5q4 0 4 3 0-3 4-3h5v15h-5q-4 0-4 2 0-2-4-2H3zM12 7v14" />
          </svg>
          <h2 className="mt-3 text-xl font-bold">Ideen festhalten</h2>
          <p className="mb-5 mt-2 text-sm text-stone-600">
            Erfasse deine Lieblingsrezepte für die Lagerküche.
          </p>
          <Link className={linkButton} to="/recipes/new">
            Neues Rezept
          </Link>
        </div>
        <div className={card}>
          <svg
            aria-hidden="true"
            className="size-7 text-forest"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          >
            <path d="M10 3l12 17H2L14 3M8 20l4-7 4 7" />
          </svg>
          <h2 className="mt-3 text-xl font-bold">Lager vorbereiten</h2>
          <p className="mb-5 mt-2 text-sm text-stone-600">
            Lege ein Lager mit Zeitraum und Teilnehmerzahl an.
          </p>
          <Link className={linkButton} to="/camps/new">
            Neues Lager
          </Link>
        </div>
      </div>
      <section className="mt-10">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-bold">Letzte Lager</h2>
          <Link className="text-sm font-semibold text-forest underline" to="/camps">
            Alle Lager
          </Link>
        </div>
        {isLoading ? (
          <p className="mt-4">Lager werden geladen …</p>
        ) : isError ? (
          <p className="mt-4">
            Die Lager konnten nicht geladen werden. Bitte versuche es später erneut.
          </p>
        ) : data?.length ? (
          <div className="mt-4 grid gap-3">
            {data.map((c) => (
              <CampCard key={c.id} camp={c} />
            ))}
          </div>
        ) : (
          <div className={`${card} mt-4`}>
            <p className="font-semibold">Hier ist noch Platz für Abenteuer.</p>
            <p className="mt-2 text-sm text-stone-600">
              Erstelle dein erstes Lager und halte die wichtigsten Eckdaten fest.
            </p>
            <Link className="mt-4 inline-block font-semibold text-forest underline" to="/camps/new">
              Erstes Lager erstellen →
            </Link>
          </div>
        )}
      </section>
    </>
  )
}
function CampCard({ camp }: { camp: Camp }) {
  return (
    <article className="rounded-xl border bg-white p-5">
      <h3 className="font-semibold">{camp.name}</h3>
      <p className="mt-1 text-sm text-stone-600">
        {campDates(camp)}
        {camp.location ? ` · ${camp.location}` : ''} · {people(camp.headcount)}
      </p>
      <Link
        className="mt-3 inline-block text-sm font-semibold text-forest underline"
        to={`/camps/${camp.id}/menu`}
      >
        Menüplan ansehen →
      </Link>
    </article>
  )
}
export function CampsPage() {
  const { data, isLoading, isError } = useCamps()
  return (
    <>
      <Header title="Deine Lager" to="/camps/new" action="Neues Lager" />
      {isLoading ? (
        <p>Lager werden geladen …</p>
      ) : isError ? (
        <p>Lager konnten nicht geladen werden.</p>
      ) : data?.length ? (
        <div className="grid gap-3">
          {data.map((c) => (
            <CampCard key={c.id} camp={c} />
          ))}
        </div>
      ) : (
        <p>Noch keine Lager vorhanden. Erstelle dein erstes Lager.</p>
      )}
    </>
  )
}
export function RecipesPage() {
  const { data, isLoading, isError } = useRecipes()
  return (
    <>
      <Header title="Deine Rezepte" to="/recipes/new" action="Neues Rezept" />
      {isLoading ? (
        <p>Rezepte werden geladen …</p>
      ) : isError ? (
        <p>Rezepte konnten nicht geladen werden.</p>
      ) : data?.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {data.map((r) => (
            <article className={card} key={r.id}>
              <h2 className="font-bold">{r.title}</h2>
              {r.description && <p className="mt-2 text-sm text-stone-600">{r.description}</p>}
              <p className="mt-2 text-sm text-stone-500">
                {r.base_servings} {r.base_servings === 1 ? 'Portion' : 'Portionen'}
              </p>
            </article>
          ))}
        </div>
      ) : (
        <p>Noch keine Rezepte vorhanden. Erstelle dein erstes Rezept.</p>
      )}
    </>
  )
}
function Header({ title, to, action }: { title: string; to: string; action: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-3xl font-bold">{title}</h1>
      <Link to={to} className={linkButton}>
        {action}
      </Link>
    </div>
  )
}
