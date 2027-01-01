// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { UnsavedChangesProvider } from '@/hooks/unsaved-changes'
import type { ShoppingList } from '../lib/contracts'
import { ShoppingListsPage } from './ShoppingListsPage'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
vi.mock('../lib/api', () => ({ api }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'owner' } } }) }))
vi.mock('../lib/toast', () => ({ useToast: () => vi.fn() }))

const dialogMethods = ['showModal', 'close'] as const
const dialogPrototype = HTMLDialogElement.prototype
const originalDialogMethods = dialogMethods.map((method) =>
  Object.getOwnPropertyDescriptor(dialogPrototype, method),
)
beforeEach(() => {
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
  dialogMethods.forEach((method, index) => {
    const original = originalDialogMethods[index]
    if (original) Object.defineProperty(dialogPrototype, method, original)
    else Reflect.deleteProperty(dialogPrototype, method)
  })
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
  const router = createMemoryRouter(
    [
      {
        element: (
          <UnsavedChangesProvider>
            <Link to="/recipes">Rezepte</Link>
            <Outlet />
          </UnsavedChangesProvider>
        ),
        children: [
          { path: listPath, element: <ShoppingListsPage /> },
          { path: '/recipes', element: <h1>Deine Rezepte</h1> },
        ],
      },
    ],
    { initialEntries: ['/recipes', path] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), back: () => act(() => router.navigate(-1)) }
}

function expectBefore(first: HTMLElement, second: HTMLElement) {
  expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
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
  const { user } = open(`${listPath}?camp=${camp.id}`, () => saved)
  api.post.mockImplementation(async () => {
    const generated = { ...list, is_stale: false }
    saved = [generated]
    return { data: generated }
  })

  expect(await screen.findByText('Noch keine Einkaufslisten vorhanden.')).toBeTruthy()
  const generate = await screen.findByRole('button', { name: 'Einkaufsliste generieren' })
  const navigation = screen.getByRole('navigation', { name: 'Lagerbereich' })
  expect(screen.getByRole('heading', { name: camp.name })).toBeVisible()
  expect(within(navigation).getByRole('link', { name: 'Menüplan' })).toHaveAttribute(
    'href',
    `/camps/${camp.id}/menu`,
  )
  expect(within(navigation).getByText('Einkaufsliste')).toHaveAttribute('aria-current', 'page')
  expectBefore(navigation, generate)
  expect(screen.getByRole('combobox', { name: 'Lager' })).toHaveValue('2')
  await user.click(generate)
  expect(await screen.findByText('Aktuell')).toBeTruthy()
  expect(api.post).toHaveBeenCalledWith(generatePath, { confirm_removals: false })
})

it('lets the user clear a bookmarked camp that no longer exists', async () => {
  const { user } = open(`${listPath}?camp=999`, () => [list])
  expect(await screen.findByRole('alert')).toHaveTextContent('Dieses Lager wurde nicht gefunden.')
  const filter = screen.getByRole('combobox', { name: 'Lager' })
  expect(filter).toHaveDisplayValue('Lager nicht gefunden')
  expect(screen.queryByRole('heading', { name: camp.name })).not.toBeInTheDocument()

  await user.selectOptions(filter, 'Alle Lager')
  expect(filter).toHaveValue('')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: camp.name })).toBeInTheDocument()
})

function mockQuantityWrites(update: (current: ShoppingList) => void, initial = list) {
  let stored = initial
  api.patch.mockImplementation(async (url: string, data: { amount_override: string | null }) => {
    const item = stored.items.find(({ ingredient_id, unit }) =>
      url.endsWith(`/items/${ingredient_id}/${encodeURIComponent(unit)}`),
    )!
    const updated = { ...item, ...data }
    stored = {
      ...stored,
      items: stored.items.map((current) => (current === item ? updated : current)),
    }
    update(stored)
    return { data: updated }
  })
}

