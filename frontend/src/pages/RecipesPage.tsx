import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, linkButton } from '@/components/ui/button'
import { Field, Select } from '@/components/ui/controls'
import { Input } from '@/components/ui/input'
import {
  recipeDeleteConflict,
  recipeErrorStatus,
  useDeleteRecipe,
  useFilteredRecipes,
} from '../hooks/recipes'
import type { Recipe } from '../lib/contracts'
import { useToast } from '../lib/toast'
import { mealLabels, mealTypes } from '../lib/validation'

export function RecipesPage() {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [meal, setMeal] = useState<Recipe['meal_type'] | ''>('')
  const [target, setTarget] = useState<Recipe | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const toast = useToast()
  const remove = useDeleteRecipe()
  const recipes = useFilteredRecipes({ q: query, meal_type: meal || undefined })
  const waiting = search.trim() !== query
  const refreshing = waiting || recipes.isFetching
  const blocked = recipeErrorStatus(remove.error) === 409

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setQuery(search.trim()), 200)
    return () => clearTimeout(timer)
  }, [search, waiting])

  useLayoutEffect(() => {
    if (target && !dialog.current?.open) {
      dialog.current?.showModal()
      cancelButton.current?.focus()
    }
  }, [target])

  function dismiss() {
    dialog.current?.close()
    setTarget(null)
    remove.reset()
  }

  async function confirm() {
    if (!target) return
    try {
      await remove.mutateAsync(target.id)
      dismiss()
      searchInput.current?.focus()
      toast('Rezept gelöscht.')
    } catch {
      // The dialog stays open so the user can read the error or retry.
    }
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Deine Rezepte</h1>
        <Link to="/recipes/new" className={linkButton}>
          Neues Rezept
        </Link>
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-2" role="search" aria-label="Rezepte filtern">
        <Field label="Nach Titel suchen">
          <Input
            ref={searchInput}
            type="search"
            maxLength={255}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </Field>
        <Field label="Mahlzeiten-Typ">
          <Select
            value={meal}
            onChange={(event) => {
              const value = event.target.value
              setMeal(mealTypes.find((type) => type === value) ?? '')
            }}
          >
            <option value="">Alle Mahlzeiten</option>
            {mealTypes.map((type) => (
              <option key={type} value={type}>
                {mealLabels[type]}
              </option>
            ))}
          </Select>
        </Field>
        {(search || meal) && (
          <Button
            type="button"
            variant="outline"
            className="justify-self-start"
            onClick={() => {
              setSearch('')
              setQuery('')
              setMeal('')
              searchInput.current?.focus()
            }}
          >
            Filter zurücksetzen
          </Button>
        )}
      </div>
      {refreshing && (
        <p role="status" className="mb-2 text-sm text-stone-600">
          {recipes.data ? 'Rezepte werden aktualisiert …' : 'Rezepte werden geladen …'}
        </p>
      )}
      {recipes.isError && <p role="alert">Rezepte konnten nicht geladen werden.</p>}
      {recipes.data?.length ? (
        <ul className="divide-y border-y">
          {recipes.data.map((recipe) => (
            <li className="gap-4 py-4 sm:flex sm:items-center sm:justify-between" key={recipe.id}>
              <div className="min-w-0">
                <h2 className="break-words text-lg font-bold">
                  <Link
                    to={`/recipes/${recipe.id}`}
                    className="text-forest underline underline-offset-4"
                  >
                    {recipe.title}
                  </Link>
                </h2>
                {recipe.description && (
                  <p className="mt-1 break-words text-sm text-stone-600">{recipe.description}</p>
                )}
                <p className="mt-1 text-sm text-stone-600">
                  {mealLabels[recipe.meal_type]} · {recipe.base_servings}{' '}
                  {recipe.base_servings === 1 ? 'Portion' : 'Portionen'}
                </p>
              </div>
              <div className="mt-2 flex shrink-0 flex-wrap items-center gap-2 sm:mt-0">
                <Link
                  to={`/recipes/${recipe.id}/edit`}
                  aria-label={`${recipe.title} bearbeiten`}
                  className="text-sm font-semibold text-forest underline"
                >
                  Bearbeiten
                </Link>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`${recipe.title} löschen`}
                  className="text-red-700 underline"
                  onClick={() => setTarget(recipe)}
                >
                  Löschen
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        recipes.data &&
        !refreshing && (
          <p role="status">
            {query || meal
              ? 'Keine passenden Rezepte gefunden.'
              : 'Noch keine Rezepte vorhanden. Erstelle dein erstes Rezept.'}
          </p>
        )
      )}
      <dialog
        ref={dialog}
        aria-labelledby="recipe-delete-title"
        aria-describedby="recipe-delete-description"
        className="w-[min(90vw,28rem)] rounded-2xl border bg-white p-6 shadow-lg backdrop:bg-stone-900/60"
        onCancel={(event) => {
          event.preventDefault()
          if (!remove.isPending) dismiss()
        }}
      >
        <h2 id="recipe-delete-title" className="text-xl font-bold">
          Rezept löschen?
        </h2>
        <p id="recipe-delete-description" className="mt-2">
          Möchtest du «{target?.title}» endgültig löschen?
        </p>
        {remove.isError && (
          <p className="mt-3 text-sm text-red-700" role="alert">
            {blocked ? recipeDeleteConflict : 'Das Rezept konnte nicht gelöscht werden.'}
            {blocked && (
              <Link to="/menus" className="mt-2 block font-semibold underline">
                Zu den Menüplänen
              </Link>
            )}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button
            ref={cancelButton}
            type="button"
            variant="ghost"
            onClick={dismiss}
            disabled={remove.isPending}
          >
            Abbrechen
          </Button>
          <Button
            type="button"
            className="bg-red-700 hover:bg-red-800"
            onClick={() => void confirm()}
            disabled={remove.isPending}
          >
            {remove.isPending ? 'Wird gelöscht …' : 'Rezept löschen'}
          </Button>
        </div>
      </dialog>
    </>
  )
}
