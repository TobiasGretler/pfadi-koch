// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { App } from './App'
import { AuthProvider } from './lib/auth'
import { api } from './lib/api'

const auth = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  getSession: vi.fn(),
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  refreshSession: vi.fn(),
}))
vi.mock('./lib/supabase', () => ({ supabase: { auth } }))

const owner = {
  access_token: 'initial',
  user: { id: 'first', email: 'koch@example.org', email_confirmed_at: '2026-01-01' },
}
const refreshed = { ...owner, access_token: 'renewed' }
const other = {
  access_token: 'other',
  user: { ...owner.user, id: 'second', email: 'neu@example.org' },
}
type Session = typeof owner | null
let emit: (event: string, session: Session) => void
const originalAdapter = api.defaults.adapter

function response(config: InternalAxiosRequestConfig, status = 200) {
  const result = { config, status, statusText: String(status), headers: {}, data: [] }
  if (status >= 400) throw new AxiosError('API error', undefined, config, undefined, result)
  return result
}

function open(path: string, session: Session = null) {
  window.history.replaceState(null, '', path)
  auth.getSession.mockResolvedValue({ data: { session }, error: null })
  render(<App />)
  return userEvent.setup()
}

beforeEach(() => {
  auth.onAuthStateChange.mockImplementation((callback) => {
    emit = callback
    return { data: { subscription: { unsubscribe: vi.fn() } } }
  })
  auth.signOut.mockImplementation(async () => {
    emit('SIGNED_OUT', null)
    return { error: null }
  })
  api.defaults.adapter = async (config) => response(config)
})
afterEach(() => {
  cleanup()
  api.defaults.adapter = originalAdapter
  vi.resetAllMocks()
})

describe('Anmeldung und Registrierung', () => {
  it('explains what Pfadi Koch does before visitors choose how to continue', async () => {
    const user = open('/')
    await screen.findByRole('heading', { name: 'Lagerküche planen', level: 1 })
    expect(screen.getByText(/Menüplan.*automatisch.*Einkaufsliste/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Anmelden' })).toBeTruthy()

    await user.click(screen.getByRole('link', { name: 'Konto erstellen' }))
    await screen.findByRole('heading', { name: 'Konto erstellen', level: 1 })
    expect(screen.getByLabelText('Passwort').getAttribute('aria-describedby')).toBe(
      screen.getByText('Mindestens 8 Zeichen.').id,
    )
    expect(screen.getByText(/Bestätige deine E-Mail-Adresse, bevor du dich anmeldest/)).toBeTruthy()
  })

  it('redirects private visits, signs in, then signs out and protects the previous page', async () => {
    const user = open('/recipes')
    await user.type(await screen.findByLabelText('E-Mail'), owner.user.email)
    await user.type(screen.getByLabelText('Passwort'), 'sicheres-passwort')
    auth.signInWithPassword.mockImplementation(async () => {
      emit('SIGNED_IN', owner)
      return { data: { user: owner.user, session: owner }, error: null }
    })
    await user.click(screen.getByRole('button', { name: 'Anmelden' }))
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: owner.user.email,
      password: 'sicheres-passwort',
    })
    await screen.findByRole('navigation')
    expect(window.location.pathname).toBe('/')
    await user.click(screen.getByRole('button', { name: 'Abmelden' }))
    await screen.findByRole('heading', { name: 'Willkommen zurück' })
    expect(window.location.pathname).toBe('/login')
    expect(screen.queryByRole('navigation')).toBeNull()
  })

  it('does not disclose account details on a rejected login', async () => {
    const user = open('/login')
    auth.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { status: 400, message: 'Unknown account' },
    })
    await user.type(await screen.findByLabelText('E-Mail'), owner.user.email)
    await user.type(screen.getByLabelText('Passwort'), 'falsches-passwort')
    await user.click(screen.getByRole('button', { name: 'Anmelden' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Anmeldung nicht möglich/)
    expect(
      within(screen.getByRole('form', { name: 'Willkommen zurück' })).getByText(
        /Anmeldung nicht möglich/,
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/Unknown account/)).toBeNull()
    expect(window.location.pathname).toBe('/login')
  })

  it('clears validation and registration confirmation when navigating back to login', async () => {
    const user = open('/register')
    await user.click(await screen.findByRole('button', { name: 'Registrieren' }))
    const validation = await screen.findByText(/gültige E-Mail-Adresse/)
    const email = screen.getByRole('textbox', { name: 'E-Mail' })
    expect(email.getAttribute('aria-invalid')).toBe('true')
    expect(email.getAttribute('aria-describedby')).toBe(validation.id)
    await user.click(screen.getByRole('link', { name: 'Anmelden' }))
    expect(screen.queryByText(/gültige E-Mail-Adresse/)).toBeNull()
    await user.click(screen.getByRole('link', { name: 'Konto erstellen' }))
    await user.type(screen.getByLabelText('E-Mail'), owner.user.email)
    await user.type(screen.getByLabelText('Passwort'), 'mein-passwort')
    await user.type(screen.getByLabelText('Passwort bestätigen'), 'mein-passwort')
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null })
    await user.click(screen.getByRole('button', { name: 'Registrieren' }))
    const confirmation = await screen.findByRole('heading', { name: 'Prüfe dein E-Mail-Postfach' })
    expect(document.activeElement).toBe(confirmation)
    expect(screen.getByText(/Bestätigungslink/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Registrieren' })).toBeNull()
    expect(auth.signUp).toHaveBeenCalledWith({
      email: owner.user.email,
      password: 'mein-passwort',
      options: { emailRedirectTo: `${window.location.origin}/login` },
    })
    expect(auth.signOut).not.toHaveBeenCalled()
    await user.click(screen.getByRole('link', { name: 'Zur Anmeldung' }))
    expect(screen.queryByText(/Bestätigungslink/)).toBeNull()
    expect((screen.getByLabelText('Passwort') as HTMLInputElement).value).toBe('')
    expect(screen.queryByLabelText('Passwort bestätigen')).toBeNull()
    expect(screen.getByRole('button', { name: 'Anmelden' })).toBeTruthy()
  })

  it('allows an email verification event to supersede a pending initial session lookup', async () => {
    auth.getSession.mockImplementationOnce(async () => {
      emit('SIGNED_IN', owner)
      return { data: { session: null }, error: null }
    })
    open('/login')
    await screen.findByRole('navigation')
    expect(window.location.pathname).toBe('/')
  })

  it.each(['rejected', 'returned'])(
    'retries a %s session lookup error without redirecting',
    async (failure) => {
      if (failure === 'rejected')
        auth.getSession.mockImplementationOnce(async () => {
          emit('INITIAL_SESSION', null)
          throw new TypeError('offline')
        })
      else
        auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: { status: 503 } })
      const user = open('/camps/new', owner)
      await user.click(await screen.findByRole('button', { name: 'Erneut versuchen' }))
      await screen.findByLabelText('Lagername')
      expect(window.location.pathname).toBe('/camps/new')
      expect(auth.signOut).not.toHaveBeenCalled()
    },
  )

  it('does not grant access to an unconfirmed account', async () => {
    open('/camps', { ...owner, user: { ...owner.user, email_confirmed_at: '' } })
    await screen.findByRole('heading', { name: 'Willkommen zurück' })
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})

