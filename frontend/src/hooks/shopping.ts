import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { ShoppingList } from '../lib/contracts'
import { useToast } from '../lib/toast'
import type { components } from '../types/api'
import { campKeys, shoppingListKeys } from './resources'

type Schemas = components['schemas']
export type ShoppingItem = Schemas['ShoppingItemResponse']
export type ShoppingPreview = Schemas['ShoppingListPreviewResponse']
type GenerateInput = Schemas['ShoppingListGenerate']
type OverrideInput = Schemas['ShoppingItemUpdate']

const shoppingPath = '/shopping-lists'
const campPath = (camp: number) => `${shoppingPath}/camps/${camp}`

function shoppingStatus(error: unknown) {
  return axios.isAxiosError(error) ? error.response?.status : undefined
}

export function isShoppingConflict(error: unknown) {
  return shoppingStatus(error) === 409
}

export function isShoppingMissing(error: unknown) {
  return shoppingStatus(error) === 404
}

export function isShoppingOutcomeUnknown(error: unknown) {
  if (!error || axios.isCancel(error)) return false
  const status = shoppingStatus(error)
  return status === undefined || status < 400 || status === 408 || status >= 500
}

export function shoppingError(error: unknown, fallback: string) {
  if (
    axios.isAxiosError<{ detail?: unknown }>(error) &&
    typeof error.response?.data?.detail === 'string'
  )
    return error.response.data.detail
  return fallback
}

// These errors are presented alongside the action instead of duplicated as toasts.
const inlineErrors = { errorMessage: () => false }

function refreshAfterError(query: QueryClient, owner: string, error: unknown, write = false) {
  if (isShoppingMissing(error))
    return Promise.all([
      query.invalidateQueries({ queryKey: campKeys.user(owner) }),
      query.invalidateQueries({ queryKey: shoppingListKeys.user(owner) }),
    ])
  if (write && (isShoppingConflict(error) || isShoppingOutcomeUnknown(error)))
    return query.invalidateQueries({ queryKey: shoppingListKeys.user(owner) })
}

export function useShoppingLists() {
  const { session } = useAuth()
  return useQuery({
    queryKey: shoppingListKeys.user(session?.user.id ?? ''),
    queryFn: ({ signal }) => api.get<ShoppingList[]>(shoppingPath, { signal }).then((r) => r.data),
    enabled: !!session,
  })
}

export function useShoppingPreview(camp: number) {
  const query = useQueryClient()
  const { session } = useAuth()
  const owner = session?.user.id ?? ''
  // Preview is fetched only on explicit request and must not silently change during review.
  return useMutation({
    meta: inlineErrors,
    mutationFn: () => api.get<ShoppingPreview>(`${campPath(camp)}/preview`).then((r) => r.data),
    onError: (error) => refreshAfterError(query, owner, error),
  })
}

export function useGenerateShoppingList(camp: number) {
  const query = useQueryClient()
  const toast = useToast()
  const { session } = useAuth()
  const owner = session?.user.id ?? ''
  const key = shoppingListKeys.user(owner)
  return useMutation({
    meta: inlineErrors,
    retry: false,
    mutationFn: (data: GenerateInput) =>
      api.post<ShoppingList>(`${campPath(camp)}/generate`, data).then((r) => r.data),
    onSuccess: (list, input) => {
      toast(input.revision ? 'Einkaufsliste gespeichert.' : 'Einkaufsliste generiert.')
      query.setQueryData<ShoppingList[]>(key, (lists) => {
        if (!lists) return undefined
        return lists.some(({ id }) => id === list.id)
          ? lists.map((current) => (current.id === list.id ? list : current))
          : [...lists, list]
      })
      return query.invalidateQueries({ queryKey: key })
    },
    onError: (error) => refreshAfterError(query, owner, error, true),
  })
}

export function useUpdateShoppingItem(list: number) {
  const query = useQueryClient()
  const { session } = useAuth()
  const owner = session?.user.id ?? ''
  const key = shoppingListKeys.user(owner)
  return useMutation({
    meta: inlineErrors,
    retry: false,
    mutationFn: ({
      ingredient,
      unit,
      data,
    }: {
      ingredient: number
      unit: string
      data: OverrideInput
    }) =>
      api
        .patch<ShoppingItem>(
          `${shoppingPath}/${list}/items/${ingredient}/${encodeURIComponent(unit)}`,
          data,
        )
        .then((r) => r.data),
    onSuccess: (updated, { ingredient, unit }) => {
      query.setQueryData<ShoppingList[]>(key, (lists) =>
        lists?.map((current) =>
          current.id === list
            ? {
                ...current,
                items: current.items.map((item) =>
                  item.ingredient_id === ingredient && item.unit === unit ? updated : item,
                ),
              }
            : current,
        ),
      )
      return query.invalidateQueries({ queryKey: key })
    },
    onError: (error) => refreshAfterError(query, owner, error, true),
  })
}
