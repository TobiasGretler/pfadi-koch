import { type ReactNode, useId } from 'react'
import { Link } from 'react-router-dom'

export function NotebookDocument({
  backTo,
  backLabel,
  children,
}: {
  backTo: string
  backLabel: string
  children: ReactNode
}) {
  return (
    <div className="max-w-3xl">
      <Link to={backTo} className="text-sm font-semibold text-forest underline">
        ← {backLabel}
      </Link>
      <div className="mt-3 rounded-2xl border bg-white px-4 py-5 sm:px-8 sm:py-7">{children}</div>
    </div>
  )
}

export function NotebookHeader({
  id,
  title,
  action,
  children,
}: {
  id?: string
  title: string
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <header>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 id={id} className="min-w-0 break-words text-2xl font-bold sm:text-3xl">
          {title}
        </h1>
        {action}
      </div>
      {children}
    </header>
  )
}

export function NotebookSection({
  id,
  title,
  children,
}: {
  id?: string
  title: string
  children: ReactNode
}) {
  const generatedId = useId()
  const headingId = id ?? generatedId
  return (
    <section aria-labelledby={headingId} className="mt-6 space-y-3 border-t pt-5">
      <h2 id={headingId} className="text-xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  )
}

export function NotebookActions({ children }: { children: ReactNode }) {
  return <footer className="mt-6 space-y-3 border-t pt-5">{children}</footer>
}
