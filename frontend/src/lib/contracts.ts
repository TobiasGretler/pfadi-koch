import type { components } from '@/types/api'

type Schemas = components['schemas']
export type Camp = Schemas['CampResponse']
export type CampInput = Schemas['CampCreate']
export type Recipe = Schemas['RecipeResponse']
export type RecipeInput = Schemas['RecipeCreate']
export type CatalogIngredient = Schemas['CatalogIngredientResponse']
export type CampMenu = Schemas['CampMenuResponse']
export type ShoppingList = Schemas['ShoppingListResponse']
