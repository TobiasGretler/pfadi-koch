// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../App'

vi.hoisted(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'invalid url')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_test')
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

it('explains setup without blocking public legal pages', async () => {
  const user = userEvent.setup()
  window.history.replaceState(null, '', '/login')
  render(<App />)
  await screen.findByText(/VITE_SUPABASE_URL/)
  expect(screen.getByText(/VITE_SUPABASE_ANON_KEY/)).toBeTruthy()
  await user.click(screen.getByRole('link', { name: 'Datenschutz' }))
  expect(screen.getByRole('heading', { name: 'Datenschutz' })).toBeTruthy()
  await user.click(screen.getByRole('link', { name: 'Impressum' }))
  expect(screen.getByRole('heading', { name: 'Impressum' })).toBeTruthy()
})

it.each(['', 'invalid key', 'sb_secret_private'])(
  'refuses an invalid public key (%s)',
  async (key) => {
    vi.resetModules()
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', key)
    const { supabase } = await import('./supabase')
    expect(supabase).toBeNull()
  },
)
