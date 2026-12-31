import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { ShoppingList } from '../lib/contracts'
import { useToast } from '../lib/toast'
import type { components } from '../types/api'
import { shoppingListKeys } from './resources'

type Schemas = components['schemas']
export type ShoppingItem = Schemas['ShoppingItemResponse']
export type ShoppingPreview = Schemas['ShoppingListPreviewResponse']
type GenerateInput = Schemas['ShoppingListGenerate']
type OverrideInput = Schemas['ShoppingItemUpdate']

const shoppingPath = '/shopping-lists'
const campPath = (camp: number) => `${shoppingPath}/camps/${camp}`

export function isShoppingConflict(error: unknown) {
  return axios.isAxiosError(error) && error.response?.status === 409
}

function shoppingError(error: unknown) {
  if (isShoppingConflict(error))
    return 'Die Einkaufsliste hat sich geändert. Bitte lade eine neue Vorschau.'
  if (
    axios.isAxiosError<{ detail?: unknown }>(error) &&
    typeof error.response?.data?.detail === 'string'
  )
    return error.response.data.detail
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
  // Preview is fetched only on explicit request and must not silently change during review.
  return useMutation({
    meta: { errorMessage: shoppingError },
    mutationFn: () => api.get<ShoppingPreview>(`${campPath(camp)}/preview`).then((r) => r.data),
  })
}

export function useGenerateShoppingList(camp: number) {
  const query = useQueryClient()
  const toast = useToast()
  const { session } = useAuth()
  const key = shoppingListKeys.user(session?.user.id ?? '')
  return useMutation({
    meta: { errorMessage: shoppingError },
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
    onError: (error) => {
      if (isShoppingConflict(error)) void query.invalidateQueries({ queryKey: key })
    },
  })
}

export function useUpdateShoppingItem(list: number, ingredient: number, unit: string) {
  const query = useQueryClient()
  const { session } = useAuth()
  const key = shoppingListKeys.user(session?.user.id ?? '')
  const itemPath = `${shoppingPath}/${list}/items/${ingredient}/${encodeURIComponent(unit)}`
  return useMutation({
    meta: { errorMessage: shoppingError },
    mutationFn: (data: OverrideInput) =>
      api.patch<ShoppingItem>(itemPath, data).then((r) => r.data),
    onSuccess: (updated) => {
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
  })
}
