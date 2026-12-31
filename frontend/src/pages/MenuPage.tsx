import { Link, useParams } from 'react-router-dom'
import { useCampMenu, useCamps } from '../hooks/resources'
import { campDates, people } from '../lib/format'
import { mealLabels, type mealTypes } from '../lib/validation'

export function MenuIndexPage() {
  const { data, isLoading, isError } = useCamps()
  return (
    <>
      <h1 className="mb-8 text-3xl font-bold">Deine Menüpläne</h1>
      {isLoading ? (
        <p role="status">Lager werden geladen …</p>
      ) : isError ? (
        <p role="alert">Lager konnten nicht geladen werden.</p>
      ) : data?.length ? (
        <ul className="grid gap-3">
          {data.map((camp) => (
            <li key={camp.id}>
              <Link
                className="block rounded-xl border bg-white p-5 text-forest hover:underline"
                to={`/camps/${camp.id}/menu`}
              >
                <span className="font-semibold">{camp.name}</span> · {campDates(camp)}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          Noch keine Lager vorhanden.{' '}
          <Link className="text-forest underline" to="/camps/new">
            Erstes Lager erstellen
          </Link>
        </p>
      )}
    </>
  )
}

export function MenuPage() {
  const { id } = useParams()
  const { data, isLoading, isError } = useCampMenu(id ?? '')
  if (isLoading) return <p>Lager und Menüplan werden geladen …</p>
  if (isError || !data)
    return (
      <div>
        <h1 className="text-2xl font-bold">Menüplan nicht verfügbar</h1>
        <p className="mt-3">Das Lager konnte nicht geladen werden.</p>
        <Link className="mt-4 inline-block text-forest underline" to="/camps">
          Zu den Lagern
        </Link>
      </div>
    )
  return (
    <>
      <Link to="/camps" className="text-sm font-semibold text-forest underline">
        ← Lager
      </Link>
      <h1 className="mt-4 text-3xl font-bold">Menüplan · {data.camp.name}</h1>
      <p className="mt-2 text-stone-600">{campDates(data.camp)}</p>
      {!data.menu_plan ? (
        <div className="mt-8 rounded-xl border bg-white p-6">
          <p className="font-semibold">Noch kein Menüplan vorhanden.</p>
          <p className="mt-2 text-sm text-stone-600">
            Die Bearbeitung von Menüplänen ist noch nicht verfügbar.
          </p>
        </div>
      ) : (
        <section className="mt-8">
          <h2 className="text-xl font-bold">{data.menu_plan.name}</h2>
          {data.menu_plan.entries.length ? (
            <ul className="mt-4 space-y-3">
              {data.menu_plan.entries.map((entry) => (
                <li key={entry.id} className="rounded-xl border bg-white p-5">
                  <p className="font-semibold">{entry.recipe_title}</p>
                  <p className="mt-1 text-sm text-stone-600">
                    Tag {entry.day} ·{' '}
                    {mealLabels[entry.meal_type as (typeof mealTypes)[number]] ?? entry.meal_type} ·{' '}
                    {people(entry.headcount)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-stone-600">Dieser Menüplan enthält noch keine Einträge.</p>
          )}
        </section>
      )}
    </>
  )
}
