import { Link } from 'react-router-dom'
import { useShoppingLists } from '../hooks/resources'

export function ShoppingListsPage() {
  const { data, isLoading, isError } = useShoppingLists()

  return (
    <>
      <h1 className="mb-8 text-3xl font-bold">Deine Einkaufslisten</h1>
      {isLoading ? (
        <p role="status">Einkaufslisten werden geladen …</p>
      ) : isError ? (
        <p role="alert">Einkaufslisten konnten nicht geladen werden.</p>
      ) : !data?.length ? (
        <p>Noch keine Einkaufslisten vorhanden.</p>
      ) : (
        <div className="space-y-6">
          {data.map((list) => (
            <section key={list.id} className="rounded-2xl border bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold">{list.camp_name}</h2>
              <p className="mt-2 text-sm text-stone-600">
                Erstellt: {new Date(list.generated_at).toLocaleString('de-CH')}
              </p>
              <p
                className={`mt-2 text-sm font-semibold ${list.is_stale ? 'text-amber-700' : 'text-forest'}`}
              >
                {list.is_stale ? 'Nicht aktuell – der Menüplan wurde geändert.' : 'Aktuell'}
              </p>
              <Link
                className="mt-2 inline-block text-sm font-semibold text-forest underline"
                to={`/camps/${list.camp_id}/menu`}
              >
                Menüplan ansehen →
              </Link>
              {list.items.length ? (
                <ul className="mt-4 divide-y">
                  {list.items.map((item) => (
                    <li
                      key={`${item.ingredient_id}:${item.unit}`}
                      className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3"
                    >
                      <div>
                        <p className="font-semibold">{item.ingredient_name}</p>
                        {item.category && <p className="text-sm text-stone-600">{item.category}</p>}
                      </div>
                      <div className="text-right">
                        <p>
                          {item.amount_override ?? item.amount} {item.unit}
                        </p>
                        {item.amount_override !== null && (
                          <p className="text-sm text-stone-600">
                            Manuell angepasst · Berechnet: {item.amount} {item.unit}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-stone-600">Diese Einkaufsliste enthält keine Zutaten.</p>
              )}
            </section>
          ))}
        </div>
      )}
    </>
  )
}