describe('Private sessions', () => {
  it('refreshes concurrent requests once and retries with the new token', async () => {
    open('/camps/new', owner)
    await screen.findByRole('navigation')
    const calls: string[] = []
    api.defaults.adapter = async (config) => {
      calls.push(`${config.method} ${config.headers.Authorization}`)
      return response(config, config.headers.Authorization === 'Bearer renewed' ? 200 : 401)
    }
    auth.refreshSession.mockImplementation(async () => {
      emit('TOKEN_REFRESHED', refreshed)
      return { data: { session: refreshed }, error: null }
    })
    await act(async () => {
      await Promise.all([api.get('/camps'), api.post('/recipes', { title: 'Brot' })])
    })
    expect(auth.refreshSession).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([
      'get Bearer initial',
      'post Bearer initial',
      'get Bearer renewed',
      'post Bearer renewed',
    ])
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it.each(['invalid refresh token', 'rejected retry'])(
    'ends the local session after %s',
    async (reason) => {
      const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => response(config, 401))
      api.defaults.adapter = adapter
      auth.refreshSession.mockResolvedValue(
        reason === 'invalid refresh token'
          ? { data: { session: null }, error: { status: 400 } }
          : { data: { session: refreshed }, error: null },
      )
      open('/login', owner)
      await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' }))
      await screen.findByRole('heading', { name: 'Willkommen zurück' })
      expect(auth.refreshSession).toHaveBeenCalledTimes(1)
      expect(adapter).toHaveBeenCalledTimes(reason === 'invalid refresh token' ? 1 : 2)
      expect(screen.queryByRole('navigation')).toBeNull()
    },
  )

  it.each([
    null,
    other,
    { ...owner, user: { ...owner.user, email_confirmed_at: '' } },
    { ...owner, access_token: '' },
  ])('clears an invalid refresh result without an explicit error: %j', async (session) => {
    if (!session) auth.signOut.mockResolvedValueOnce({ error: { status: 503 } })
    auth.refreshSession.mockResolvedValue({ data: { session }, error: null })
    api.defaults.adapter = async (config) => response(config, 401)
    open('/', owner)
    await screen.findByRole('heading', { name: 'Willkommen zurück' })
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(screen.queryByRole('navigation')).toBeNull()
  })

  it.each([refreshed, other])(
    'ignores a stale empty refresh after a new session: %j',
    async (next) => {
      open('/camps/new', owner)
      await screen.findByRole('navigation')
      auth.refreshSession.mockImplementationOnce(async () => {
        emit(next === other ? 'SIGNED_IN' : 'TOKEN_REFRESHED', next)
        return { data: { session: null }, error: null }
      })
      api.defaults.adapter = async (config) =>
        response(config, config.headers.Authorization === 'Bearer initial' ? 401 : 200)
      await act(async () => {
        const request = api.get('/camps')
        if (next === other)
          expect(axios.isCancel(await request.catch((error: unknown) => error))).toBe(true)
        else expect((await request).config.headers.Authorization).toBe('Bearer renewed')
      })
      expect(auth.signOut).not.toHaveBeenCalled()
      expect((await api.get('/camps')).config.headers.Authorization).toBe(
        `Bearer ${next.access_token}`,
      )
    },
  )

  it('renews the session without resubmitting a failed form', async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => response(config, 401))
    api.defaults.adapter = adapter
    auth.refreshSession
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce({ data: { session: refreshed }, error: null })
    const user = open('/camps/new', owner)
    await user.type(await screen.findByLabelText('Lagername'), 'Sommerlager')
    await user.type(screen.getByLabelText('Startdatum'), '2027-07-01')
    await user.type(screen.getByLabelText('Enddatum'), '2027-07-10')
    await user.click(screen.getByRole('button', { name: 'Lager erstellen' }))
    await user.click(await screen.findByRole('button', { name: 'Erneut versuchen' }))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Erneut versuchen' })).toBeNull(),
    )
    expect(adapter).toHaveBeenCalledTimes(1)
    expect(screen.getByDisplayValue('Sommerlager')).toBeTruthy()
    api.defaults.adapter = async (config) => response(config)
    expect((await api.get('/camps')).config.headers.Authorization).toBe('Bearer renewed')
  })

  it.each(['API unavailable', 'auth unavailable', 'network down'])(
    'keeps the session during an outage: %s',
    async (cause) => {
      api.defaults.adapter = async (config) =>
        response(config, cause === 'API unavailable' ? 503 : 401)
      if (cause === 'network down') auth.refreshSession.mockRejectedValue(new TypeError('network'))
      else
        auth.refreshSession.mockResolvedValue({ data: { session: null }, error: { status: 503 } })
      const user = open('/camps', owner)
      await screen.findByRole('alert')
      expect(screen.getByRole('navigation')).toBeTruthy()
      expect(auth.signOut).not.toHaveBeenCalled()
      expect(auth.refreshSession).toHaveBeenCalledTimes(cause === 'API unavailable' ? 0 : 1)
      auth.refreshSession.mockResolvedValue({ data: { session: refreshed }, error: null })
      api.defaults.adapter = async (config) =>
        response(
          config,
          cause === 'API unavailable' || config.headers.Authorization === 'Bearer renewed'
            ? 200
            : 401,
        )
      await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
      await screen.findByText(/Noch keine Lager vorhanden/)
      expect(screen.queryByRole('alert')).toBeNull()
      expect(auth.signOut).not.toHaveBeenCalled()
    },
  )

  it('drops cached data on external sign-out and account switches but not token rotation', async () => {
    const client = new QueryClient()
    auth.getSession.mockResolvedValue({ data: { session: owner }, error: null })
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <p>App</p>
        </AuthProvider>
      </QueryClientProvider>,
    )
    act(() => emit('SIGNED_IN', owner))
    client.setQueryData(['private'], 'Lager A')
    act(() => emit('TOKEN_REFRESHED', refreshed))
    expect(client.getQueryData(['private'])).toBe('Lager A')
    act(() => emit('SIGNED_IN', other))
    expect(client.getQueryData(['private'])).toBeUndefined()
    client.setQueryData(['private'], 'Lager B')
    act(() => emit('SIGNED_OUT', null))
    expect(client.getQueryData(['private'])).toBeUndefined()
  })

  it.each([200, 401])(
    'discards previous form data and pending responses (%i) on account switch',
    async (status) => {
      const user = open('/camps/new', owner)
      await user.type(await screen.findByLabelText('Lagername'), 'Privates Lager')
      const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
        emit('SIGNED_IN', other)
        return response(config, status)
      })
      api.defaults.adapter = adapter
      await act(async () => {
        const result = await api
          .post('/camps', { name: 'Privates Lager' })
          .catch((error: unknown) => error)
        expect(axios.isCancel(result)).toBe(true)
      })
      expect(adapter).toHaveBeenCalledTimes(1)
      expect(auth.refreshSession).not.toHaveBeenCalled()
      expect(auth.signOut).not.toHaveBeenCalled()
      expect(screen.queryByDisplayValue('Privates Lager')).toBeNull()
    },
  )
})

it('shows only Menüplan as current for camp menus and links to the menu index', async () => {
  api.defaults.adapter = async (config) => response(config, 404)
  const user = open('/camps/1/menu', owner)
  const nav = within(await screen.findByRole('navigation'))
  const menu = nav.getByRole('link', { name: 'Menüplan', current: 'page' })
  expect(nav.getByRole('link', { name: 'Lager' }).getAttribute('aria-current')).toBeNull()
  await user.click(menu)
  expect(window.location.pathname).toBe('/menus')
  expect(nav.getByRole('link', { name: 'Menüplan', current: 'page' })).toBeTruthy()
})

it('offers a public way back from unknown routes', async () => {
  const user = open('/unknown')
  await screen.findByRole('heading', { name: 'Seite nicht gefunden' })
  await user.click(screen.getByRole('link', { name: 'Zur Startseite' }))
  await screen.findByRole('heading', { name: 'Willkommen zurück' })
})
