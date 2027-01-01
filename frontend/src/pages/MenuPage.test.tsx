// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { UnsavedChangesProvider } from '@/hooks/unsaved-changes'
import type { components } from '../types/api'
import { MenuPage } from './MenuPage'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../lib/api', () => ({ api }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'owner' } } }) }))
vi.mock('../lib/toast', () => ({ useToast: () => vi.fn() }))

const dialogMethods = ['showModal', 'close'] as const
const dialogPrototype = HTMLDialogElement.prototype
const originalDialogMethods = dialogMethods.map((method) =>
  Object.getOwnPropertyDescriptor(dialogPrototype, method),
)
beforeAll(() => {
  for (const method of dialogMethods) {
    Object.defineProperty(dialogPrototype, method, {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = method === 'showModal'
      },
    })
  }
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})
afterAll(() => {
  dialogMethods.forEach((method, index) => {
    const original = originalDialogMethods[index]
    if (original) Object.defineProperty(dialogPrototype, method, original)
    else Reflect.deleteProperty(dialogPrototype, method)
  })
})

const camp = {
  id: 9,
  name: 'Pfila',
  start_date: '2027-03-27',
  end_date: '2027-03-29',
  headcount: 24,
}
const entry: components['schemas']['MenuEntryResponse'] = {
  id: 11,
  day: 2,
  meal_type: 'breakfast',
  recipe_id: 7,
  recipe_title: 'Pasta',
  headcount: 18,
}
const revision1 = '2027-03-20T09:00:00.123456Z'
const revision2 = '2027-03-20T09:10:00.123456Z'
const revision3 = '2027-03-20T09:20:00.123456Z'
const menu = { id: 5, name: 'Menüplan Pfila', updated_at: revision1, entries: [] }
const recipes = [
  { id: 1, title: 'Porridge', meal_type: 'breakfast' },
  { id: 7, title: 'Pasta', meal_type: 'dinner' },
]

function open(initialEntries = ['/camps/9/menu']) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/camps/:id/menu',
        element: (
          <UnsavedChangesProvider>
            <MenuPage />
          </UnsavedChangesProvider>
        ),
      },
      { path: '/camps', element: <h1>Deine Lager</h1> },
    ],
    { initialEntries },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), router }
}

it('creates a plan only on request, opens the first slot and still shows all inclusive dates across DST', async () => {
  const eightDayCamp = { ...camp, end_date: '2027-04-03' }
  api.get.mockImplementation(async (path: string) => ({
    data: path === '/recipes' ? [] : { camp: eightDayCamp, menu_plan: null },
  }))
  api.post.mockResolvedValue({ data: { camp: eightDayCamp, menu_plan: menu } })
  const { user } = open()
  const start = await screen.findByRole('button', { name: 'Erste Mahlzeit planen' })
  expect(api.post).not.toHaveBeenCalled()
  await user.click(start)
  const firstDay = await screen.findByRole('region', { name: /Tag 1.*27\. März/ })
  const createRecipe = within(firstDay).getByRole('link', { name: 'Rezept erstellen' })
  expect(createRecipe.getAttribute('href')).toBe('/recipes/new?camp=9&day=1&meal=breakfast')
  expect(api.patch).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Abbrechen' }))
  await user.click(screen.getByRole('button', { name: 'Gesamtansicht' }))
  const lastDay = screen.getByRole('region', { name: /Tag 8.*3\. April/ })
  expect(screen.getAllByRole('region')).toHaveLength(8)
  expect(screen.queryByRole('navigation', { name: 'Lagertage im Menüplan' })).toBeNull()
  for (const label of ['Frühstück', 'Znüni', 'Mittagessen', 'Zvieri', 'Abendessen']) {
    expect(within(lastDay).getByText(label, { exact: true })).toBeTruthy()
  }
  expect(screen.getByRole('button', { name: /^Tag öffnen: .*27\. März 2027$/ })).toBeTruthy()
  const openLastDay = within(lastDay).getByRole('button', {
    name: /^Tag öffnen: .*3\. April 2027$/,
  })
  await user.click(openLastDay)
  expect(screen.getAllByRole('region')).toHaveLength(1)
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: /Tag 8.*3\. April/ }))
  expect(screen.getByRole('button', { name: 'Frühstück planen' })).toBeTruthy()
  expect(api.post).toHaveBeenCalledTimes(1)
  expect(api.post).toHaveBeenCalledWith('/camps/9/menu')
  const campNav = within(screen.getByRole('navigation', { name: 'Lagerbereich' }))
  expect(campNav.getByRole('link', { name: 'Einkaufsliste' }).getAttribute('href')).toBe(
    '/shopping-lists?camp=9',
  )
})

