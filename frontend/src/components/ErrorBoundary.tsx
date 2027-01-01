import { Component, type ReactNode } from 'react'

export function ErrorPage() {
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-bold">Etwas ist schiefgelaufen</h1>
      <p className="mt-3">Bitte lade die Seite erneut oder versuche es später nochmals.</p>
      <a className="mt-4 inline-block underline" href="/">
        Zur Startseite
      </a>
    </main>
  )
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <ErrorPage /> : this.props.children
  }
}
