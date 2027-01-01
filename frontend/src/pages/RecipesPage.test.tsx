// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import type { Recipe } from '../lib/contracts'
import { RecipeEditPage, RecipeForm } from './RecipeForm'
import { RecipesPage } from './RecipesPage'
import { RecipeViewPage } from './RecipeViewPage'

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

function open(
  path: string,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/recipes" element={<RecipesPage />} />
          <Route path="/recipes/new" element={<RecipeForm />} />
          <Route path="/recipes/:id" element={<RecipeViewPage />} />
          <Route path="/recipes/:id/edit" element={<RecipeEditPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

it('puts tags before ingredients and preparation when creating a recipe', () => {
  open('/recipes/new')
  const editor = within(screen.getByRole('form', { name: 'Neues Rezept' }))
  expect(editor.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
    'Neues Rezept',
    'Grundlagen',
    'Zutaten',
    'Zubereitung',
  ])
  const basics = within(editor.getByRole('region', { name: 'Grundlagen' }))
  expect(basics.getByRole('checkbox', { name: 'Vegetarisch' })).toBeInTheDocument()
  expect(basics.getByRole('checkbox', { name: 'Laktose' })).toBeInTheDocument()
  expect(
    within(editor.getByRole('region', { name: 'Zubereitung' })).getByLabelText(
      'Zubereitung (optional)',
    ),
  ).toBeInTheDocument()
})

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
  expect(api.patch).toHaveBeenCalledWith(
    '/recipes/3',
    {
      title: 'Suppe',
      description: null,
      ingredients: [{ ingredient_id: 7, amount: '0.250', unit: 'l' }],
    },
    { params: { expected_updated_at: recipe.updated_at } },
  )
  expect(toast).toHaveBeenCalledWith(expect.stringContaining('veraltet'))
})

it('keeps a stale draft and its original version until the user explicitly reloads', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const current = {
    ...recipe,
    title: 'Hafermilchsuppe',
    ingredients: recipe.ingredients.slice(1),
    updated_at: '2026-01-01T10:10:00.123456Z',
  }
  api.get.mockResolvedValue({ data: recipe })
  api.patch.mockRejectedValueOnce({
    isAxiosError: true,
    response: {
      status: 409,
      data: {
        detail: {
          code: 'recipe_changed',
          message: 'Dieses Rezept wurde seit dem Öffnen geändert.',
        },
      },
    },
  })
  const user = open('/recipes/3/edit', client)
  const title = await screen.findByLabelText('Titel')
  await user.clear(title)
  await user.type(title, 'Mein Entwurf')
  await user.clear(screen.getAllByLabelText('Menge')[0])
  await user.type(screen.getAllByLabelText('Menge')[0], '0.5')

  api.get.mockResolvedValue({ data: current })
  await act(async () => {
    await client.invalidateQueries()
  })
  await user.click(screen.getByRole('button', { name: 'Änderungen speichern' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('seit dem Öffnen geändert')
  expect(api.patch).toHaveBeenCalledWith(
    '/recipes/3',
    expect.objectContaining({
      title: 'Mein Entwurf',
      ingredients: expect.arrayContaining([expect.objectContaining({ ingredient_id: 7 })]),
    }),
    { params: { expected_updated_at: recipe.updated_at } },
  )
  expect(screen.getByDisplayValue('Mein Entwurf')).toBeTruthy()
  expect(screen.getByDisplayValue('Milch')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Änderungen speichern' })).toBeDisabled()

  api.get.mockRejectedValueOnce(new Error('offline'))
  await user.click(screen.getByRole('button', { name: 'Änderungen verwerfen und neu laden' }))
  expect(await screen.findByText(/Eingaben bleiben erhalten/)).toBeTruthy()
  expect(screen.getByDisplayValue('Mein Entwurf')).toBeTruthy()

  await user.click(screen.getByRole('button', { name: 'Änderungen verwerfen und neu laden' }))
  const reloadedTitle = await screen.findByDisplayValue('Hafermilchsuppe')
  expect(reloadedTitle).toHaveFocus()
  expect(screen.queryByDisplayValue('Milch')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()

  api.patch.mockResolvedValueOnce({ data: current })
  api.get.mockImplementation(async (path: string) => ({
    data: path === '/recipes' ? [current] : current,
  }))
  await user.type(reloadedTitle, ' ohne Zucker')
  await user.click(screen.getByRole('button', { name: 'Änderungen speichern' }))
  await screen.findByRole('heading', { name: 'Hafermilchsuppe' })
  expect(api.patch).toHaveBeenLastCalledWith(
    '/recipes/3',
    { title: 'Hafermilchsuppe ohne Zucker' },
    { params: { expected_updated_at: current.updated_at } },
  )
})

it('opens a read-only recipe from its title with portions, quantities and manual tags', async () => {
  api.get.mockImplementation(async (path: string) => ({
    data: path === '/recipes' ? [recipe] : recipe,
  }))
  const user = open('/recipes')
  await user.click(await screen.findByRole('link', { name: 'Milchsuppe' }))
  const title = await screen.findByRole('heading', { level: 1, name: 'Milchsuppe' })
  const header = within(title.closest('header')!)
  expect(header.getByText('4 Portionen')).toBeInTheDocument()
  expect(screen.getByText('Erwärmen')).toBeTruthy()
  const ingredients = screen.getByRole('table', { name: 'Zutaten' })
  const milk = within(ingredients).getByRole('row', { name: /Milch 0\.25 l/ })
  expect(within(milk).getByRole('cell', { name: '0.25 l' })).toBeTruthy()
  expect(
    within(header.getByRole('group', { name: 'Allergene' })).getByText('Laktose'),
  ).toBeInTheDocument()
  expect(
    within(header.getByRole('group', { name: 'Ernährungsweise' })).getByText('Vegetarisch'),
  ).toBeInTheDocument()
  expect(header.getByText(/garantieren keine Allergensicherheit/)).toBeInTheDocument()
  expect(
    screen.queryByRole('heading', { name: 'Manuelle Kennzeichnungen' }),
  ).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Rezept bearbeiten' }).getAttribute('href')).toBe(
    '/recipes/3/edit',
  )
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('warns that missing tags do not imply allergen safety even with no tags', async () => {
  api.get.mockResolvedValue({ data: { ...recipe, allergens: [], dietary_labels: [] } })
  open('/recipes/3')
  expect(await screen.findByText(/garantieren keine Allergensicherheit/)).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Allergene' })).not.toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Ernährungsweise' })).not.toBeInTheDocument()
})

it('does not show details for a recipe outside the current owner', async () => {
  api.get.mockRejectedValueOnce({ isAxiosError: true, response: { status: 404 } })
  open('/recipes/4')
  expect(await screen.findByRole('alert')).toHaveTextContent('nicht mehr verfügbar')
  expect(screen.queryByRole('link', { name: 'Rezept bearbeiten' })).toBeNull()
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
