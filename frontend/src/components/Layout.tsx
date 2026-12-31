import { Suspense } from 'react'
import { NavLink, Link, Outlet, useMatch } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useToast } from '../lib/toast'
import { Button } from '@/components/ui/button'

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
    <div className="min-h-screen md:flex">
      <aside className="grid grid-cols-[1fr_auto] items-center bg-forest text-white md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:items-stretch">
        <Link to="/" className="px-6 py-5 text-xl font-bold tracking-tight">
          ◒ Pfadi Koch
        </Link>
        <nav
          aria-label="Hauptnavigation"
          className="col-span-2 row-start-2 flex flex-wrap justify-center gap-1 px-2 pb-3 md:flex-col md:flex-nowrap md:justify-start md:overflow-y-auto md:px-3"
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
          className="m-4 bg-white/10 hover:bg-white/20 md:mt-auto"
          onClick={() => void logout()}
        >
          Abmelden
        </Button>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 [overflow-wrap:anywhere] sm:px-10 sm:py-12">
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
  return `flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-white text-forest' : 'text-white/85 hover:bg-white/10'}`
}
