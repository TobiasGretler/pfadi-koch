import { Link } from 'react-router-dom'
import { campDates, people } from '../lib/format'
import { useAuth } from '../lib/auth'
import { useCamps } from '../hooks/resources'
import { Button, linkButton } from '@/components/ui/button'
import type { Camp } from '../lib/contracts'

export function Dashboard() {
  const { session } = useAuth()
  const name = session?.user.user_metadata?.name
  const displayName = typeof name === 'string' ? name.trim() : ''
  const { data, isLoading, isError } = useCamps(3)
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-300 pb-6">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">
            {displayName ? `Hoi ${displayName}` : 'Lagerküche'}
          </h1>
          {!displayName && session?.user.email && (
            <p
              className="mt-2 max-w-[32ch] truncate text-sm text-stone-600"
              title={session.user.email}
            >
              {session.user.email}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link className={linkButton} to="/camps/new">
            Neues Lager
          </Link>
          <Button asChild variant="outline">
            <Link to="/recipes/new">Neues Rezept</Link>
          </Button>
        </div>
      </header>
      <section className="mt-7 max-w-4xl">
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
          <div className="mt-3 divide-y border-y">
            {data.map((c) => (
              <CampCard key={c.id} camp={c} />
            ))}
          </div>
        ) : (
          <p className="border-y py-6 text-stone-600">Noch keine Lager.</p>
        )}
      </section>
    </>
  )
}
function CampCard({ camp }: { camp: Camp }) {
  return (
    <article className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
      <div>
        <h3 className="font-semibold">{camp.name}</h3>
        <p className="mt-1 text-sm text-stone-600">
          {campDates(camp)}
          {camp.location ? ` · ${camp.location}` : ''} · {people(camp.headcount)}
        </p>
      </div>
      <Link
        className="text-sm font-semibold text-forest underline underline-offset-4"
        aria-label={`Menüplan ansehen: ${camp.name}`}
        to={`/camps/${camp.id}/menu`}
      >
        Menüplan ansehen →
      </Link>
    </article>
  )
}
