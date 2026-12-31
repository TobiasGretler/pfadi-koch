import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { api } from '../lib/api'
import type {
  Camp,
  CampInput,
  CampMenu,
  CatalogIngredient,
  Recipe,
  RecipeInput,
  ShoppingList,
} from '../lib/contracts'
import { useAuth } from '../lib/auth'

export const campKeys = {
  all: ['camps'] as const,
  user: (id: string) => ['camps', id] as const,
  menu: (id: string, camp: string) => ['camps', id, 'menu', camp] as const,
}
export const recipeKeys = {
  all: ['recipes'] as const,
  user: (id: string) => ['recipes', id] as const,
}
export const shoppingListKeys = { user: (id: string) => ['shopping-lists', id] as const }
const ingredientKeys = {
  all: ['ingredients'] as const,
  user: (id: string) => ['ingredients', id] as const,
}
export function useIngredients(q: string, offset: number, pageSize: number, enabled: boolean) {
  const { session } = useAuth()
  const params = { q, offset, limit: pageSize + 1 }
  return useQuery({
    queryKey: [...ingredientKeys.user(session?.user.id ?? ''), params],
    queryFn: ({ signal }) =>
      api.get<CatalogIngredient[]>('/ingredients', { params, signal }).then((r) => r.data),
    enabled: !!session && enabled,
  })
}
export function useCamps(limit?: number) {
  const { session } = useAuth()
  const key = campKeys.user(session?.user.id ?? '')
  return useQuery({
    queryKey: limit ? [...key, { limit }] : key,
    queryFn: () => api.get<Camp[]>(limit ? `/camps?limit=${limit}` : '/camps').then((r) => r.data),
    enabled: !!session,
  })
}
export function useCampMenu(camp: string) {
  const { session } = useAuth()
  return useQuery({
    queryKey: campKeys.menu(session?.user.id ?? '', camp),
    queryFn: () => api.get<CampMenu>(`/camps/${encodeURIComponent(camp)}/menu`).then((r) => r.data),
    enabled: !!session && !!camp,
  })
}
export function useRecipes() {
  const { session } = useAuth()
  return useQuery({
    queryKey: recipeKeys.user(session?.user.id ?? ''),
    queryFn: () => api.get<Recipe[]>('/recipes').then((r) => r.data),
    enabled: !!session,
  })
}
export function useShoppingLists() {
  const { session } = useAuth()
  return useQuery({
    queryKey: shoppingListKeys.user(session?.user.id ?? ''),
    queryFn: () => api.get<ShoppingList[]>('/shopping-lists').then((r) => r.data),
    enabled: !!session,
  })
}
function status(error: unknown) {
  return axios.isAxiosError(error) ? error.response?.status : undefined
}

function campError(error: unknown) {
  switch (status(error)) {
    case 409:
      return 'Bitte prüfe, ob das Lager bereits existiert, oder ändere den Lagernamen.'
    case 404:
      return 'Bitte öffne die Lagerübersicht erneut und starte die Erfassung von dort.'
    case 422:
      return 'Bitte prüfe Lagername, Teilnehmerzahl und Zeitraum. Das Enddatum darf nicht vor dem Startdatum liegen.'
  }
}

function recipeError(error: unknown) {
  switch (status(error)) {
    case 409:
      return 'Eine Zutat existiert bereits. Bitte suche sie im Zutatenkatalog und wähle sie aus.'
    case 404:
      return 'Eine Zutat ist nicht mehr verfügbar. Bitte wähle sie erneut aus oder erfasse sie neu.'
    case 422:
      return 'Bitte prüfe Titel, Portionen und Mengen. Jede Zutat darf pro Einheit nur einmal vorkommen.'
  }
}

export function useCreateCamp() {
  const client = useQueryClient()
  return useMutation({
    meta: { errorMessage: campError },
    mutationFn: (data: CampInput) => api.post<Camp>('/camps', data).then((r) => r.data),
    onSuccess: () => client.invalidateQueries({ queryKey: campKeys.all }),
  })
}
export function useCreateRecipe() {
  const client = useQueryClient()
  return useMutation({
    meta: { errorMessage: recipeError },
    onError: (error) => {
      const code = status(error)
      if (code === 409 || code === 404)
        void client.invalidateQueries({ queryKey: ingredientKeys.all })
    },
    mutationFn: (data: RecipeInput) => api.post<Recipe>('/recipes', data).then((r) => r.data),
    onSuccess: (_, input) => {
      if (input.ingredients.some((item) => 'name' in item))
        void client.invalidateQueries({ queryKey: ingredientKeys.all })
      return client.invalidateQueries({ queryKey: recipeKeys.all })
    },
  })
}