it('pages long camps in the overview and jumps directly to the last date in the day view', async () => {
  api.get.mockResolvedValue({
    data: { camp: { ...camp, end_date: '2037-03-29' }, menu_plan: menu },
  })
  const { user } = open()
  await screen.findByRole('region', { name: /Tag 1 ·/ })
  expect(screen.getAllByRole('region')).toHaveLength(31)
  expect(screen.getByRole('region', { name: /Tag 31 ·/ })).toBeTruthy()
  expect(screen.queryByRole('region', { name: /Tag 32 ·/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Weiter' }))
  expect(screen.queryByRole('region', { name: /Tag 31 ·/ })).toBeNull()
  expect(screen.getByRole('region', { name: /Tag 32 ·/ })).toBeTruthy()
  expect(screen.getAllByRole('region')).toHaveLength(31)

  await user.click(screen.getByRole('button', { name: 'Tagesansicht' }))
  fireEvent.change(screen.getByLabelText('Lagertag'), { target: { value: '2037-03-29' } })
  expect(screen.getByRole('region', { name: /Tag \d+ · .*29\. März 2037/ })).toBeTruthy()
  expect(screen.getAllByRole('region')).toHaveLength(1)
  expect((screen.getByRole('button', { name: 'Nächster Tag' }) as HTMLButtonElement).disabled).toBe(
    true,
  )
  await user.click(screen.getByRole('button', { name: 'Vorheriger Tag' }))
  expect(screen.getByRole('region', { name: /Tag \d+ · .*28\. März 2037/ })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Nächster Tag' }))
  expect(screen.getByRole('region', { name: /Tag \d+ · .*29\. März 2037/ })).toBeTruthy()
})

it('assigns a differently typed recipe to a chosen day, updates its headcount, and removes it', async () => {
  const recipeResponse = { data: recipes }
  let finishLoadingRecipes!: (response: typeof recipeResponse) => void
  const recipeRequest = new Promise<typeof recipeResponse>((resolve) => {
    finishLoadingRecipes = resolve
  })
  api.get.mockImplementation(async (path: string) =>
    path === '/recipes' ? recipeRequest : { data: { camp, menu_plan: menu } },
  )
  api.patch
    .mockResolvedValueOnce({
      data: { camp, menu_plan: { ...menu, updated_at: revision2, entries: [entry] } },
    })
    .mockResolvedValueOnce({
      data: {
        camp,
        menu_plan: { ...menu, updated_at: revision3, entries: [{ ...entry, headcount: 20 }] },
      },
    })
  api.delete.mockResolvedValue({
    data: { camp, menu_plan: { ...menu, updated_at: '2027-03-20T09:30:00Z' } },
  })
  const { user } = open()
  await user.click(await screen.findByRole('button', { name: 'Tagesansicht' }))
  fireEvent.change(screen.getByLabelText('Lagertag'), { target: { value: '2027-03-28' } })
  expect(screen.queryByRole('region', { name: /Tag 1/ })).toBeNull()
  const day = screen.getByRole('region', { name: /Tag 2/ })
  await user.click(within(day).getByRole('button', { name: 'Frühstück planen' }))
  const cancel = screen.getByRole('button', { name: 'Abbrechen' })
  expect(document.activeElement).toBe(cancel)
  finishLoadingRecipes(recipeResponse)
  const search = await screen.findByRole('searchbox', { name: 'Rezepte nach Titel suchen' })
  expect(document.activeElement).toBe(search)

  await user.click(cancel)
  const planBreakfast = within(day).getByRole('button', { name: 'Frühstück planen' })
  expect(document.activeElement).toBe(planBreakfast)
  await user.keyboard('{Enter}')
  const recipeField = await screen.findByLabelText('Rezept')
  expect(document.activeElement).toBe(
    screen.getByRole('searchbox', { name: 'Rezepte nach Titel suchen' }),
  )
  const count = screen.getByLabelText('Anzahl Personen') as HTMLInputElement
  expect(count.value).toBe('24')
  await user.click(screen.getByRole('button', { name: 'Zuweisung speichern' }))
  expect(await screen.findByText('Bitte ein Rezept auswählen.')).toBeTruthy()
  expect(api.patch).not.toHaveBeenCalled()
  await user.selectOptions(recipeField, '7')
  await user.clear(count)
  await user.type(count, '0')
  await user.click(screen.getByRole('button', { name: 'Zuweisung speichern' }))
  expect(await screen.findByText('Bitte eine positive Anzahl eingeben.')).toBeTruthy()
  expect(api.patch).not.toHaveBeenCalled()

  await user.clear(count)
  await user.type(count, '18')
  await user.click(screen.getByRole('button', { name: 'Zuweisung speichern' }))
  expect((await within(day).findByRole('link', { name: 'Pasta' })).getAttribute('href')).toBe(
    '/recipes/7?camp=9&day=2&meal=breakfast',
  )
  expect(within(day).getByText('18 Personen')).toBeTruthy()
  expect(api.patch).toHaveBeenNthCalledWith(
    1,
    '/camps/9/menu/entries/2/breakfast',
    { recipe_id: 7, headcount: 18 },
    { params: { expected_updated_at: revision1 } },
  )

  const editBreakfast = await within(day).findByRole('button', { name: 'Frühstück bearbeiten' })
  await waitFor(() => expect(document.activeElement).toBe(editBreakfast))
  await user.keyboard('{Enter}')
  const assignedCount = await screen.findByLabelText('Anzahl Personen')
  await user.clear(assignedCount)
  await user.type(assignedCount, '20')
  await user.click(screen.getByRole('button', { name: 'Zuweisung speichern' }))
  expect(await within(day).findByText('20 Personen')).toBeTruthy()
  expect(api.patch).toHaveBeenNthCalledWith(
    2,
    '/camps/9/menu/entries/2/breakfast',
    { recipe_id: 7, headcount: 20 },
    { params: { expected_updated_at: revision2 } },
  )

  await user.click(await within(day).findByRole('button', { name: 'Frühstück bearbeiten' }))
  await user.click(screen.getByText('Zuweisung entfernen …', { exact: true }))
  await user.click(await screen.findByRole('button', { name: 'Zuweisung entfernen' }))
  const planBreakfastAgain = await within(day).findByRole('button', { name: 'Frühstück planen' })
  await waitFor(() => expect(document.activeElement).toBe(planBreakfastAgain))
  expect(api.delete).toHaveBeenCalledTimes(1)
  expect(api.delete).toHaveBeenCalledWith('/camps/9/menu/entries/2/breakfast', {
    params: { expected_updated_at: revision3 },
  })
  expect(within(day).queryByRole('link', { name: 'Pasta' })).toBeNull()
})

it('guards view, day, slot, cancel, and route changes while preserving a kept draft', async () => {
  api.get.mockImplementation(async (path: string) => ({
    data: path === '/recipes' ? recipes : { camp, menu_plan: menu },
  }))
  const { user, router } = open(['/camps', '/camps/9/menu'])
  await user.click(await screen.findByRole('button', { name: 'Tagesansicht' }))
  await user.click(screen.getByRole('button', { name: 'Frühstück planen' }))
  const recipeField = (await screen.findByLabelText('Rezept')) as HTMLSelectElement
  const count = screen.getByLabelText('Anzahl Personen') as HTMLInputElement
  await user.selectOptions(recipeField, '7')
  await user.clear(count)
  await user.type(count, '18')

  async function keepDraft() {
    const dialog = screen.getByRole('dialog', { name: 'Ungespeicherte Änderungen' })
    const keep = within(dialog).getByRole('button', { name: 'Weiter bearbeiten' })
    expect(document.activeElement).toBe(keep)
    await user.click(keep)
    expect(recipeField.value).toBe('7')
    expect(count.value).toBe('18')
  }
  for (const name of ['Gesamtansicht', 'Nächster Tag', 'Mittagessen planen', 'Abbrechen']) {
    await user.click(screen.getByRole('button', { name }))
    await keepDraft()
  }
  const dateField = screen.getByLabelText('Lagertag') as HTMLInputElement
  fireEvent.change(dateField, { target: { value: '2027-03-29' } })
  await keepDraft()
  await act(() => router.navigate(-1))
  await keepDraft()
  await act(() => router.navigate('/camps/9/menu?day=3&meal=dinner'))
  await keepDraft()
  expect(screen.getByRole('region', { name: /^Tag 1 ·/ })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Tagesansicht' }).getAttribute('aria-pressed')).toBe(
    'true',
  )
  expect(dateField.value).toBe(camp.start_date)
  expect(api.patch).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Mittagessen planen' }))
  const dialog = screen.getByRole('dialog', { name: 'Ungespeicherte Änderungen' })
  await user.click(within(dialog).getByRole('button', { name: 'Änderungen verwerfen' }))
  expect((screen.getByLabelText('Rezept') as HTMLSelectElement).value).toBe('0')
  expect(screen.getByRole('link', { name: 'Rezept erstellen' }).getAttribute('href')).toBe(
    '/recipes/new?camp=9&day=1&meal=lunch',
  )
})

it('refreshes a stale delete without deleting the replacement or rebasing the open draft', async () => {
  const replacement = { ...entry, recipe_id: 1, recipe_title: 'Porridge' }
  const initialMenu = { ...menu, entries: [entry] }
  const updatedMenu = { ...menu, updated_at: revision2, entries: [replacement] }
  api.get.mockImplementation(async (path: string) => ({
    data: path === '/recipes' ? recipes : { camp, menu_plan: initialMenu },
  }))
  api.delete.mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 409, data: { detail: { code: 'menu_revision_conflict' } } },
  })
  api.patch.mockResolvedValueOnce({
    data: {
      camp,
      menu_plan: { ...menu, updated_at: revision3, entries: [{ ...entry, headcount: 20 }] },
    },
  })
  const { user } = open()
  const day = await screen.findByRole('region', { name: /^Tag 2 ·/ })
  expect(within(day).getByRole('link', { name: 'Pasta' }).getAttribute('href')).toBe(
    '/recipes/7?camp=9&day=2&meal=breakfast',
  )
  await user.click(within(day).getByRole('button', { name: /^Tag öffnen:/ }))
  await user.click(screen.getByRole('button', { name: 'Frühstück bearbeiten' }))
  const count = (await screen.findByLabelText('Anzahl Personen')) as HTMLInputElement
  await user.clear(count)
  await user.type(count, '20')

  api.get.mockImplementation(async (path: string) => ({
    data: path === '/recipes' ? recipes : { camp, menu_plan: updatedMenu },
  }))
  await user.click(screen.getByText('Zuweisung entfernen …', { exact: true }))
  await user.click(screen.getByRole('button', { name: /^Zuweisung entfernen$/ }))
  expect(await screen.findByRole('link', { name: 'Porridge' })).toBeTruthy()
  expect((await screen.findByRole('alert')).textContent).toMatch(/Der Menüplan hat sich geändert/)
  expect(api.delete).toHaveBeenCalledTimes(1)
  expect(api.delete).toHaveBeenCalledWith('/camps/9/menu/entries/2/breakfast', {
    params: { expected_updated_at: revision1 },
  })
  const save = screen.getByRole('button', { name: 'Zuweisung speichern' }) as HTMLButtonElement
  expect(save.disabled).toBe(true)
  expect(screen.queryByRole('button', { name: /^Zuweisung entfernen$/ })).toBeNull()
  expect(count.value).toBe('20')

  const review = screen.getByRole('button', {
    name: 'Aktuellen Stand übernehmen',
  }) as HTMLButtonElement
  await waitFor(() => expect(review.disabled).toBe(false))
  await user.click(review)
  await user.click(save)
  expect(await screen.findByRole('link', { name: 'Pasta' })).toBeTruthy()
  expect(api.patch).toHaveBeenCalledTimes(1)
  expect(api.patch).toHaveBeenCalledWith(
    '/camps/9/menu/entries/2/breakfast',
    { recipe_id: 7, headcount: 20 },
    { params: { expected_updated_at: revision2 } },
  )
})

it('locates a returned recipe’s slot without opening its editor', async () => {
  api.get.mockResolvedValue({ data: { camp, menu_plan: { ...menu, entries: [entry] } } })
  open(['/camps/9/menu?day=2&meal=breakfast'])
  const day = await screen.findByRole('region', { name: /^Tag 2 ·/ })
  expect(screen.queryByRole('region', { name: /^Tag 1 ·/ })).toBeNull()
  const slot = within(day).getByRole('button', { name: 'Frühstück bearbeiten' })
  expect(document.activeElement).toBe(slot)
  expect(screen.queryByRole('button', { name: 'Zuweisung speichern' })).toBeNull()
  expect(api.patch).not.toHaveBeenCalled()
})

it('preselects a newly created recipe for the same slot and assigns it only on explicit save', async () => {
  const newRecipe = { id: 8, title: 'Brot', meal_type: 'breakfast' }
  const updatedEntry = { ...entry, recipe_id: newRecipe.id, recipe_title: newRecipe.title }
  api.get.mockImplementation(async (path: string) => ({
    data:
      path === '/recipes'
        ? [...recipes, newRecipe]
        : { camp, menu_plan: { ...menu, entries: [entry] } },
  }))
  api.patch.mockResolvedValue({
    data: { camp, menu_plan: { ...menu, updated_at: revision2, entries: [updatedEntry] } },
  })
  const { user, router } = open(['/camps/9/menu?day=2&meal=breakfast&recipe=8'])
  const day = await screen.findByRole('region', { name: /^Tag 2 ·/ })
  expect(within(day).getByRole('link', { name: 'Pasta' })).toBeTruthy()
  const selector = await within(day).findByRole<HTMLSelectElement>('combobox', { name: 'Rezept' })
  await waitFor(() => expect(selector.value).toBe('8'))
  expect(within(day).getByRole('link', { name: 'Rezept erstellen' }).getAttribute('href')).toBe(
    '/recipes/new?camp=9&day=2&meal=breakfast',
  )
  expect(api.patch).not.toHaveBeenCalled()

  await user.click(within(day).getByRole('button', { name: 'Abbrechen' }))
  await user.click(screen.getByRole('button', { name: 'Weiter bearbeiten' }))
  expect(selector.value).toBe('8')
  await user.click(within(day).getByRole('button', { name: 'Zuweisung speichern' }))
  expect(await within(day).findByRole('link', { name: 'Brot' })).toBeTruthy()
  expect(api.patch).toHaveBeenCalledWith(
    '/camps/9/menu/entries/2/breakfast',
    { recipe_id: 8, headcount: 18 },
    { params: { expected_updated_at: revision1 } },
  )
  expect(router.state.location.search).toBe('?day=2&meal=breakfast')
  const edit = within(day).getByRole('button', { name: 'Frühstück bearbeiten' })
  await waitFor(() => expect(document.activeElement).toBe(edit))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('filters recipes by title without clearing an existing selection or submitting on Enter', async () => {
  api.get.mockImplementation(async (path: string) => ({
    data: path === '/recipes' ? recipes : { camp, menu_plan: { ...menu, entries: [entry] } },
  }))
  const { user } = open(['/camps/9/menu?day=2&meal=breakfast'])
  await user.click(await screen.findByRole('button', { name: 'Frühstück bearbeiten' }))
  const search = await screen.findByRole('searchbox', { name: 'Rezepte nach Titel suchen' })
  const selector = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Rezept' })
  expect(selector.value).toBe('7')
  await user.type(search, 'nichts')
  expect(screen.getByText('Keine passenden Rezepte.')).toBeTruthy()
  expect(screen.getByText('Weiterhin ausgewählt: Pasta')).toBeTruthy()
  expect(screen.queryByRole('option', { name: 'Porridge' })).toBeNull()
  expect(selector.value).toBe('7')

  await user.clear(search)
  await user.type(search, 'ORRIDGE{Enter}')
  expect(document.activeElement).toBe(selector)
  expect(api.patch).not.toHaveBeenCalled()
  const matching = within(selector).getByRole('group', { name: 'Für Frühstück' })
  const others = within(selector).getByRole('group', { name: 'Andere Mahlzeitentypen' })
  expect(within(matching).getByRole('option', { name: 'Porridge' })).toBeTruthy()
  expect(within(others).getByRole('option', { name: 'Pasta · Abendessen' })).toBeTruthy()
  await user.selectOptions(selector, '1')
  expect(screen.queryByText('Weiterhin ausgewählt: Pasta')).toBeNull()
  expect(selector.value).toBe('1')
})
