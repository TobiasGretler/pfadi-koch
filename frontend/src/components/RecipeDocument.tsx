import type { ReactNode } from 'react'
import type { Recipe } from '@/lib/contracts'

export const allergenLabels: Record<NonNullable<Recipe['allergens']>[number], string> = {
  gluten: 'Gluten',
  lactose: 'Laktose',
  nuts: 'Nüsse',
  egg: 'Ei',
}

export const dietaryLabels: Record<NonNullable<Recipe['dietary_labels']>[number], string> = {
  vegan: 'Vegan',
  vegetarian: 'Vegetarisch',
}

export function RecipeTagNotice() {
  return (
    <p className="text-sm text-stone-600">
      Manuelle Angaben. Fehlende Markierungen garantieren keine Allergensicherheit.
    </p>
  )
}

export function RecipeIngredientLine({
  as: Line,
  children,
}: {
  as: 'tr' | 'li'
  children: ReactNode
}) {
  return <Line className="border-b">{children}</Line>
}
