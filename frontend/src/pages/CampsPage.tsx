import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, linkButton } from '@/components/ui/button'
import { useCamps } from '../hooks/resources'
import { useDeleteCamp } from '../hooks/camp-menu'
import { campDates, people } from '../lib/format'
import { useToast } from '../lib/toast'

type DeleteAction = { campId: number; stage: 'confirm' | 'cancel' } | { stage: 'deleted' }

export function CampsPage() {
  const { data, isLoading, isError } = useCamps()
  const [deleteAction, setDeleteAction] = useState<DeleteAction | null>(null)
  const confirm = deleteAction?.stage === 'confirm' ? deleteAction.campId : null
  const deleteActionButton = useRef<HTMLButtonElement>(null)
  const newCampLink = useRef<HTMLAnchorElement>(null)
  const remove = useDeleteCamp()
  const toast = useToast()
  useLayoutEffect(() => {
    if (deleteAction?.stage === 'deleted') {
      newCampLink.current?.focus()
    } else if (deleteAction) {
      deleteActionButton.current?.focus()
    }
  }, [deleteAction])

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Deine Lager</h1>
        <Link ref={newCampLink} to="/camps/new" className={linkButton}>
          Neues Lager
        </Link>
      </div>
      {isLoading ? (
        <p role="status">Lager werden geladen …</p>
      ) : isError ? (
        <p role="alert">Lager konnten nicht geladen werden.</p>
      ) : data?.length ? (
        <ul className="divide-y border-y">
          {data.map((camp) => (
            <li key={camp.id} className="py-4">
              <h2 className="font-semibold">{camp.name}</h2>
              <p className="mt-1 text-sm text-stone-600">
                {campDates(camp)}
                {camp.location ? ` · ${camp.location}` : ''} · {people(camp.headcount)}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  className="pr-3 font-semibold text-forest underline underline-offset-4"
                  to={`/camps/${camp.id}/menu`}
                >
                  Menüplan ansehen
                </Link>
                <Link
                  className="pr-3 font-semibold text-forest underline underline-offset-4"
                  to={`/camps/${camp.id}/edit`}
                >
                  Lager bearbeiten
                </Link>
              </div>
              {confirm !== camp.id && (
                <Button
                  ref={
                    deleteAction?.stage === 'cancel' && deleteAction.campId === camp.id
                      ? deleteActionButton
                      : undefined
                  }
                  type="button"
                  variant="ghost"
                  className="mt-2 text-red-700 underline"
                  disabled={remove.isPending}
                  onClick={() => setDeleteAction({ campId: camp.id, stage: 'confirm' })}
                >
                  Lager löschen
                </Button>
              )}
              {confirm === camp.id && (
                <div
                  role="group"
                  aria-labelledby={`delete-camp-${camp.id}`}
                  className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4"
                >
                  <h3 id={`delete-camp-${camp.id}`} className="font-semibold">
                    «{camp.name}» löschen?
                  </h3>
                  <p className="mt-2 text-sm">
                    Der Menüplan mit allen Zuweisungen und die Einkaufsliste mit manuellen
                    Anpassungen werden ebenfalls endgültig gelöscht.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      ref={deleteActionButton}
                      type="button"
                      variant="outline"
                      disabled={remove.isPending}
                      onClick={() => setDeleteAction({ campId: camp.id, stage: 'cancel' })}
                    >
                      Abbrechen
                    </Button>
                    <Button
                      type="button"
                      className="bg-red-700 hover:bg-red-800"
                      disabled={remove.isPending}
                      onClick={() =>
                        remove.mutate(String(camp.id), {
                          onSuccess: () => {
                            setDeleteAction({ stage: 'deleted' })
                            toast('Lager gelöscht.')
                          },
                        })
                      }
                    >
                      {remove.isPending ? 'Wird gelöscht …' : 'Endgültig löschen'}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>Noch keine Lager vorhanden. Erstelle dein erstes Lager.</p>
      )}
    </>
  )
}
