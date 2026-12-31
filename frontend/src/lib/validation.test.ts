import { describe, expect, it } from 'vitest'
import { campSchema, loginSchema, recipeSchema, registerSchema } from './validation'

describe('form validation', () => {
  it('rejects invalid credentials and mismatched confirmation', () => {
    expect(loginSchema.safeParse({ email: 'invalid', password: 'short' }).success).toBe(false)
    expect(
      registerSchema.safeParse({
        email: 'test@example.org',
        password: 'abcdefgh',
        confirm: 'different',
      }).success,
    ).toBe(false)
  })
  const camp = {
    name: 'Lager',
    location: '',
    start_date: '2026-07-01',
    end_date: '2026-07-02',
    headcount: 1,
  }
  const ingredient = { name: 'Rüebli', amount: '1', unit: 'g' }
  const recipe = {
    title: 'Suppe',
    description: '',
    instructions: '',
    base_servings: 10,
    meal_type: 'lunch',
    allergens: [],
    dietary_labels: [],
    ingredients: [ingredient],
  }

  it.each([
    { name: '   ' },
    { name: 'a'.repeat(256) },
    { location: 'x'.repeat(256) },
    { end_date: '2026-06-30' },
    { start_date: '2026-02-30' },
  ])('rejects invalid camp details: %o', (invalid) => {
    expect(campSchema.safeParse({ ...camp, ...invalid }).success).toBe(false)
  })

  it.each([0, -1, 1.5, 2147483648])('rejects invalid counts and catalogue IDs: %s', (value) => {
    expect(campSchema.safeParse({ ...camp, headcount: value }).success).toBe(false)
    expect(recipeSchema.safeParse({ ...recipe, base_servings: value }).success).toBe(false)
    expect(
      recipeSchema.safeParse({
        ...recipe,
        ingredients: [{ ingredient_id: value, amount: '1', unit: 'g' }],
      }).success,
    ).toBe(false)
  })

  it('trims names and categories before applying length limits', () => {
    const name = 'a'.repeat(255)
    const category = 'b'.repeat(100)
    expect(
      campSchema.parse({
        ...camp,
        name: ` ${name} `,
        location: ` ${name} `,
        headcount: '2147483647',
      }),
    ).toMatchObject({ name, location: name, headcount: 2147483647 })
    expect(
      recipeSchema.parse({
        ...recipe,
        title: ` ${name} `,
        ingredients: [{ ...ingredient, name: ` ${name} `, category: ` ${category} ` }],
      }),
    ).toMatchObject({ title: name, ingredients: [{ name, category }] })
    expect(recipeSchema.safeParse({ ...recipe, title: `${name}x` }).success).toBe(false)
  })

  it.each([
    '',
    '0',
    '0.000',
    '-2',
    '0.0001',
    '1.0001',
    '1.0000000000000001',
    '10000000',
    '1e-2',
    '1,2.3',
  ])('rejects invalid decimal input %j', (amount) => {
    expect(
      recipeSchema.safeParse({ ...recipe, ingredients: [{ ...ingredient, amount }] }).success,
    ).toBe(false)
  })

  it.each([
    ['0,001', '0.001'],
    ['9999999.999', '9999999.999'],
    [' 1.230 ', '1.230'],
  ])('keeps decimal precision for %s', (amount, expected) => {
    const result = recipeSchema.parse({ ...recipe, ingredients: [{ ...ingredient, amount }] })
    expect(result.ingredients[0].amount).toBe(expected)
  })

  it('requires a nonempty list of valid ingredients and supported units', () => {
    expect(recipeSchema.safeParse({ ...recipe, ingredients: [] }).success).toBe(false)
    for (const invalid of [
      { name: '' },
      { name: 'x'.repeat(256) },
      { category: 'x'.repeat(101) },
      { unit: 'unknown' },
    ]) {
      expect(
        recipeSchema.safeParse({ ...recipe, ingredients: [{ ...ingredient, ...invalid }] }).success,
      ).toBe(false)
    }
  })

  it('rejects exact duplicates but accepts similar names and distinct units for one catalogue ID', () => {
    const existing = { ingredient_id: 12, amount: '1.5', unit: 'kg' }
    expect(
      recipeSchema.safeParse({
        ...recipe,
        ingredients: [ingredient, { ...ingredient, name: ' Rüebli ' }],
      }).success,
    ).toBe(false)
    const duplicate = recipeSchema.safeParse({
      ...recipe,
      ingredients: [ingredient, { ...ingredient, name: ' Rüebli ', unit: 'kg' }],
    })
    expect(duplicate.success).toBe(false)
    if (!duplicate.success)
      expect(duplicate.error.issues[0].path).toEqual(['ingredients', 1, 'name'])
    expect(recipeSchema.safeParse({ ...recipe, ingredients: [existing, existing] }).success).toBe(
      false,
    )
    expect(
      recipeSchema.safeParse({
        ...recipe,
        ingredients: [
          ingredient,
          { ...ingredient, name: 'Rüebli klein' },
          existing,
          { ...existing, unit: 'g' },
        ],
      }).success,
    ).toBe(true)
  })
})
