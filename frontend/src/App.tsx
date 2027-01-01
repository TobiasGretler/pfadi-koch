import {
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
  useQueryClient,
  type Query,
} from '@tanstack/react-query'
import { renewSession, SessionUnavailable } from './lib/api'
import axios from 'axios'
import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Outlet,
  Route,
  RouterProvider,
  type RouterProviderProps,
} from 'react-router-dom'
import { UnsavedChangesProvider } from './hooks/unsaved-changes'
import { AuthProvider, useAuth } from './lib/auth'
import { ToastProvider, useToast } from './lib/toast'
import { ErrorBoundary, ErrorPage } from './components/ErrorBoundary'
import { Layout, Footer } from './components/Layout'
import { supabase } from './lib/supabase'
import { AuthPage } from './pages/AuthPage'
import { Dashboard } from './pages/Dashboard'
import { CampsPage } from './pages/CampsPage'
import { RecipesPage } from './pages/RecipesPage'
import { LegalPage, NotFound } from './pages/PublicPages'

const CampForm = lazy(() => import('./pages/CampForm').then((m) => ({ default: m.CampForm })))
const CampEditPage = lazy(() =>
  import('./pages/CampForm').then((m) => ({ default: m.CampEditPage })),
)
const RecipeForm = lazy(() => import('./pages/RecipeForm').then((m) => ({ default: m.RecipeForm })))
const RecipeViewPage = lazy(() =>
  import('./pages/RecipeViewPage').then((m) => ({ default: m.RecipeViewPage })),
)
const RecipeEditPage = lazy(() =>
  import('./pages/RecipeForm').then((m) => ({ default: m.RecipeEditPage })),
)
const MenuPage = lazy(() => import('./pages/MenuPage').then((m) => ({ default: m.MenuPage })))
const MenuIndexPage = lazy(() =>
  import('./pages/MenuPage').then((m) => ({ default: m.MenuIndexPage })),
)
const ShoppingListsPage = lazy(() =>
  import('./pages/ShoppingListsPage').then((m) => ({ default: m.ShoppingListsPage })),
)

function canRetry(error: unknown) {
  return (
    error instanceof SessionUnavailable ||
    (axios.isAxiosError(error) &&
      !axios.isCancel(error) &&
      (!error.response || error.response.status >= 500))
  )
}

function failedRead(query: Query) {
  return query.isActive() && query.state.fetchStatus === 'idle' && canRetry(query.state.error)
}

function Recovery() {
  const client = useQueryClient()
  const cache = client.getQueryCache()
  const failed = useSyncExternalStore(
    useCallback((notify) => cache.subscribe(notify), [cache]),
    () => cache.getAll().some(failedRead),
  )
  const [needsSession, setNeedsSession] = useState(false)
  const [pending, setPending] = useState(false)
  useEffect(
    () =>
      client.getMutationCache().subscribe((event) => {
        if (event.type !== 'updated') return
        if (event.action.type === 'error' && event.action.error instanceof SessionUnavailable)
          setNeedsSession(true)
        if (event.action.type === 'success') setNeedsSession(false)
      }),
    [client],
  )

  async function retry() {
    setPending(true)
    try {
      if (needsSession) {
        await renewSession()
        setNeedsSession(false)
      }
      await client.refetchQueries({ predicate: failedRead })
    } catch (error) {
      if (!(error instanceof SessionUnavailable) && !axios.isCancel(error)) throw error
    } finally {
      setPending(false)
    }
  }
  if (!failed && !needsSession) return null
  return (
    <div role="alert" className="bg-red-50 p-4 text-center text-red-900">
      {needsSession
        ? 'Die Sitzung konnte nicht erneuert werden. Bitte speichere nach der Erneuerung nochmals.'
        : 'Daten konnten nicht geladen werden. Bitte prüfe deine Verbindung.'}{' '}
      <button disabled={pending} className="font-semibold underline" onClick={retry}>
        Erneut versuchen
      </button>
    </div>
  )
}

