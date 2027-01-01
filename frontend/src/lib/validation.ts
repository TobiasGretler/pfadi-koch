import { z } from 'zod'

export const minimumPasswordLength = 8

export const loginSchema = z.object({
  email: z.string().trim().email('Bitte eine gültige E-Mail-Adresse eingeben.'),
  password: z
    .string()
    .min(
      minimumPasswordLength,
      `Das Passwort muss mindestens ${minimumPasswordLength} Zeichen enthalten.`,
    ),
})
export const registerSchema = loginSchema
  .extend({ confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    message: 'Die Passwörter stimmen nicht überein.',
  })
const text = z
  .string()
  .trim()
  .refine((value) => !value.includes('\0'), 'Ungültiges Zeichen.')
const shortText = text.pipe(z.string().max(255, 'Maximal 255 Zeichen eingeben.'))
const name = shortText.pipe(z.string().min(1, 'Dieses Feld ist erforderlich.'))
const positiveInteger = z
  .number()
  .int('Bitte eine ganze Zahl eingeben.')
  .positive('Bitte eine positive Anzahl eingeben.')
  .max(2147483647, 'Maximal 2147483647 eingeben.')
const count = z.coerce.number().pipe(positiveInteger)
const date = z
  .string()
  .date('Bitte ein gültiges Datum eingeben.')
  .refine((value) => !value.startsWith('0000'), 'Ungültiges Jahr.')
export const campSchema = z
  .object({ name, location: shortText, start_date: date, end_date: date, headcount: count })
  .refine((v) => v.end_date >= v.start_date, {
    path: ['end_date'],
    message: 'Das Enddatum darf nicht vor dem Startdatum liegen.',
  })
export const units = [
  'g',
  'kg',
  'ml',
  'dl',
  'l',
  'EL',
  'TL',
  'Stk',
  'Dose',
  'Bund',
  'Prise',
  'Pkg',
] as const
export const mealTypes = ['breakfast', 'snack_am', 'lunch', 'snack_pm', 'dinner'] as const
export const mealLabels: Record<(typeof mealTypes)[number], string> = {
  breakfast: 'Frühstück',
  snack_am: 'Znüni',
  lunch: 'Mittagessen',
  snack_pm: 'Zvieri',
  dinner: 'Abendessen',
}
const amount = z
  .string()
  .trim()
  .regex(/^\d{1,7}(?:[.,]\d{1,3})?$/, 'Bis zu sieben Stellen und drei Nachkommastellen eingeben.')
  .regex(/[1-9]/, 'Bitte eine positive Menge eingeben.')
  .transform((value) => value.replace(',', '.'))
const quantity = z.object({ amount, unit: z.enum(units) })
const ingredient = z.union([
  quantity
    .extend({
      name,
      category: text.pipe(z.string().max(100, 'Maximal 100 Zeichen eingeben.')).optional(),
    })
    .strict(),
  quantity.extend({ ingredient_id: positiveInteger }).strict(),
])
const ingredients = z
  .array(ingredient)
  .min(1, 'Mindestens eine Zutat hinzufügen.')
  .superRefine((items, ctx) => {
    const seen = new Set<string>()
    items.forEach((item, index) => {
      const key =
        'ingredient_id' in item ? `id:${item.ingredient_id}:${item.unit}` : `name:${item.name}`
      if (seen.has(key))
        ctx.addIssue({
          code: 'custom',
          path: [index, 'ingredient_id' in item ? 'unit' : 'name'],
          message:
            'ingredient_id' in item
              ? 'Eine Zutat darf pro Einheit nur einmal vorkommen.'
              : 'Dieser Name ist bereits vergeben. Erfasse eine neue Zutat nur einmal.',
        })
      seen.add(key)
    })
  })
export const recipeSchema = z.object({
  title: name,
  description: text,
  instructions: text,
  base_servings: count,
  meal_type: z.enum(mealTypes),
  allergens: z.array(z.enum(['gluten', 'lactose', 'nuts', 'egg'])),
  dietary_labels: z.array(z.enum(['vegan', 'vegetarian'])),
  ingredients,
})
