// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { Dashboard } from './Dashboard'
import { CampForm } from './CampForm'
import { CampsPage } from './CampsPage'
import { RecipeForm } from './RecipeForm'
import { MenuIndexPage } from './MenuPage'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../lib/api', () => ({ api }))
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: 'owner', email: 'koch@example.org' } } }),
}))
vi.mock('../lib/toast', () => ({ useToast: () => vi.fn() }))
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

function open(page: React.ReactElement) {
  const client = new QueryClient({
    mutationCache: new MutationCache({
      onError(error, _variables, _context, mutation) {
        const message = mutation.meta?.errorMessage
        if (typeof message === 'function') notify(message(error))
      },
    }),
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={page} />
          <Route path="/camps" element={<CampsPage />} />
          <Route path="/recipes" element={<p>Rezeptübersicht</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}
const notify = vi.fn()
const camp = {
  id: 1,
  name: 'Sola',
  headcount: 1,
  start_date: '2026-07-01',
  end_date: '2026-07-02',
  location: null,
}

it('requests three recent camps without limiting the cached full list', async () => {
  api.get
    .mockResolvedValueOnce({ data: [camp] })
    .mockResolvedValueOnce({ data: [camp, { ...camp, id: 2, name: 'Pfila' }] })
  const user = open(<Dashboard />)
  await screen.findByText('Sola')
  expect(api.get).toHaveBeenCalledWith('/camps?limit=3')
  await user.click(screen.getByRole('link', { name: 'Alle Lager' }))
  await screen.findByText('Pfila')
  expect(api.get).toHaveBeenCalledWith('/camps')
})

it('links each camp to its menu', async () => {
  api.get.mockResolvedValue({ data: [camp] })
  open(<MenuIndexPage />)
  expect((await screen.findByRole('link', { name: /Sola/ })).getAttribute('href')).toBe(
    '/camps/1/menu',
  )
})

it('creates a camp and returns to the list', async () => {
  api.post.mockResolvedValue({ data: camp })
  api.get.mockResolvedValue({ data: [camp] })
  const user = open(<CampForm />)
  await user.type(screen.getByLabelText('Lagername'), ' Sola ')
  await user.type(screen.getByLabelText('Startdatum'), camp.start_date)
  await user.type(screen.getByLabelText('Enddatum'), camp.end_date)
  await user.click(screen.getByRole('button', { name: 'Lager erstellen' }))
  await screen.findByText('Sola')
  expect(api.post).toHaveBeenCalledWith('/camps', {
    name: 'Sola',
    headcount: 1,
    start_date: camp.start_date,
    end_date: camp.end_date,
    location: null,
  })
})

it('pages filtered matches and keeps selection and unit after cancelling a different search', async () => {
  const milk = { id: 72, name: 'Ziegenmilch', unit_default: 'l' }
  api.get.mockImplementation(async (_, { params }) => ({
    data:
      params.q !== 'milch'
        ? []
        : params.offset === 20
          ? [milk]
          : Array.from({ length: 21 }, (_, id) => ({
              id: id + 1,
              name: `Milch ${id}`,
              unit_default: 'l',
            })),
  }))
  api.post.mockResolvedValue({ data: { id: 1 } })
  const user = open(<RecipeForm />)
  await user.type(screen.getByLabelText('Titel'), 'Kakao')
  await user.type(screen.getByRole('combobox', { name: 'Zutat' }), 'milch')
  await user.click(await screen.findByRole('button', { name: 'Weiter' }))
  await screen.findByRole('option', { name: milk.name })
  await user.keyboard('{ArrowDown}{Enter}')
  await user.selectOptions(screen.getByLabelText('Einheit'), 'ml')
  await user.type(screen.getByRole('combobox', { name: 'Zutat' }), 'xyz')
  await screen.findByText('Keine Zutaten gefunden.')
  await user.keyboard('{Escape}')
  expect(screen.getByDisplayValue(milk.name)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Rezept erstellen' }))
  await screen.findByText('Rezeptübersicht')
  expect(api.post).toHaveBeenCalledWith(
    '/recipes',
    expect.objectContaining({
      ingredients: [{ ingredient_id: milk.id, amount: '1', unit: 'ml' }],
    }),
  )
})

it('refreshes stale catalogue results after a name conflict without losing the draft', async () => {
  api.get
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValue({ data: [{ id: 7, name: 'Milch', unit_default: 'l' }] })
  api.post.mockRejectedValue({ isAxiosError: true, response: { status: 409 } })
  const user = open(<RecipeForm />)
  await user.type(screen.getByLabelText('Titel'), 'Kakao')
  await user.click(screen.getByRole('combobox', { name: 'Zutat' }))
  await screen.findByText('Keine Zutaten gefunden.')
  await user.type(screen.getByLabelText('Name'), 'Milch')
  await user.click(screen.getByRole('button', { name: 'Rezept erstellen' }))
  expect(notify).toHaveBeenCalledWith(expect.stringContaining('Zutatenkatalog'))
  expect(screen.getByDisplayValue('Milch')).toBeTruthy()
  await user.click(screen.getByRole('combobox', { name: 'Zutat' }))
  await screen.findByRole('option', { name: 'Milch' })
})

it('explains how to correct rejected camp dates', async () => {
  api.post.mockRejectedValue({ isAxiosError: true, response: { status: 422 } })
  const user = open(<CampForm />)
  await user.type(screen.getByLabelText('Lagername'), 'Sola')
  await user.type(screen.getByLabelText('Startdatum'), camp.start_date)
  await user.type(screen.getByLabelText('Enddatum'), camp.end_date)
  await user.click(screen.getByRole('button', { name: 'Lager erstellen' }))
  expect(notify).toHaveBeenCalledWith(expect.stringContaining('Enddatum'))
})

it('combines catalogue IDs and new ingredients without rounding amounts', async () => {
  api.get.mockResolvedValue({ data: [{ id: 7, name: 'Milch', category: null, unit_default: 'l' }] })
  api.post.mockResolvedValue({ data: { id: 1 } })
  const user = open(<RecipeForm />)
  await user.type(screen.getByLabelText('Titel'), 'Brot')
  await user.click(screen.getByRole('combobox', { name: 'Zutat' }))
  await user.click(await screen.findByRole('option', { name: 'Milch' }))
  const amount = screen.getByLabelText('Menge')
  await user.clear(amount)
  await user.type(amount, '0,250')
  await user.click(screen.getByRole('button', { name: /Zutat hinzufügen/ }))
  await user.type(screen.getByLabelText('Name'), 'Mehl')
  await user.type(screen.getByLabelText('Kategorie'), 'Backwaren')
  await user.click(screen.getByRole('button', { name: 'Rezept erstellen' }))
  await screen.findByText('Rezeptübersicht')
  expect(api.post).toHaveBeenCalledWith(
    '/recipes',
    expect.objectContaining({
      title: 'Brot',
      ingredients: [
        { ingredient_id: 7, unit: 'l', amount: '0.250' },
        { name: 'Mehl', category: 'Backwaren', amount: '1', unit: 'g' },
      ],
    }),
  )
})
