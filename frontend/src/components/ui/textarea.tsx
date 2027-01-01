import { forwardRef, type ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const Textarea = forwardRef<HTMLTextAreaElement, ComponentProps<'textarea'>>(
  function Textarea({ className, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        className={cn(
          'mt-1 flex min-h-16 w-full rounded border border-stone-500 bg-white px-3 py-2 text-base placeholder:text-stone-500 focus-visible:border-forest disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
          className,
        )}
        {...props}
      />
    )
  },
)
