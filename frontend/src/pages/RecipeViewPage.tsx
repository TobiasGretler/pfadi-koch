import { useId } from 'react'
import { Link, useParams } from 'react-router-dom'
import { NotebookDocument, NotebookHeader, NotebookSection } from '@/components/NotebookDocument'
import {
  allergenLabels,
  dietaryLabels,
  RecipeIngredientLine,
  RecipeTagNotice,
} from '@/components/RecipeDocument'
import { Button } from '@/components/ui/button'
import { recipeErrorStatus, useRecipe } from '../hooks/recipes'
import { mealLabels } from '../lib/validation'

const quantity = new Intl.NumberFormat('de-CH', { maximumFractionDigits: 3 })

function RecipeBadges<Value extends string>({
  title,
  values,
  labels,
  tone,
}: {
  title: string
  values?: Value[] | null
  labels: Record<Value, string>
  tone: 'dietary' | 'allergen'
}) {
  const id = useId()
  if (!values?.length) return null
  const color = tone === 'dietary' ? 'bg-forest/10 text-forest' : 'bg-amber-100 text-amber-950'

  return (
    <div
      role="group"
      aria-labelledby={id}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
    >
      <span id={id} className="font-semibold">
        {title}
      </span>
      {values.map((value) => (
        <span key={value} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${color}`}>
          {labels[value]}
        </span>
      ))}
    </div>
  )
}

export function RecipeViewPage() {
  const { id = '' } = useParams()
  const recipe = useRecipe(id)
  const data = recipe.data

  return (
    <NotebookDocument backTo="/recipes" backLabel="Rezepte">
      {recipe.isPending ? (
        <p role="status">Rezept wird geladen …</p>
      ) : recipe.isError || !data ? (
        <p role="alert">
          {recipeErrorStatus(recipe.error) === 404
            ? 'Dieses Rezept ist nicht mehr verfügbar.'
            : 'Das Rezept konnte nicht geladen werden.'}
        </p>
      ) : (
        <article>
          <NotebookHeader
            title={data.title}
            action={
              <Button asChild variant="outline">
                <Link to={`/recipes/${data.id}/edit`}>Rezept bearbeiten</Link>
              </Button>
            }
          >
            <p className="mt-2 flex flex-wrap gap-x-3 text-sm text-stone-600">
              <span>{mealLabels[data.meal_type]}</span>
              <span aria-hidden="true">·</span>
              <span>
                {data.base_servings} {data.base_servings === 1 ? 'Portion' : 'Portionen'}
              </span>
            </p>
            <div className="mt-3 space-y-2">
              <RecipeBadges
                title="Ernährungsweise"
                values={data.dietary_labels}
                labels={dietaryLabels}
                tone="dietary"
              />
              <RecipeBadges
                title="Allergene"
                values={data.allergens}
                labels={allergenLabels}
                tone="allergen"
              />
              <RecipeTagNotice />
            </div>
            {data.description && (
              <p className="mt-3 whitespace-pre-wrap break-words">{data.description}</p>
            )}
          </NotebookHeader>
          <NotebookSection id="recipe-ingredients" title="Zutaten">
            <table aria-labelledby="recipe-ingredients" className="w-full text-sm">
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
              <tbody>
                {data.ingredients.map((ingredient) => (
                  <RecipeIngredientLine as="tr" key={ingredient.id}>
                    <th scope="row" className="break-words py-2 pr-4 text-left font-normal">
                      {ingredient.name}
                    </th>
                    <td className="whitespace-nowrap py-2 text-right tabular-nums">
                      {quantity.format(Number(ingredient.amount))} {ingredient.unit}
                    </td>
                  </RecipeIngredientLine>
                ))}
              </tbody>
            </table>
          </NotebookSection>
          <NotebookSection id="recipe-instructions" title="Zubereitung">
            <p className="whitespace-pre-wrap break-words">
              {data.instructions || 'Keine Zubereitung erfasst.'}
            </p>
          </NotebookSection>
        </article>
      )}
    </NotebookDocument>
  )
}
