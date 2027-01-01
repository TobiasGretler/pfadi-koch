import { Link } from 'react-router-dom'

export function CampNavigation({
  campId,
  section,
}: {
  campId: string | number
  section: 'menu' | 'shopping' | 'details'
}) {
  const links = [
    { id: 'menu', title: 'Menüplan', to: `/camps/${campId}/menu` },
    { id: 'shopping', title: 'Einkaufsliste', to: `/shopping-lists?camp=${campId}` },
    { id: 'details', title: 'Lagerdetails', to: `/camps/${campId}/edit` },
  ] as const

  return (
    <nav aria-label="Lagerbereich" className="mt-4 flex flex-wrap gap-x-4 border-b">
      {links.map(({ id, title, to }) =>
        id === section ? (
          <span
            key={id}
            aria-current="page"
            className="inline-flex min-h-11 items-center border-b-2 border-forest text-sm font-semibold text-forest"
          >
            {title}
          </span>
        ) : (
          <Link
            key={id}
            to={to}
            className="inline-flex min-h-11 items-center text-sm font-medium text-stone-700 underline"
          >
            {title}
          </Link>
        ),
      )}
    </nav>
  )
}
