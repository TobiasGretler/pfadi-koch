// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LegalPage } from './PublicPages'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})
it.each([true, false])(
  'provides contact details without authentication (privacy=%s)',
  (privacy) => {
    vi.stubEnv('VITE_OPERATOR_NAME', 'Lagerverein')
    vi.stubEnv('VITE_OPERATOR_ADDRESS', 'Dorf 1, 3000 Bern')
    vi.stubEnv('VITE_OPERATOR_EMAIL', 'kontakt@example.org')
    render(
      <MemoryRouter>
        <LegalPage privacy={privacy} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Lagerverein')).toBeTruthy()
    expect(screen.getByText('Dorf 1, 3000 Bern')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'kontakt@example.org' }).getAttribute('href')).toBe(
      'mailto:kontakt@example.org',
    )
    if (privacy) expect(screen.getByText(/Supabase Auth/)).toBeTruthy()
  },
)
it('flags incomplete publication details instead of inventing contact data', () => {
  vi.stubEnv('VITE_OPERATOR_EMAIL', '')
  render(
    <MemoryRouter>
      <LegalPage privacy={false} />
    </MemoryRouter>,
  )
  expect(screen.getByRole('status').textContent).toContain('nicht zur Veröffentlichung')
  expect(screen.queryByRole('link', { name: /@/ })).toBeNull()
})
