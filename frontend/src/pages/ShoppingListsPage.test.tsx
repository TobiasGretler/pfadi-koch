// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import type { ShoppingList } from '../lib/contracts'
import { ShoppingListsPage } from './ShoppingListsPage'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
vi.mock('../lib/api', () => ({ api }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'owner' } } }) }))
vi.mock('../lib/toast', () => ({ useToast: () => vi.fn() }))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

const camp = { id: 2, name: 'Sommerlager' }
const list: ShoppingList = {
  id: 1,
  camp_id: camp.id,
  camp_name: camp.name,
  generated_at: '2026-01-01T12:00:00Z',
  is_stale: true,
  items: [
    {
      ingredient_id: 3,
      ingredient_name: 'Mehl',
      category: 'Backwaren',
      amount: '2500',
      unit: 'g',
      amount_override: '0',
    },
    {
      ingredient_id: 3,
      ingredient_name: 'Mehl',
      category: 'Backwaren',
      amount: '1',
      unit: 'Pkg',
      amount_override: null,
    },
  ],
}
const listPath = '/shopping-lists'
const previewPath = `${listPath}/camps/${camp.id}/preview`
const generatePath = `${listPath}/camps/${camp.id}/generate`

function open(path = listPath, getLists = (): ShoppingList[] => [], getCamps = () => [camp]) {
  api.get.mockImplementation(async (url: string) => {
    if (url === listPath) return { data: getLists() }
    if (url === '/camps') return { data: getCamps() }
    if (url === `/camps/${camp.id}/menu`) return { data: { camp, menu_plan: { id: 4 } } }
    throw new Error(`Unexpected GET: ${url}`)
  })
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: 1, retryDelay: 0 },
    },
  })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ShoppingListsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

function httpError(status: number, detail: string) {
  return new AxiosError(detail, undefined, undefined, undefined, {
    status,
    statusText: detail,
    data: { detail },
    headers: {},
    config: { headers: new AxiosHeaders() },
  })
}

it('generates the first list in one action with a preselected camp', async () => {
  let saved: ShoppingList[] = []
  const user = open(`${listPath}?camp=${camp.id}`, () => saved)
  api.post.mockImplementation(async () => {
    const generated = { ...list, is_stale: false }
    saved = [generated]
    return { data: generated }
  })

  expect(await screen.findByText('Noch keine Einkaufslisten vorhanden.')).toBeTruthy()
  const generate = await screen.findByRole('button', { name: 'Einkaufsliste generieren' })
  expect(screen.getByRole('combobox', { name: 'Lager' })).toHaveValue('2')
  await user.click(generate)
  expect(await screen.findByText('Aktuell')).toBeTruthy()
  expect(api.post).toHaveBeenCalledWith(generatePath, { confirm_removals: false })
})

it('lets the user clear a bookmarked camp that no longer exists', async () => {
  const user = open(`${listPath}?camp=999`, () => [list])
  expect(await screen.findByRole('alert')).toHaveTextContent('Dieses Lager wurde nicht gefunden.')
  const filter = screen.getByRole('combobox', { name: 'Lager' })
  expect(filter).toHaveDisplayValue('Lager nicht gefunden')
  expect(screen.queryByRole('heading', { name: camp.name })).not.toBeInTheDocument()

  await user.selectOptions(filter, 'Alle Lager')
  expect(filter).toHaveValue('')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: camp.name })).toBeInTheDocument()
})

