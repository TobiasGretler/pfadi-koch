import { forwardRef, type ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const Input = forwardRef<HTMLInputElement, ComponentProps<'input'>>(function Input(
  { className, type, ...props },
  ref,
) {
  return (
    <input
      type={type}
      ref={ref}
      className={cn(
        'mt-1 flex h-11 w-full rounded border border-stone-500 bg-white px-3 py-2 text-base placeholder:text-stone-500 focus-visible:border-forest disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        className,
      )}
      {...props}
    />
  )
})
