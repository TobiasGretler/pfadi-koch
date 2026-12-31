import { useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { z } from 'zod'
import { mealLabels, mealTypes, recipeSchema, units } from '../lib/validation'
import { useLayoutEffect, useRef, useState } from 'react'
import { useCreateRecipe } from '../hooks/resources'
import { recipeErrorStatus, useRecipe, useUpdateRecipe } from '../hooks/recipes'
import type { CatalogIngredient, Recipe, RecipeInput } from '../lib/contracts'
import { IngredientPicker } from '@/components/IngredientPicker'
import { useToast } from '../lib/toast'
import { changedFields } from '../lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, Select } from '@/components/ui/controls'

type Values = z.infer<typeof recipeSchema>
function newIngredient() {
  return { name: '', amount: '1', unit: 'g' as const, category: '' }
}
export function RecipeForm() {
  const create = useCreateRecipe()
  return <RecipeEditor save={(data) => create.mutateAsync(data)} pending={create.isPending} />
}

export function RecipeEditPage() {
  const { id = '' } = useParams()
  const recipe = useRecipe(id)
  const update = useUpdateRecipe(id)
  if (recipe.data) {
    return (
      <RecipeEditor
        key={recipe.data.id}
        recipe={recipe.data}
        save={(data, dirty) => update.mutateAsync(changedFields(data, dirty))}
        pending={update.isPending}
      />
    )
  }
  if (recipe.isPending) return <p role="status">Rezept wird geladen …</p>
  return (
    <>
      <p role="alert">
        {recipeErrorStatus(recipe.error) === 404
          ? 'Dieses Rezept ist nicht mehr verfügbar.'
          : 'Das Rezept konnte nicht geladen werden.'}
      </p>
      <Link to="/recipes" className="mt-3 inline-block text-sm font-semibold text-forest underline">
        ← Rezepte
      </Link>
    </>
  )
}

function RecipeEditor({
  recipe,
  save,
  pending,
}: {
  recipe?: Recipe
  save: (data: RecipeInput, dirty: Partial<Record<keyof RecipeInput, unknown>>) => Promise<unknown>
  pending: boolean
}) {
  const [names, setNames] = useState<Record<number, string>>(() =>
    Object.fromEntries(recipe?.ingredients.map((item) => [item.ingredient_id, item.name]) ?? []),
  )
  const {
    register,
    control,
    getValues,
    getFieldState,
    setFocus,
    handleSubmit,
    formState: { errors, dirtyFields },
  } = useForm<Values>({
    resolver: zodResolver(recipeSchema),
    defaultValues: {
      title: recipe?.title ?? '',
      description: recipe?.description ?? '',
      instructions: recipe?.instructions ?? '',
      base_servings: recipe?.base_servings ?? 10,
      meal_type: recipe?.meal_type ?? 'lunch',
      allergens: recipe?.allergens ?? [],
      dietary_labels: recipe?.dietary_labels ?? [],
      ingredients: recipe
        ? recipe.ingredients.map(({ ingredient_id, amount, unit }) => ({
            ingredient_id,
            amount,
            unit,
          }))
        : [newIngredient()],
    },
  })
  const { fields, append, remove, update } = useFieldArray({ control, name: 'ingredients' })
  // Updating a field array row remounts its controls, including the focused picker.
  const focusAfterUpdate = useRef<
    `ingredients.${number}.amount` | `ingredients.${number}.name` | null
  >(null)
  useLayoutEffect(() => {
    if (focusAfterUpdate.current) {
      setFocus(focusAfterUpdate.current)
      focusAfterUpdate.current = null
    }
  }, [fields, setFocus])
  const toast = useToast()
  const navigate = useNavigate()
  function selectIngredient(index: number, selected: CatalogIngredient | null) {
    if (selected) setNames((current) => ({ ...current, [selected.id]: selected.name }))
    focusAfterUpdate.current = selected
      ? `ingredients.${index}.amount`
      : `ingredients.${index}.name`
    const amount = getValues(`ingredients.${index}.amount`)
    update(
      index,
      selected
        ? { ingredient_id: selected.id, amount, unit: selected.unit_default }
        : { ...newIngredient(), amount },
    )
  }
  const ingredientError = errors.ingredients?.root?.message ?? errors.ingredients?.message
  async function submit(values: Values) {
    try {
      await save(
        {
          ...values,
          description: values.description || null,
          instructions: values.instructions || null,
        },
        dirtyFields,
      )
      toast(
        recipe
          ? 'Rezept gespeichert. Betroffene Einkaufslisten sind jetzt veraltet.'
          : 'Rezept erstellt.',
      )
      navigate('/recipes')
    } catch {
      /* Global API notification. */
    }
  }
  return (
    <div className="max-w-3xl">
      <Link to="/recipes" className="text-sm font-semibold text-forest underline">
        ← Rezepte
      </Link>
      <h1 className="mb-6 mt-4 text-3xl font-bold">
        {recipe ? 'Rezept bearbeiten' : 'Neues Rezept'}
      </h1>
      <form
        onSubmit={handleSubmit(submit)}
        noValidate
        className="space-y-6 rounded-2xl border bg-white p-6 shadow-sm"
      >
        <Field label="Titel" error={errors.title?.message}>
          <Input {...register('title')} />
        </Field>
        <Field label="Beschreibung (optional)" error={errors.description?.message}>
          <Textarea rows={2} {...register('description')} />
        </Field>
        <Field label="Zubereitung (optional)" error={errors.instructions?.message}>
          <Textarea rows={4} {...register('instructions')} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Grundportionen" error={errors.base_servings?.message}>
            <Input type="number" min="1" step="1" {...register('base_servings')} />
          </Field>
          <Field label="Mahlzeit" error={errors.meal_type?.message}>
            <Select {...register('meal_type')}>
              {mealTypes.map((m) => (
                <option value={m} key={m}>
                  {mealLabels[m]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <fieldset>
          <legend className="font-semibold">Zutaten</legend>
          <p className="mt-1 text-sm text-stone-500">
            Zutaten werden einzeln erfasst und nicht anhand ähnlicher Namen zusammengeführt.
          </p>
          <div className="mt-3 space-y-4">
            {fields.map((field, i) => (
              <div key={field.id} className="rounded-xl border bg-stone-50 p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <IngredientPicker
                    selected={
                      'ingredient_id' in field
                        ? { id: field.ingredient_id, name: names[field.ingredient_id] }
                        : null
                    }
                    onSelect={(item) => selectIngredient(i, item)}
                  />
                  {!('ingredient_id' in field) && (
                    <>
                      <Field
                        label="Name"
                        error={getFieldState(`ingredients.${i}.name`).error?.message}
                      >
                        <Input {...register(`ingredients.${i}.name`)} />
                      </Field>
                      <Field
                        label="Kategorie"
                        error={getFieldState(`ingredients.${i}.category`).error?.message}
                      >
                        <Input
                          placeholder="z. B. Gemüse"
                          {...register(`ingredients.${i}.category`)}
                        />
                      </Field>
                    </>
                  )}
                  <Field label="Menge" error={errors.ingredients?.[i]?.amount?.message}>
                    <Input inputMode="decimal" {...register(`ingredients.${i}.amount`)} />
                  </Field>
                  <Field label="Einheit" error={errors.ingredients?.[i]?.unit?.message}>
                    <Select {...register(`ingredients.${i}.unit`)}>
                      {units.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Button
                  variant="ghost"
                  type="button"
                  className="mt-3 text-sm font-semibold text-red-700 underline"
                  onClick={() => remove(i)}
                >
                  Zutat entfernen
                </Button>
              </div>
            ))}
          </div>
          {ingredientError && (
            <p className="mt-2 text-sm text-red-700" role="alert">
              {ingredientError}
            </p>
          )}
          <Button
            variant="ghost"
            type="button"
            className="mt-3 font-semibold text-forest underline"
            onClick={() => append(newIngredient())}
          >
            + Zutat hinzufügen
          </Button>
        </fieldset>
        <fieldset>
          <legend className="font-semibold">Allergene</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {(
              [
                ['gluten', 'Gluten'],
                ['lactose', 'Laktose'],
                ['nuts', 'Nüsse'],
                ['egg', 'Ei'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="text-sm">
                <input type="checkbox" value={value} {...register('allergens')} /> {label}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="font-semibold">Ernährungsweise</legend>
          <div className="mt-2 flex gap-4">
            {(
              [
                ['vegan', 'Vegan'],
                ['vegetarian', 'Vegetarisch'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="text-sm">
                <input type="checkbox" value={value} {...register('dietary_labels')} /> {label}
              </label>
            ))}
          </div>
          <p className="mt-3 text-sm text-stone-600">
            Angaben werden manuell gepflegt. Fehlende Markierungen garantieren keine
            Allergensicherheit.
          </p>
        </fieldset>
        <Button disabled={pending}>
          {pending ? 'Wird gespeichert …' : recipe ? 'Änderungen speichern' : 'Rezept erstellen'}
        </Button>
      </form>
    </div>
  )
}
