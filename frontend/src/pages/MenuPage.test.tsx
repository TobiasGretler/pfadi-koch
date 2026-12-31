// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { components } from '../types/api'
import { MenuPage } from './MenuPage'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../lib/api', () => ({ api }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'owner' } } }) }))
vi.mock('../lib/toast', () => ({ useToast: () => vi.fn() }))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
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

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/camps/9/menu']}>
        <Routes>
          <Route path="/camps/:id/menu" element={<MenuPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

it('creates the plan and displays all five slots for all eight inclusive days, including a DST change', async () => {
  const eightDayCamp = { ...camp, end_date: '2027-04-03' }
  api.get.mockResolvedValue({ data: { camp: eightDayCamp, menu_plan: null } })
  api.post.mockResolvedValue({ data: { camp: eightDayCamp, menu_plan: menu } })
  const user = open()
  await user.click(await screen.findByRole('button', { name: 'Menüplan erstellen' }))
  const lastDay = await screen.findByRole('region', { name: /Tag 8.*3\. April/ })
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
  expect(screen.getByRole('link', { name: 'Einkaufsliste öffnen' }).getAttribute('href')).toBe(
    '/shopping-lists?camp=9',
  )
})

it('pages long camps in the overview and jumps directly to the last date in the day view', async () => {
  api.get.mockResolvedValue({
    data: { camp: { ...camp, end_date: '2037-03-29' }, menu_plan: menu },
  })
  const user = open()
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
  const user = open()
  await user.click(await screen.findByRole('button', { name: 'Tagesansicht' }))
  fireEvent.change(screen.getByLabelText('Lagertag'), { target: { value: '2027-03-28' } })
  expect(screen.queryByRole('region', { name: /Tag 1/ })).toBeNull()
  const day = screen.getByRole('region', { name: /Tag 2/ })
  await user.click(within(day).getByRole('button', { name: 'Frühstück planen' }))
  const cancel = screen.getByRole('button', { name: 'Abbrechen' })
  expect(document.activeElement).toBe(cancel)
  finishLoadingRecipes(recipeResponse)
  const readyRecipe = await screen.findByLabelText('Rezept')
  expect(document.activeElement).toBe(readyRecipe)

  await user.click(cancel)
  const planBreakfast = within(day).getByRole('button', { name: 'Frühstück planen' })
  expect(document.activeElement).toBe(planBreakfast)
  await user.keyboard('{Enter}')
  const recipeField = await screen.findByLabelText('Rezept')
  expect(document.activeElement).toBe(recipeField)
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
    '/recipes/7',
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

it('blocks switching views, days, and slots until the draft is saved or cancelled', async () => {
  api.get.mockImplementation(async (path: string) => ({
    data: path === '/recipes' ? recipes : { camp, menu_plan: menu },
  }))
  const user = open()
  await user.click(await screen.findByRole('button', { name: 'Tagesansicht' }))
  await user.click(screen.getByRole('button', { name: 'Frühstück planen' }))
  const recipeField = (await screen.findByLabelText('Rezept')) as HTMLSelectElement
  const count = screen.getByLabelText('Anzahl Personen') as HTMLInputElement
  await user.selectOptions(recipeField, '7')
  await user.clear(count)
  await user.type(count, '18')

  await user.click(screen.getByRole('button', { name: 'Gesamtansicht' }))
  await user.click(screen.getByRole('button', { name: 'Nächster Tag' }))
  const dateField = screen.getByLabelText('Lagertag') as HTMLInputElement
  fireEvent.change(dateField, { target: { value: '2027-03-29' } })
  await user.click(screen.getByRole('button', { name: 'Mittagessen planen' }))
  expect(screen.getByRole('region', { name: /^Tag 1 ·/ })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Tagesansicht' }).getAttribute('aria-pressed')).toBe(
    'true',
  )
  expect(dateField.value).toBe(camp.start_date)
  expect(recipeField.value).toBe('7')
  expect(count.value).toBe('18')
  expect(screen.getByRole('status').textContent).toMatch(/Speichere.*brich die Bearbeitung ab/)
  expect(api.patch).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Abbrechen' }))
  await user.click(screen.getByRole('button', { name: 'Nächster Tag' }))
  expect(screen.getByRole('region', { name: /^Tag 2 ·/ })).toBeTruthy()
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
  const user = open()
  const day = await screen.findByRole('region', { name: /^Tag 2 ·/ })
  expect(within(day).getByRole('link', { name: 'Pasta' }).getAttribute('href')).toBe('/recipes/7')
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
