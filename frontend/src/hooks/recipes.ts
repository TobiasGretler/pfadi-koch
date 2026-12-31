import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import type { components } from '@/types/api'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { Recipe } from '../lib/contracts'
import { campKeys, recipeKeys, shoppingListKeys } from './resources'

type Filters = { q: string; meal_type?: Recipe['meal_type'] }
type RecipeUpdate = components['schemas']['RecipeUpdate']
const recipePath = (id: string) => `/recipes/${encodeURIComponent(id)}`
const detailKey = (owner: string, id: string) => [...recipeKeys.user(owner), 'detail', id]
export const recipeErrorStatus = (error: unknown) =>
  axios.isAxiosError(error) ? error.response?.status : undefined

export function useFilteredRecipes(params: Filters) {
  const { session } = useAuth()
  return useQuery({
    queryKey: [...recipeKeys.user(session?.user.id ?? ''), params],
    queryFn: ({ signal }) => api.get<Recipe[]>('/recipes', { params, signal }).then((r) => r.data),
    enabled: !!session,
  })
}

export function useRecipe(id: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: detailKey(session?.user.id ?? '', id),
    queryFn: ({ signal }) => api.get<Recipe>(recipePath(id), { signal }).then((r) => r.data),
    enabled: !!session,
  })
}

export function useUpdateRecipe(id: string) {
  const client = useQueryClient()
  const { session } = useAuth()
  const owner = session?.user.id ?? ''
  const ingredientsKey = ['ingredients', owner]
  return useMutation({
    meta: {
      errorMessage(error: unknown) {
        switch (recipeErrorStatus(error)) {
          case 404:
            return 'Das Rezept oder eine Zutat ist nicht mehr verfügbar. Prüfe die Zutaten oder öffne die Rezeptübersicht erneut.'
          case 409:
            return 'Eine Zutat existiert bereits. Bitte suche sie im Zutatenkatalog und wähle sie aus.'
          case 422:
            return 'Bitte prüfe Titel, Portionen und Mengen. Jede Zutat darf pro Einheit nur einmal vorkommen.'
        }
      },
    },
    mutationFn: (data: RecipeUpdate) => api.patch<Recipe>(recipePath(id), data).then((r) => r.data),
    onError: (error) => {
      const code = recipeErrorStatus(error)
      if (code === 409 || code === 404) void client.invalidateQueries({ queryKey: ingredientsKey })
    },
    onSuccess: (_, input) => {
      if (input.ingredients?.some((item) => 'name' in item))
        void client.invalidateQueries({ queryKey: ingredientsKey })
      return Promise.all([
        client.invalidateQueries({ queryKey: recipeKeys.user(owner) }),
        client.invalidateQueries({ queryKey: [...campKeys.user(owner), 'menu'] }),
        client.invalidateQueries({ queryKey: shoppingListKeys.user(owner) }),
      ])
    },
  })
}

export const recipeDeleteConflict =
  'Dieses Rezept wird in einem Menüplan verwendet. Entferne zuerst alle Zuweisungen und versuche es danach erneut.'

export function useDeleteRecipe() {
  const client = useQueryClient()
  const { session } = useAuth()
  const owner = session?.user.id ?? ''
  return useMutation({
    meta: {
      errorMessage: (error: unknown) =>
        recipeErrorStatus(error) === 409 ? recipeDeleteConflict : undefined,
    },
    mutationFn: (id: number) => api.delete(recipePath(String(id))),
    onSuccess: (_, id) => {
      client.removeQueries({ queryKey: detailKey(owner, String(id)), exact: true })
      return client.invalidateQueries({ queryKey: recipeKeys.user(owner) })
    },
  })
}
