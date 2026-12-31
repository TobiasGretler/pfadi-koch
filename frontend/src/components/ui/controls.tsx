import { forwardRef, type ReactNode, type SelectHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...props }, ref) {
    return (
      <select
        ref={ref}
        className={cn(
          'mt-1 block h-11 w-full rounded border border-stone-300 bg-white px-3 py-2 text-base focus-visible:border-forest disabled:opacity-50 md:text-sm',
          className,
        )}
        {...props}
      />
    )
  },
)

export function Field({
  label,
  error,
  children,
}: {
  label: string
  error?: string
  children: ReactNode
}) {
  return (
    <label className="block text-sm font-medium text-stone-700">
      {label}
      {children}
      {error && (
        <span className="mt-1 block text-sm text-red-700" role="alert">
          {error}
        </span>
      )}
    </label>
  )
}