export function ProtectedRoute() {
  const { session, loading } = useAuth()
  if (loading)
    return (
      <p className="p-8" role="status">
        Sitzung wird geladen …
      </p>
    )
  return session ? (
    <>
      <Recovery key={session.user.id} />
      <Outlet key={`page-${session.user.id}`} />
    </>
  ) : (
    <Navigate to="/login" replace />
  )
}
export function GuestRoute({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  if (loading)
    return (
      <p className="p-8" role="status">
        Sitzung wird geladen …
      </p>
    )
  return session ? <Navigate to="/" replace /> : <>{children}</>
}
function Providers() {
  const toast = useToast()
  const [client] = useState(() => {
    function report(error: Error, errorMessage?: unknown) {
      if (axios.isCancel(error)) return
      const message =
        axios.isAxiosError(error) && error.response?.status === 401
          ? 'Deine Sitzung ist ungültig oder abgelaufen. Bitte melde dich erneut an.'
          : typeof errorMessage === 'function'
            ? errorMessage(error)
            : undefined
      if (message === false) return
      toast(
        message ?? 'Die Anfrage konnte nicht abgeschlossen werden. Bitte versuche es erneut.',
        true,
      )
    }
    return new QueryClient({
      queryCache: new QueryCache({
        onError: (error) => {
          if (!canRetry(error)) report(error)
        },
      }),
      mutationCache: new MutationCache({
        onError: (error, _variables, _context, mutation) => {
          if (!(error instanceof SessionUnavailable)) report(error, mutation.meta?.errorMessage)
        },
      }),
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
    })
  })
  useEffect(() => () => client.clear(), [client])
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    </QueryClientProvider>
  )
}

function ConfigurationError() {
  return (
    <>
      <main className="mx-auto max-w-xl px-6 py-12">
        <h1 className="text-2xl font-bold">Pfadi Koch ist noch nicht eingerichtet</h1>
        <p className="mt-4">
          Bitte konfiguriere VITE_SUPABASE_URL und VITE_SUPABASE_ANON_KEY mit der Projekt-URL und
          dem öffentlichen Schlüssel von Supabase.
        </p>
      </main>
      <Footer />
    </>
  )
}

const routes = createRoutesFromElements(
  <Route errorElement={<ErrorPage />}>
    <Route path="/impressum" element={<LegalPage privacy={false} />} />
    <Route path="/datenschutz" element={<LegalPage privacy />} />
    {supabase ? (
      <Route element={<Providers />}>
        <Route
          path="/login"
          element={
            <GuestRoute>
              <AuthPage key="login" register={false} />
            </GuestRoute>
          }
        />
        <Route
          path="/register"
          element={
            <GuestRoute>
              <AuthPage key="register" register />
            </GuestRoute>
          }
        />
        <Route element={<ProtectedRoute />}>
          <Route
            element={
              <UnsavedChangesProvider>
                <Layout />
              </UnsavedChangesProvider>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="/camps" element={<CampsPage />} />
            <Route path="/camps/new" element={<CampForm />} />
            <Route path="/camps/:id/edit" element={<CampEditPage />} />
            <Route path="/menus" element={<MenuIndexPage />} />
            <Route path="/camps/:id/menu" element={<MenuPage />} />
            <Route path="/recipes" element={<RecipesPage />} />
            <Route path="/recipes/new" element={<RecipeForm />} />
            <Route path="/recipes/:id" element={<RecipeViewPage />} />
            <Route path="/recipes/:id/edit" element={<RecipeEditPage />} />
            <Route path="/shopping-lists" element={<ShoppingListsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    ) : (
      <Route path="*" element={<ConfigurationError />} />
    )}
  </Route>,
)

export function App() {
  const [router, setRouter] = useState<RouterProviderProps['router'] | null>(null)
  useLayoutEffect(() => {
    const next = createBrowserRouter(routes)
    setRouter(next)
    return () => next.dispose()
  }, [])
  return (
    <ErrorBoundary>
      <ToastProvider>{router && <RouterProvider router={router} />}</ToastProvider>
    </ErrorBoundary>
  )
}
