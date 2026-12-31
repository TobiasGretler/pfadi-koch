import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { useQueryClient } from '@tanstack/react-query'
import { setApiSession } from './api'

type AuthState = { session: Session | null; loading: boolean }
const AuthContext = createContext<AuthState>({ session: null, loading: true })
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true })
  const client = useQueryClient()
  const [lookupFailed, setLookupFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!supabase) return
    let active = true
    let receivedEvent = false
    let owner: string | undefined
    function update(candidate: Session | null) {
      if (!active) return
      const session = candidate?.user.email_confirmed_at ? candidate : null
      setApiSession(session, session ? () => update(null) : undefined)
      if (owner && owner !== session?.user.id) client.clear()
      owner = session?.user.id
      setLookupFailed(false)
      setState({ session, loading: false })
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // A failed initial lookup can also produce an empty INITIAL_SESSION event.
      if (event === 'INITIAL_SESSION' && (!session || receivedEvent)) return
      receivedEvent = true
      update(session)
    })
    void supabase.auth.getSession().then(
      ({ data, error }) => {
        if (!active || receivedEvent) return
        if (error) setLookupFailed(true)
        else update(data.session)
      },
      () => {
        if (active && !receivedEvent) setLookupFailed(true)
      },
    )
    return () => {
      active = false
      subscription.unsubscribe()
      setApiSession(null)
    }
  }, [client, attempt])
  if (lookupFailed)
    return (
      <div role="alert" className="p-8">
        Die Sitzung konnte nicht geladen werden. Bitte prüfe deine Verbindung.{' '}
        <button
          className="font-semibold underline"
          onClick={() => {
            setLookupFailed(false)
            setAttempt((value) => value + 1)
          }}
        >
          Erneut versuchen
        </button>
      </div>
    )
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}
export const useAuth = () => useContext(AuthContext)