it('groups quantities and validates, saves and clears an override without rounding', async () => {
  let saved = list
  const user = open(listPath, () => [saved])
  const group = await screen.findByRole('heading', { name: 'Backwaren' })
  const item = within(group.parentElement as HTMLElement)
    .getByText('0 g')
    .closest('li')!
  expect(screen.getAllByText('Mehl')).toHaveLength(2)
  expect(screen.getByText('Manuell angepasst · Berechnet: 2500 g')).toBeTruthy()
  expect(screen.getByText('Veraltet – bitte neu generieren.')).toBeTruthy()
  expect(screen.getByText(/Letzte Generierung:/)).toBeTruthy()
  api.patch.mockImplementation(async (_url: string, data: { amount_override: string | null }) => {
    const updated = { ...list.items[0], ...data }
    saved = { ...list, items: [updated, list.items[1]] }
    return { data: updated }
  })

  const adjust = () => within(item).findByRole('button', { name: 'Menge anpassen' })
  await user.click(await adjust())
  const focused = within(item).getByLabelText('Manuelle Menge (g)')
  expect(focused).toHaveFocus()
  expect(focused).toHaveAccessibleDescription(/Feld leeren und speichern/)
  await user.click(within(item).getByRole('button', { name: 'Abbrechen' }))
  expect(await adjust()).toHaveFocus()

  await user.click(await adjust())
  const input = within(item).getByLabelText('Manuelle Menge (g)')
  await user.clear(input)
  await user.type(input, '-20')
  await user.click(within(item).getByRole('button', { name: 'Menge speichern' }))
  expect(await within(item).findByRole('alert')).toHaveTextContent('Gib eine nicht negative Menge')
  expect(api.patch).not.toHaveBeenCalled()
  await user.clear(input)
  await user.type(input, '123456789012345,0000000000001')
  await user.click(within(item).getByRole('button', { name: 'Menge speichern' }))
  expect(await within(item).findByText('123456789012345.0000000000001 g')).toBeTruthy()
  expect(api.patch).toHaveBeenCalledWith(`${listPath}/1/items/3/g`, {
    amount_override: '123456789012345.0000000000001',
  })
  expect(await adjust()).toHaveFocus()
  await user.click(await adjust())
  await user.clear(within(item).getByLabelText('Manuelle Menge (g)'))
  await user.click(within(item).getByRole('button', { name: 'Menge speichern' }))
  expect(api.patch).toHaveBeenLastCalledWith(`${listPath}/1/items/3/g`, { amount_override: null })
  expect(await within(item).findByText('2500 g')).toBeTruthy()
  expect(within(item).queryByText(/Berechnet:/)).toBeNull()
  expect(await adjust()).toHaveFocus()
})

it('reloads the saved list after an uncertain outcome and asks for fresh confirmation on conflict', async () => {
  let saved = list
  const user = open(listPath, () => [saved])
  const originalGet = api.get.getMockImplementation()!
  let revision = 'first-revision'
  const extraOverride = { ...list.items[1], amount_override: '2' }
  const previousAmount = { ...list.items[0], amount: '3000' }
  api.get.mockImplementation(async (url: string) =>
    url === previewPath
      ? {
          data: {
            camp_id: camp.id,
            revision,
            items: [previousAmount],
            removed_overrides: [extraOverride],
          },
        }
      : originalGet(url),
  )
  api.post
    .mockImplementationOnce(async () => {
      saved = { ...list, items: [{ ...list.items[0], amount: '2700' }, list.items[1]] }
      throw new AxiosError('Response lost')
    })
    .mockRejectedValueOnce(httpError(409, 'Conflict'))
    .mockImplementation(async () => {
      saved = { ...list, is_stale: false, items: [previousAmount] }
      return { data: saved }
    })

  const review = () => screen.findByRole('button', { name: 'Neugenerierung prüfen' })
  await user.click(await review())
  expect(await screen.findByRole('heading', { name: 'Vorschau der Neugenerierung' })).toHaveFocus()
  const staged = () => screen.getByRole('region', { name: 'Vorschau der Neugenerierung' })
  const confirm = () =>
    within(staged()).getByRole('checkbox', { name: 'Entfallende manuelle Anpassungen verwerfen' })
  const save = () => within(staged()).getByRole('button', { name: 'Neugenerierung speichern' })
  expect(await screen.findByText('Manuell angepasst · Berechnet: 3000 g')).toBeTruthy()
  expect(within(staged()).getByText('2 Pkg')).toBeTruthy()
  expect(save()).toBeDisabled()
  await user.click(within(staged()).getByRole('button', { name: 'Abbrechen' }))
  expect(await review()).toHaveFocus()
  expect(api.post).not.toHaveBeenCalled()
  expect(screen.getByText('1 Pkg')).toBeTruthy()

  await user.click(await review())
  await screen.findByRole('region', { name: 'Vorschau der Neugenerierung' })
  await user.click(confirm())
  await user.click(save())
  expect(await screen.findByText(/Speicherstatus der Neugenerierung ist unklar/)).toBeVisible()
  expect(screen.getByText('Manuell angepasst · Berechnet: 2700 g')).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Vorschau der Neugenerierung' })).toBeNull()
  expect(api.post).toHaveBeenCalledTimes(1)

  await user.click(await review())
  await screen.findByRole('region', { name: 'Vorschau der Neugenerierung' })
  expect(confirm()).not.toBeChecked()
  await user.click(confirm())
  await user.click(save())
  expect(await screen.findByText(/Bitte lade eine neue Vorschau/)).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Vorschau der Neugenerierung' })).toBeNull()
  expect(screen.getByText('1 Pkg')).toBeTruthy()

  revision = 'new-revision'
  const retry = await screen.findByRole('button', { name: 'Neue Vorschau laden' })
  expect(retry).toHaveFocus()
  await user.click(retry)
  expect(await screen.findByRole('heading', { name: 'Vorschau der Neugenerierung' })).toHaveFocus()
  expect(confirm()).not.toBeChecked()
  await user.click(confirm())
  await user.click(save())
  expect(await screen.findByText('Aktuell')).toBeTruthy()
  expect(await review()).toHaveFocus()
  expect(api.post).toHaveBeenLastCalledWith(generatePath, { revision, confirm_removals: true })
  expect(screen.queryByText('1 Pkg')).toBeNull()
})