const editAmounts = () => screen.findByRole('button', { name: 'Mengen bearbeiten' })
const saveAmounts = () => screen.getByRole('button', { name: 'Mengen speichern' })
const grams = () => screen.getByRole('textbox', { name: 'Manuelle Menge für Mehl (g)' })
const packages = () => screen.getByRole('textbox', { name: 'Manuelle Menge für Mehl (Pkg)' })
const discardDialog = () => screen.getByRole('dialog', { name: 'Ungespeicherte Änderungen' })
const keepEditing = () => within(discardDialog()).getByRole('button', { name: 'Weiter bearbeiten' })
const discardChanges = () =>
  within(discardDialog()).getByRole('button', { name: 'Änderungen verwerfen' })

it('keeps drafts when declining filter, link and Back navigation, then discards on confirmation', async () => {
  const otherCamp = { id: 8, name: 'Herbstlager' }
  const { user, back } = open(
    `${listPath}?camp=${camp.id}`,
    () => [list, { ...list, id: 2, camp_id: otherCamp.id, camp_name: otherCamp.name, items: [] }],
    () => [camp, otherCamp],
  )
  await user.click(await editAmounts())
  await user.clear(grams())
  await user.type(grams(), '14')

  const filter = screen.getByRole('combobox', { name: 'Lager' })
  expect(screen.queryByRole('heading', { name: otherCamp.name })).not.toBeInTheDocument()
  await user.selectOptions(filter, 'Alle Lager')
  await user.click(keepEditing())
  expect(filter).toHaveValue(String(camp.id))
  expect(grams()).toHaveValue('14')

  await user.click(screen.getByRole('link', { name: 'Rezepte' }))
  await user.click(keepEditing())
  expect(grams()).toHaveValue('14')

  await back()
  await user.click(keepEditing())
  expect(grams()).toHaveValue('14')

  await user.selectOptions(filter, 'Alle Lager')
  await user.click(discardChanges())
  expect(filter).toHaveValue('')
  expect(await screen.findByRole('heading', { name: otherCamp.name })).toBeVisible()
  expect(screen.getByRole('heading', { name: camp.name })).toBeVisible()
  expect(
    screen.queryByRole('textbox', { name: 'Manuelle Menge für Mehl (g)' }),
  ).not.toBeInTheDocument()
  expect(screen.getByText('0 g')).toBeVisible()
  expect(api.patch).not.toHaveBeenCalled()

  await user.click(screen.getByRole('link', { name: 'Rezepte' }))
  expect(await screen.findByRole('heading', { name: 'Deine Rezepte' })).toBeVisible()
})

it('edits multiple quantities together, leaving other rows alone and preserving exact decimal values', async () => {
  let saved = {
    ...list,
    items: [
      ...list.items,
      { ...list.items[0], ingredient_id: 4, ingredient_name: 'Zucker', amount_override: '3' },
    ],
  }
  const { user } = open(listPath, () => [saved])
  mockQuantityWrites((next) => {
    saved = next
  }, saved)

  await screen.findByRole('heading', { name: 'Backwaren' })
  const flourWeight = screen.getByText('0 g').closest('li')!
  expect(within(flourWeight).getByText('Manuell angepasst · Berechnet: 2500 g')).toBeVisible()
  const stale = screen.getByText('Veraltet – Aktualisierung nötig.')
  const generated = screen.getByText(/Letzte Generierung:/)
  const review = screen.getByRole('button', { name: 'Neugenerierung prüfen' })
  const lastSaved = screen.getByRole('heading', {
    name: 'Mengen der zuletzt gespeicherten Version',
  })
  for (const item of [stale, generated, review]) expectBefore(item, lastSaved)
  await user.click(await editAmounts())
  expect(grams()).toHaveFocus()
  expect(grams()).toHaveAccessibleDescription(/Feld leeren und speichern/)
  expect(screen.getByRole('button', { name: 'Neugenerierung prüfen' })).toBeDisabled()
  await user.clear(grams())
  await user.type(grams(), '123456789012345,0000000000001')
  await user.type(packages(), '0')
  await user.click(saveAmounts())

  expect(await editAmounts()).toHaveFocus()
  expect(screen.getByText('123456789012345.0000000000001 g')).toBeVisible()
  expect(screen.getByText('0 Pkg')).toBeVisible()
  expect(api.patch.mock.calls).toEqual([
    [`${listPath}/1/items/3/g`, { amount_override: '123456789012345.0000000000001' }],
    [`${listPath}/1/items/3/Pkg`, { amount_override: '0' }],
  ])
})

