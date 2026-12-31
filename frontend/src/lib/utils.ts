import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function changedFields<T extends object>(
  values: T,
  dirty: Partial<Record<keyof T, unknown>>,
): Partial<T> {
  const changed: Partial<T> = {}
  for (const field of Object.keys(values) as (keyof T)[]) {
    if (dirty[field]) changed[field] = values[field]
  }
  return changed
}
