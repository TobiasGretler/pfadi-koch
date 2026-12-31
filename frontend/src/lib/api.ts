import axios, { type InternalAxiosRequestConfig } from 'axios'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export const api = axios.create({
  baseURL: `${(import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')}/api/v1`,
})
type Request = InternalAxiosRequestConfig & { generation?: number; retried?: boolean }
let generation = 0
let session: Session | null = null
let refreshing: Promise<void> | undefined

let invalidate: (() => void) | undefined

export function setApiSession(next: Session | null, onInvalid?: () => void) {
  invalidate = onInvalid
  if (session?.user.id !== next?.user.id) {
    generation++
    refreshing = undefined
  }
  session = next
}

function requireCurrent(config: Pick<Request, 'generation'>) {
  if (config.generation !== generation) throw new axios.CanceledError('Sitzung gewechselt')
}

api.interceptors.request.use(
  (config: Request) => {
    config.generation = generation
    if (session) config.headers.Authorization = `Bearer ${session.access_token}`
    return config
  },
  undefined,
  { synchronous: true },
)

async function endSession(current: Session) {
  // Local sign-out can fail before Supabase emits SIGNED_OUT.
  try {
    await supabase?.auth.signOut({ scope: 'local' })
  } finally {
    if (session === current) invalidate?.()
  }
}

export class SessionUnavailable extends Error {
  constructor(readonly cause: unknown) {
    super('Sitzung konnte nicht erneuert werden.')
  }
}

async function refresh(config: Pick<Request, 'generation'>) {
  const current = session
  if (!supabase || !current) throw new axios.CanceledError()
  let result
  try {
    result = await supabase.auth.refreshSession()
  } catch (cause) {
    requireCurrent(config)
    if (session !== current) return
    throw new SessionUnavailable(cause)
  }
  requireCurrent(config)
  if (session !== current) return
  const { data, error } = result
  if (error && ![400, 401, 403].includes(error.status ?? 0)) {
    throw new SessionUnavailable(error)
  }
  if (
    error ||
    data.session?.user.id !== current.user.id ||
    !data.session.user.email_confirmed_at ||
    !data.session.access_token
  ) {
    await endSession(current)
    throw new axios.CanceledError()
  }
  session = data.session
}

export function renewSession() {
  const config = { generation }
  refreshing ??= refresh(config).finally(() => {
    if (config.generation === generation) refreshing = undefined
  })
  return refreshing
}

api.interceptors.response.use(
  (response) => {
    requireCurrent(response.config as Request)
    return response
  },
  async (error: unknown) => {
    if (!axios.isAxiosError(error) || !error.config) throw error
    const config: Request = error.config
    requireCurrent(config)
    if (error.response?.status !== 401 || !session || !supabase) throw error

    const currentToken = config.headers.Authorization === `Bearer ${session.access_token}`
    if (config.retried) {
      if (currentToken) await endSession(session)
      throw error
    }
    // Another request or Supabase itself may already have rotated this token.
    if (refreshing || currentToken) {
      await renewSession()
      requireCurrent(config)
    }
    config.retried = true
    return api.request(config)
  },
)
