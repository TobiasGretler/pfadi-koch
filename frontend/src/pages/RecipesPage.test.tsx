// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import type { Recipe } from '../lib/contracts'
import { RecipeEditPage } from './RecipeForm'
import { RecipesPage } from './RecipesPage'

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  toast: vi.fn(),
}))
vi.mock('../lib/api', () => ({ api }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'owner' } } }) }))
vi.mock('../lib/toast', () => ({ useToast: () => toast }))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

const recipe: Recipe = {
  id: 3,
  user_id: 'owner',
  title: 'Milchsuppe',
  description: 'Wärmend',
  instructions: 'Erwärmen',
  base_servings: 4,
  meal_type: 'dinner',
  allergens: ['lactose'],
  dietary_labels: ['vegetarian'],
  ingredients: [
    {
      id: 22,
      ingredient_id: 7,
      name: 'Milch',
      category: 'Milchprodukte',
      amount: '0.250',
      unit: 'l',
    },
    { id: 23, ingredient_id: 8, name: 'Hafermilch', category: null, amount: '5.000', unit: 'ml' },
  ],
  created_at: '2026-01-01T10:00:00Z',
  updated_at: '2026-01-01T10:00:00Z',
}

function open(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/recipes" element={<RecipesPage />} />
          <Route path="/recipes/:id/edit" element={<RecipeEditPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

it('replaces recipe ingredients by catalogue ID and preserves the other saved fields', async () => {
  const updated = { ...recipe, title: 'Suppe', description: null }
  api.get.mockImplementation(async (path: string) => ({
    data: path === '/recipes' ? [updated] : recipe,
  }))
  api.patch.mockResolvedValue({ data: updated })
  const user = open('/recipes/3/edit')
  expect(await screen.findByDisplayValue('Milch')).toBeTruthy()
  expect(screen.getByDisplayValue('Hafermilch')).toBeTruthy()
  await user.clear(screen.getByLabelText('Titel'))
  await user.click(screen.getByRole('button', { name: 'Änderungen speichern' }))
  expect(await screen.findByText('Dieses Feld ist erforderlich.')).toBeTruthy()
  expect(api.patch).not.toHaveBeenCalled()
  await user.type(screen.getByLabelText(/Titel/), 'Suppe')
  await user.clear(screen.getByLabelText('Beschreibung (optional)'))
  await user.click(screen.getAllByRole('button', { name: 'Zutat entfernen' })[1])
  await user.click(screen.getByRole('button', { name: 'Änderungen speichern' }))
  await screen.findByRole('heading', { name: 'Suppe' })
  expect(api.patch).toHaveBeenCalledWith('/recipes/3', {
    title: 'Suppe',
    description: null,
    ingredients: [{ ingredient_id: 7, amount: '0.250', unit: 'l' }],
  })
  expect(toast).toHaveBeenCalledWith(expect.stringContaining('veraltet'))
})

it('combines title search and meal filtering', async () => {
  const breakfast = { ...recipe, id: 4, title: 'Brot', meal_type: 'breakfast' }
  api.get.mockImplementation(async (_path, { params }) => ({
    data: [recipe, breakfast].filter(
      (item) =>
        (!params.q || item.title.toLowerCase().includes(params.q)) &&
        (!params.meal_type || item.meal_type === params.meal_type),
    ),
  }))
  const user = open('/recipes')
  await screen.findByRole('heading', { name: 'Brot' })
  await user.type(screen.getByLabelText('Nach Titel suchen'), 'suppe')
  await user.selectOptions(screen.getByLabelText('Mahlzeiten-Typ'), 'breakfast')
  await screen.findByText('Keine passenden Rezepte gefunden.')
  await user.selectOptions(screen.getByLabelText('Mahlzeiten-Typ'), 'dinner')
  await screen.findByRole('heading', { name: 'Milchsuppe' })
  expect(screen.queryByRole('heading', { name: 'Brot' })).toBeNull()
})

it('requires confirmation and directs the user to menu plans when deletion is blocked', async () => {
  const dialog = HTMLDialogElement.prototype
  const methods = ['showModal', 'close'] as const
  const originals = methods.map((method) => Object.getOwnPropertyDescriptor(dialog, method))
  methods.forEach((method) =>
    Object.defineProperty(dialog, method, {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = method === 'showModal'
      },
    }),
  )
  try {
    api.get.mockResolvedValue({ data: [recipe] })
    api.delete.mockRejectedValueOnce({ isAxiosError: true, response: { status: 409 } })
    const user = open('/recipes')
    const remove = await screen.findByRole('button', { name: 'Milchsuppe löschen' })
    await user.click(remove)
    const confirmation = screen.getByRole('dialog', { name: 'Rezept löschen?' })
    await user.click(within(confirmation).getByRole('button', { name: 'Abbrechen' }))
    expect(api.delete).not.toHaveBeenCalled()
    await user.click(remove)
    await user.click(within(confirmation).getByRole('button', { name: 'Rezept löschen' }))
    const menu = await within(confirmation).findByRole('link', { name: 'Zu den Menüplänen' })
    expect(menu.getAttribute('href')).toBe('/menus')
    api.get.mockResolvedValue({ data: [] })
    api.delete.mockResolvedValueOnce({})
    await user.click(within(confirmation).getByRole('button', { name: 'Rezept löschen' }))
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Milchsuppe' })).toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  } finally {
    methods.forEach((method, index) => {
      const descriptor = originals[index]
      if (descriptor) Object.defineProperty(dialog, method, descriptor)
      else Reflect.deleteProperty(dialog, method)
    })
  }
})