it('discards drafts on cancel, rejects invalid inputs and clears an override with a blank', async () => {
  let saved = list
  const { user } = open(listPath, () => [saved])
  mockQuantityWrites((next) => {
    saved = next
  })

  await user.click(await editAmounts())
  await user.clear(grams())
  await user.type(grams(), '12')
  await user.click(screen.getByRole('button', { name: 'Abbrechen' }))
  await user.click(keepEditing())
  expect(grams()).toHaveValue('12')
  await user.click(screen.getByRole('button', { name: 'Abbrechen' }))
  await user.click(discardChanges())
  expect(await editAmounts()).toHaveFocus()
  expect(screen.getByText('0 g')).toBeVisible()
  expect(api.patch).not.toHaveBeenCalled()

  await user.click(await editAmounts())
  expect(grams()).toHaveValue('0')
  await user.clear(grams())
  await user.type(grams(), '-20')
  await user.type(packages(), '2')
  await user.click(saveAmounts())
  expect(await screen.findByRole('alert')).toHaveTextContent('Gib eine nicht negative Menge')
  expect(grams()).toHaveFocus()
  expect(api.patch).not.toHaveBeenCalled()

  await user.clear(packages())
  await user.clear(grams())
  await user.click(saveAmounts())
  expect(await editAmounts()).toHaveFocus()
  expect(api.patch.mock.calls).toEqual([[`${listPath}/1/items/3/g`, { amount_override: null }]])
  expect(screen.getByText('2500 g')).toBeVisible()
  expect(screen.queryByText(/Berechnet:/)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Neugenerierung prüfen' })).toBeEnabled()
})

it('reports partial failure, keeps the failed draft and retries only that row', async () => {
  let saved = list
  const { user } = open(listPath, () => [saved])
  mockQuantityWrites((next) => {
    saved = next
  })
  const write = api.patch.getMockImplementation()!
  let rejectPackages = true
  api.patch.mockImplementation(async (url: string, data: { amount_override: string | null }) => {
    if (rejectPackages && url.endsWith('/Pkg'))
      throw httpError(422, 'Position konnte nicht gespeichert werden.')
    return write(url, data)
  })

  await user.click(await editAmounts())
  await user.clear(grams())
  await user.type(grams(), '55')
  await user.type(packages(), '2')
  await user.click(saveAmounts())
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Position konnte nicht gespeichert werden.',
  )
  expect(screen.getByText('55 g')).toBeVisible()
  expect(packages()).toHaveValue('2')
  expect(packages()).toBeEnabled()
  await user.click(screen.getByRole('button', { name: 'Abbrechen' }))
  await user.click(keepEditing())
  expect(packages()).toHaveValue('2')

  rejectPackages = false
  await user.click(saveAmounts())
  expect(await editAmounts()).toHaveFocus()
  expect(screen.getByText('2 Pkg')).toBeVisible()
  expect(api.patch.mock.calls).toEqual([
    [`${listPath}/1/items/3/g`, { amount_override: '55' }],
    [`${listPath}/1/items/3/Pkg`, { amount_override: '2' }],
    [`${listPath}/1/items/3/Pkg`, { amount_override: '2' }],
  ])
})

