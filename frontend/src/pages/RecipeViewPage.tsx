import { Link, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { recipeErrorStatus, useRecipe } from '../hooks/recipes'
import type { Recipe } from '../lib/contracts'
import { mealLabels } from '../lib/validation'

const allergens: Record<NonNullable<Recipe['allergens']>[number], string> = {
  gluten: 'Gluten',
  lactose: 'Laktose',
  nuts: 'Nüsse',
  egg: 'Ei',
}
const dietaryLabels: Record<NonNullable<Recipe['dietary_labels']>[number], string> = {
  vegan: 'Vegan',
  vegetarian: 'Vegetarisch',
}
const quantity = new Intl.NumberFormat('de-CH', { maximumFractionDigits: 3 })

export function RecipeViewPage() {
  const { id = '' } = useParams()
  const recipe = useRecipe(id)
  const data = recipe.data

  return (
    <div className="max-w-3xl">
      <Link to="/recipes" className="text-sm font-semibold text-forest underline">
        ← Rezepte
      </Link>
      {recipe.isPending ? (
        <p className="mt-4" role="status">
          Rezept wird geladen …
        </p>
      ) : recipe.isError || !data ? (
        <p className="mt-4" role="alert">
          {recipeErrorStatus(recipe.error) === 404
            ? 'Dieses Rezept ist nicht mehr verfügbar.'
            : 'Das Rezept konnte nicht geladen werden.'}
        </p>
      ) : (
        <article className="mt-4 space-y-6">
          <header>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h1 className="min-w-0 break-words text-3xl font-bold">{data.title}</h1>
              <Button asChild variant="outline">
                <Link to={`/recipes/${data.id}/edit`}>Rezept bearbeiten</Link>
              </Button>
            </div>
            <p className="mt-2 flex flex-wrap gap-x-3 text-sm text-stone-600">
              <span>{mealLabels[data.meal_type]}</span>
              <span aria-hidden="true">·</span>
              <span>
                {data.base_servings} {data.base_servings === 1 ? 'Portion' : 'Portionen'}
              </span>
            </p>
            {data.description && (
              <p className="mt-3 whitespace-pre-wrap break-words">{data.description}</p>
            )}
          </header>
          <section aria-labelledby="recipe-ingredients">
            <h2 className="text-xl font-bold" id="recipe-ingredients">
              Zutaten
            </h2>
            <table aria-labelledby="recipe-ingredients" className="mt-3 w-full text-sm">
              <thead className="border-b text-stone-600">
                <tr>
                  <th scope="col" className="py-2 text-left font-semibold">
                    Zutat
                  </th>
                  <th scope="col" className="py-2 text-right font-semibold">
                    Menge
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y border-b">
                {data.ingredients.map((ingredient) => (
                  <tr key={ingredient.id}>
                    <th scope="row" className="break-words py-2 pr-4 text-left font-normal">
                      {ingredient.name}
                    </th>
                    <td className="whitespace-nowrap py-2 text-right tabular-nums">
                      {quantity.format(Number(ingredient.amount))} {ingredient.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section aria-labelledby="recipe-instructions">
            <h2 className="text-xl font-bold" id="recipe-instructions">
              Zubereitung
            </h2>
            <p className="mt-2 whitespace-pre-wrap break-words">
              {data.instructions || 'Keine Zubereitung erfasst.'}
            </p>
          </section>
          <section aria-labelledby="recipe-labels">
            <h2 className="text-xl font-bold" id="recipe-labels">
              Manuelle Kennzeichnungen
            </h2>
            <dl className="mt-3 divide-y border-y text-sm">
              <div className="grid gap-x-4 gap-y-1 py-2 sm:grid-cols-[10rem_1fr]">
                <dt className="font-semibold">Allergene</dt>
                <dd>
                  {data.allergens?.map((label) => allergens[label]).join(', ') || 'Keine Angabe'}
                </dd>
              </div>
              <div className="grid gap-x-4 gap-y-1 py-2 sm:grid-cols-[10rem_1fr]">
                <dt className="font-semibold">Ernährungsweise</dt>
                <dd>
                  {data.dietary_labels?.map((label) => dietaryLabels[label]).join(', ') ||
                    'Keine Angabe'}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-stone-600">
              Angaben werden manuell gepflegt. Fehlende Markierungen garantieren keine
              Allergensicherheit.
            </p>
          </section>
        </article>
      )}
    </div>
  )
}
