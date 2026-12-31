import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { components } from '../types/api'
import { campKeys, shoppingListKeys } from './resources'

type Schemas = components['schemas']
type Camp = Schemas['CampResponse']
type CampMenu = Schemas['CampMenuResponse']
type Slot = Pick<Schemas['MenuEntryResponse'], 'day' | 'meal_type'>
type SlotChange = Slot & {
  assignment: Schemas['MenuEntryUpdate'] | null
  expected_updated_at: Schemas['MenuPlanResponse']['updated_at']
}

const detailKey = (owner: string, camp: string) =>
  [...campKeys.user(owner), 'detail', camp] as const
const campPath = (camp: string) => `/camps/${encodeURIComponent(camp)}`
const menuPath = (camp: string) => `${campPath(camp)}/menu`

function serverMessage(error: unknown) {
  if (!axios.isAxiosError<{ detail?: string | { message?: string } }>(error)) return
  const detail = error.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (typeof detail?.message === 'string') return detail.message
}

export function useCamp(camp: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: detailKey(session?.user.id ?? '', camp),
    queryFn: ({ signal }) => api.get<Camp>(campPath(camp), { signal }).then((r) => r.data),
    enabled: !!session && !!camp,
  })
}

export function useUpdateCamp(camp: string) {
  const client = useQueryClient()
  const { session } = useAuth()
  const owner = session?.user.id ?? ''
  return useMutation({
    meta: { errorMessage: serverMessage },
    mutationFn: (data: Schemas['CampUpdate']) =>
      api.patch<Camp>(campPath(camp), data).then((r) => r.data),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: campKeys.user(owner) }),
        client.invalidateQueries({ queryKey: shoppingListKeys.user(owner) }),
      ]),
  })
}

export function useDeleteCamp() {
  const client = useQueryClient()
  const { session } = useAuth()
  const owner = session?.user.id ?? ''
  return useMutation({
    meta: { errorMessage: serverMessage },
    mutationFn: (camp: string) => api.delete(campPath(camp)),
    onSuccess: async (_, camp) => {
      client.removeQueries({ queryKey: detailKey(owner, camp) })
      client.removeQueries({ queryKey: campKeys.menu(owner, camp) })
      await Promise.all([
        client.invalidateQueries({ queryKey: campKeys.user(owner) }),
        client.invalidateQueries({ queryKey: shoppingListKeys.user(owner) }),
      ])
    },
  })
}

function useStoreCampMenu(camp: string) {
  const client = useQueryClient()
  const { session } = useAuth()
  const owner = session?.user.id ?? ''
  const queryKey = campKeys.menu(owner, camp)
  return async (menu: CampMenu) => {
    await client.cancelQueries({ queryKey })
    client.setQueryData(queryKey, menu)
    await client.invalidateQueries({ queryKey: shoppingListKeys.user(owner) })
  }
}

export function useCreateMenu(camp: string) {
  const store = useStoreCampMenu(camp)
  return useMutation({
    meta: { errorMessage: serverMessage },
    mutationFn: () => api.post<CampMenu>(menuPath(camp)).then((r) => r.data),
    onSuccess: store,
  })
}

export function isMenuRevisionConflict(error: unknown) {
  return (
    axios.isAxiosError<Schemas['MenuRevisionConflictResponse']>(error) &&
    error.response?.status === 409 &&
    error.response.data?.detail?.code === 'menu_revision_conflict'
  )
}

export function useChangeMenuSlot(camp: string) {
  const store = useStoreCampMenu(camp)
  const client = useQueryClient()
  const { session } = useAuth()
  const queryKey = campKeys.menu(session?.user.id ?? '', camp)
  return useMutation({
    meta: {
      errorMessage: (error: unknown) =>
        isMenuRevisionConflict(error) ? false : serverMessage(error),
    },
    mutationFn: ({ day, meal_type, assignment, expected_updated_at }: SlotChange) => {
      const path = `${menuPath(camp)}/entries/${day}/${meal_type}`
      const options = { params: { expected_updated_at } }
      return (
        assignment === null
          ? api.delete<CampMenu>(path, options)
          : api.patch<CampMenu>(path, assignment, options)
      ).then((r) => r.data)
    },
    onSuccess: store,
    onError: (error) => {
      if (isMenuRevisionConflict(error)) return client.invalidateQueries({ queryKey, exact: true })
    },
  })
}