it('reviews changes and removed overrides before the full preview without touching saved amounts', async () => {
  const previousWeight = { ...list.items[0], amount: '2500.0000000000001' }
  const nextWeight = { ...previousWeight, amount: '2500.0000000000002' }
  const removedOverride = { ...list.items[1], amount_override: '2' }
  const added = { ...list.items[1], ingredient_id: 4, ingredient_name: 'Zucker', amount: '3' }
  const unchanged = { ...previousWeight, ingredient_id: 5, ingredient_name: 'Hafer' }
  const { user } = open(listPath, () => [
    { ...list, items: [previousWeight, removedOverride, unchanged] },
  ])
  const originalGet = api.get.getMockImplementation()!
  api.get.mockImplementation(async (url: string) =>
    url === previewPath
      ? {
          data: {
            camp_id: camp.id,
            revision: 'preview',
            items: [nextWeight, added, unchanged],
            removed_overrides: [removedOverride],
          },
        }
      : originalGet(url),
  )

  await user.click(await screen.findByRole('button', { name: 'Neugenerierung prüfen' }))
  const preview = within(await screen.findByRole('region', { name: 'Vorschau der Neugenerierung' }))
  const full = preview.getByRole('heading', { name: 'Vollständige Vorschau' })
  for (const preceding of [
    preview.getByText('Menge geändert: 2500.0000000000001 g → 2500.0000000000002 g'),
    preview.getByText('Manuelle Menge bleibt erhalten: 0 g'),
    preview.getByText('Entfernt: 1 Pkg'),
    preview.getByText('Hinzugefügt: 3 Pkg'),
    preview.getByRole('heading', { name: 'Entfallende manuelle Anpassungen' }),
    preview.getByText('2 Pkg'),
  ]) {
    expectBefore(preceding, full)
  }
  const unchangedInPreview = preview.getByText('Hafer')
  expectBefore(full, unchangedInPreview)
  expect(
    within(unchangedInPreview.closest('li')!).getByText(/Manuelle Menge bleibt erhalten/),
  ).toBeVisible()
  const save = preview.getByRole('button', { name: 'Neugenerierung speichern' })
  expect(save).toBeDisabled()
  await user.click(
    preview.getByRole('checkbox', { name: 'Entfallende manuelle Anpassungen verwerfen' }),
  )
  expect(save).toBeEnabled()
  await user.click(preview.getByRole('button', { name: 'Abbrechen' }))
  expect(api.post).not.toHaveBeenCalled()
  expect(api.patch).not.toHaveBeenCalled()
  expect(screen.getByText('2 Pkg')).toBeVisible()
  expect(screen.queryByText('Zucker')).not.toBeInTheDocument()
})

it('reloads the saved list after an uncertain outcome and asks for fresh confirmation on conflict', async () => {
  let saved = list
  const { user } = open(listPath, () => [saved])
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
  expect(
    within(staged()).getByText('Manuelle Menge bleibt erhalten · Berechnet: 3000 g'),
  ).toBeVisible()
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
  const { user } = open(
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
  const { user } = open(listPath, () => [saved])
  api.patch.mockImplementation(async () => {
    saved = { ...list, items: [{ ...list.items[0], amount_override: '42' }, list.items[1]] }
    throw httpError(503, 'Antwort nicht verfügbar')
  })

  await user.click(await editAmounts())
  await user.clear(grams())
  await user.type(grams(), '42')
  await user.click(saveAmounts())

  expect(await screen.findByRole('alert')).toHaveTextContent('Speicherstatus der Menge ist unklar')
  expect(screen.getByText('42 g')).toBeVisible()
  expect(grams()).toHaveValue('42')
  expect(grams()).toBeDisabled()
  await user.click(saveAmounts())
  await user.click(screen.getByRole('button', { name: 'Abbrechen' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(await editAmounts()).toHaveFocus()
  expect(api.patch).toHaveBeenCalledTimes(1)
})
