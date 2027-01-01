import { Suspense } from 'react'
import { NavLink, Link, Outlet, useMatch } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useToast } from '../lib/toast'
import { Button } from '@/components/ui/button'
import { useUnsavedChanges } from '@/hooks/unsaved-changes'

export function Footer() {
  return (
    <footer className="flex flex-wrap justify-center gap-5 py-6 text-xs text-stone-500">
      <Link className="hover:underline" to="/impressum">
        Impressum
      </Link>
      <Link className="hover:underline" to="/datenschutz">
        Datenschutz
      </Link>
    </footer>
  )
}
export function Layout() {
  const toast = useToast()
  const { confirmDiscard } = useUnsavedChanges(false)
  const campMenu = useMatch('/camps/:id/menu')
  const menus = useMatch('/menus')
  const camps = useMatch('/camps/*')
  const menuActive = Boolean(campMenu || menus)
  const campActive = Boolean(camps && !campMenu)
  async function logout() {
    if (!supabase) return
    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
    } catch {
      toast('Abmelden nicht möglich. Bitte versuche es erneut.', true)
    }
  }
  return (
    <div className="flex min-h-screen flex-col">
      <a
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:bg-white focus:px-4 focus:underline"
        href="#main-content"
      >
        Zum Inhalt
      </a>
      <header className="border-t-4 border-t-forest border-b bg-white">
        <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto] items-center gap-x-3 px-4 sm:px-8 lg:grid-cols-[auto_1fr_auto] lg:gap-x-10">
          <Link
            to="/"
            className="wordmark col-start-1 row-start-1 py-2 text-xl font-bold text-forest"
          >
            Pfadi Koch
          </Link>
          <nav
            aria-label="Hauptnavigation"
            className="col-span-2 col-start-1 row-start-2 flex flex-wrap items-center gap-x-4 lg:col-span-1 lg:col-start-2 lg:row-start-1"
          >
            <NavLink end to="/" className={navClass}>
              Übersicht
            </NavLink>
            <NavLink to="/recipes" className={navClass}>
              Rezepte
            </NavLink>
            <Link
              to="/camps"
              aria-current={campActive ? 'page' : undefined}
              className={navClass({ isActive: campActive })}
            >
              Lager
            </Link>
            <Link
              to="/menus"
              aria-current={menuActive ? 'page' : undefined}
              className={navClass({ isActive: menuActive })}
            >
              Menüplan
            </Link>
            <NavLink to="/shopping-lists" className={navClass}>
              Einkaufslisten
            </NavLink>
          </nav>
          <Button
            variant="ghost"
            className="col-start-2 row-start-1 justify-self-end px-2 text-stone-700 underline decoration-stone-400 underline-offset-4 lg:col-start-3"
            onClick={() => confirmDiscard(() => void logout())}
          >
            Abmelden
          </Button>
        </div>
      </header>
      <div className="flex min-w-0 flex-1 flex-col">
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 [overflow-wrap:anywhere] sm:px-8 sm:py-12"
        >
          <Suspense fallback={<p role="status">Seite wird geladen …</p>}>
            <Outlet />
          </Suspense>
        </main>
        <Footer />
      </div>
    </div>
  )
}
function navClass({ isActive }: { isActive: boolean }) {
  return `flex min-h-11 items-center whitespace-nowrap border-b-2 py-2 text-sm ${isActive ? 'border-forest font-semibold text-forest' : 'border-transparent text-stone-700 hover:border-stone-500'}`
}
