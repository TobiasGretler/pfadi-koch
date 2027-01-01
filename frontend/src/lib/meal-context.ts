import { mealTypes } from './validation'

export type MealContext = {
  campId: string
  day: number
  mealType: (typeof mealTypes)[number]
}

export function readMealContext(
  params: URLSearchParams,
  campId = params.get('camp') ?? '',
): MealContext | null {
  const rawDay = params.get('day') ?? ''
  const day = Number(rawDay)
  const mealType = mealTypes.find((type) => type === params.get('meal'))
  if (
    !/^[1-9]\d*$/.test(campId) ||
    !/^[1-9]\d*$/.test(rawDay) ||
    !Number.isSafeInteger(day) ||
    !mealType
  )
    return null
  return { campId, day, mealType }
}

export function mealContextSearch({ campId, day, mealType }: MealContext) {
  return `?${new URLSearchParams({ camp: campId, day: String(day), meal: mealType })}`
}

export function campMenuHref({ campId, day, mealType }: MealContext, recipeId?: number) {
  const params = new URLSearchParams({ day: String(day), meal: mealType })
  if (recipeId !== undefined) params.set('recipe', String(recipeId))
  return `/camps/${campId}/menu?${params}`
}
