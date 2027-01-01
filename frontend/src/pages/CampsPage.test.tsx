// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { UnsavedChangesProvider } from '@/hooks/unsaved-changes'
import { CampEditPage, CampForm } from './CampForm'
import { CampsPage } from './CampsPage'

const api = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../lib/api', () => ({ api }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'owner' } } }) }))
vi.mock('../lib/toast', () => ({ useToast: () => vi.fn() }))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

const camp = {
  id: 3,
  name: 'Sola',
  location: 'Bern',
  start_date: '2027-06-16',
  end_date: '2027-06-18',
  headcount: 32,
}

function open(path = '/camps') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        element: (
          <UnsavedChangesProvider>
            <Outlet />
          </UnsavedChangesProvider>
        ),
        children: [
          { path: '/camps', element: <CampsPage /> },
          { path: '/camps/new', element: <CampForm /> },
          { path: '/camps/:id/edit', element: <CampEditPage /> },
        ],
      },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

it('groups dates separately from camp details without an edit warning on a new camp', () => {
  open('/camps/new')
  const form = within(screen.getByRole('form', { name: 'Neues Lager' }))
  expect(
    within(form.getByRole('region', { name: 'Lagerdetails' })).getByLabelText('Lagername'),
  ).toBeInTheDocument()
  const dates = within(form.getByRole('region', { name: 'Zeitraum' }))
  expect(dates.getByLabelText('Startdatum')).not.toHaveAccessibleDescription()
  expect(dates.getByLabelText('Enddatum')).not.toHaveAccessibleDescription()
})

it('loads an existing camp, rejects a reversed date range, and saves the corrected details', async () => {
  let saved = camp
  api.get.mockImplementation(async (path: string) => ({
    data: path === '/camps' ? [saved] : saved,
  }))
  api.patch.mockImplementation(async (_path: string, data: Partial<typeof camp>) => {
    saved = { ...saved, ...data }
    return { data: saved }
  })
  const user = open()
  await user.click(await screen.findByRole('link', { name: 'Lager bearbeiten' }))
  const editor = await screen.findByRole('form', { name: 'Lager bearbeiten' })
  const form = within(editor)
  expect(form.getByText('Sola')).toBeVisible()
  const navigation = within(form.getByRole('navigation', { name: 'Lagerbereich' }))
  expect(navigation.getByRole('link', { name: 'Menüplan' })).toHaveAttribute(
    'href',
    '/camps/3/menu',
  )
  expect(navigation.getByText('Lagerdetails')).toHaveAttribute('aria-current', 'page')
  const end = form.getByLabelText('Enddatum')
  expect(end).toHaveAccessibleDescription(/verschiebt auch die geplanten Mahlzeiten/)
  expect(form.getByLabelText('Anzahl Personen')).toHaveValue(32)
  await user.clear(end)
  await user.type(end, '2027-06-15')
  await user.click(screen.getByRole('button', { name: 'Änderungen speichern' }))
  expect(await screen.findByText('Das Enddatum darf nicht vor dem Startdatum liegen.')).toBeTruthy()
  expect(api.patch).not.toHaveBeenCalled()

  await user.clear(end)
  await user.type(end, '2027-06-20')
  await user.clear(screen.getByLabelText('Ort (optional)'))
  await user.click(screen.getByRole('button', { name: 'Änderungen speichern' }))
  expect(await screen.findByText(/20\.06\.2027.*32 Personen/)).toBeTruthy()
  expect(api.patch).toHaveBeenCalledWith('/camps/3', {
    location: null,
    end_date: '2027-06-20',
  })
})

it('warns about deleting the menu and shopping list, and changes nothing on cancel', async () => {
  api.get.mockResolvedValueOnce({ data: [camp] }).mockResolvedValue({ data: [] })
  api.delete.mockResolvedValue({ status: 204 })
  const user = open()
  await user.click(await screen.findByRole('button', { name: 'Lager löschen' }))
  const confirmation = screen.getByRole('group', { name: /Sola.*löschen/ })
  expect(within(confirmation).getByText(/Menüplan.*Einkaufsliste.*endgültig/)).toBeTruthy()
  const cancel = within(confirmation).getByRole('button', { name: 'Abbrechen' })
  expect(document.activeElement).toBe(cancel)
  await user.keyboard('{Enter}')
  expect(api.delete).not.toHaveBeenCalled()
  expect(screen.getByRole('heading', { name: 'Sola' })).toBeTruthy()

  const deleteCamp = screen.getByRole('button', { name: 'Lager löschen' })
  expect(document.activeElement).toBe(deleteCamp)
  await user.keyboard('{Enter}')
  await user.click(screen.getByRole('button', { name: 'Endgültig löschen' }))
  expect(await screen.findByText(/Noch keine Lager vorhanden/)).toBeTruthy()
  const newCamp = screen.getByRole('link', { name: 'Neues Lager' })
  await waitFor(() => expect(document.activeElement).toBe(newCamp))
  expect(api.delete).toHaveBeenCalledTimes(1)
  expect(api.delete).toHaveBeenCalledWith('/camps/3')
})