it('discards an obsolete preview and updates the camp and list after a not-found response', async () => {
  let gone = false
  const user = open(
    `${listPath}?camp=${camp.id}`,
    () => (gone ? [] : [list]),
    () => (gone ? [] : [camp]),
  )
  const originalGet = api.get.getMockImplementation()!
  api.get.mockImplementation(async (url: string) =>
    url === previewPath
      ? { data: { camp_id: camp.id, revision: 'old', items: list.items, removed_overrides: [] } }
      : originalGet(url),
  )
  api.post.mockImplementation(async () => {
    gone = true
    throw httpError(404, 'Lager nicht gefunden.')
  })

  await user.click(await screen.findByRole('button', { name: 'Neugenerierung prüfen' }))
  await user.click(await screen.findByRole('button', { name: 'Neugenerierung speichern' }))

  expect(await screen.findByText('Dieses Lager wurde nicht gefunden.')).toBeVisible()
  expect(await screen.findByText('Noch keine Einkaufslisten vorhanden.')).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Vorschau der Neugenerierung' })).toBeNull()
  expect(screen.queryByRole('heading', { name: camp.name })).toBeNull()
  expect(api.post).toHaveBeenCalledTimes(1)
})

it('shows the authoritative amount without retrying an override with a lost response', async () => {
  let saved = list
  const user = open(listPath, () => [saved])
  const row = (await screen.findByText('0 g')).closest('li')!
  api.patch.mockImplementation(async () => {
    saved = { ...list, items: [{ ...list.items[0], amount_override: '42' }, list.items[1]] }
    throw httpError(503, 'Antwort nicht verfügbar')
  })

  await user.click(within(row).getByRole('button', { name: 'Menge anpassen' }))
  const amount = within(row).getByLabelText('Manuelle Menge (g)')
  await user.clear(amount)
  await user.type(amount, '42')
  await user.click(within(row).getByRole('button', { name: 'Menge speichern' }))

  expect(await within(row).findByRole('alert')).toHaveTextContent(
    'Speicherstatus der Menge ist unklar',
  )
  expect(within(row).getByText('42 g')).toBeVisible()
  expect(within(row).queryByRole('button', { name: 'Menge speichern' })).toBeNull()
  expect(api.patch).toHaveBeenCalledTimes(1)
})
