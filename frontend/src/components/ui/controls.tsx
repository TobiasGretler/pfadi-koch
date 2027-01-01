import {
  cloneElement,
  forwardRef,
  useId,
  type AriaAttributes,
  type ReactElement,
  type SelectHTMLAttributes,
} from 'react'
import { cn } from '@/lib/utils'

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...props }, ref) {
    return (
      <select
        ref={ref}
        className={cn(
          'mt-1 block h-11 w-full rounded border border-stone-500 bg-white px-3 py-2 text-base focus-visible:border-forest disabled:opacity-50 md:text-sm',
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
  children: ReactElement<AriaAttributes & { id?: string }>
}) {
  const generatedId = useId()
  const id = children.props.id ?? generatedId
  const errorId = `${id}-error`
  const description = children.props['aria-describedby']
  const descriptionIds = error ? [description, errorId].filter(Boolean).join(' ') : description
  return (
    <div className="text-sm font-medium text-stone-700">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, {
        id,
        'aria-invalid': error ? true : children.props['aria-invalid'],
        'aria-describedby': descriptionIds,
      })}
      {error && (
        <p id={errorId} className="mt-1 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
