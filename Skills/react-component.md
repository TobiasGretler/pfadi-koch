# Skill: React Component

Dieser Skill gilt für jede neue React-Komponente und jeden neuen
TanStack Query Hook im Pfadi Koch Frontend.
Immer lesen, bevor eine neue Komponente oder ein neuer Hook geschrieben wird.
Siehe auch [[fastapi-endpoint]] für die Backend-Endpunkte.

---

## Pflichtstruktur

```
pages/         → eine Datei pro Route, holt Daten via Hook, rendert Komponenten
components/    → wiederverwendbare UI, bekommt Daten via Props
hooks/         → TanStack Query Hooks, gesamte API-Kommunikation
lib/api.ts     → axios-Instanz, wird nie direkt in Komponenten importiert
```

Niemals `fetch` oder `axios` direkt in einer Komponente aufrufen.
Daten kommen immer aus einem Hook in `hooks/`.

---

## TanStack Query Hook

```typescript
// hooks/useRecipes.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { RecipeResponse, RecipeCreate, RecipeUpdate } from '@/types/api'

// Query Keys als Konstanten — nie Strings inline schreiben
export const recipeKeys = {
  all: ['recipes'] as const,
  detail: (id: number) => ['recipes', id] as const,
}

export function useRecipes() {
  return useQuery({
    queryKey: recipeKeys.all,
    queryFn: () => api.get<RecipeResponse[]>('/recipes').then(r => r.data),
  })
}

export function useRecipe(id: number) {
  return useQuery({
    queryKey: recipeKeys.detail(id),
    queryFn: () => api.get<RecipeResponse>(`/recipes/${id}`).then(r => r.data),
  })
}

export function useCreateRecipe() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: RecipeCreate) =>
      api.post<RecipeResponse>('/recipes', data).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: recipeKeys.all })
    },
    onError: (error) => {
      // Fehlerbehandlung passiert in der Komponente via toast
      console.error('Create recipe failed:', error)
    },
  })
}

export function useUpdateRecipe(id: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: RecipeUpdate) =>
      api.patch<RecipeResponse>(`/recipes/${id}`, data).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: recipeKeys.all })
      queryClient.invalidateQueries({ queryKey: recipeKeys.detail(id) })
    },
  })
}

export function useDeleteRecipe() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete(`/recipes/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: recipeKeys.all })
    },
  })
}
```

Regeln für Hooks:
- Query Keys als Konstanten-Objekt, nie inline Strings
- Mutations invalidieren immer den betroffenen Cache
- `onError` loggt den Fehler, zeigt ihn aber nicht selbst an — das macht die Komponente
- Rückgabetyp immer explizit typisiert via generierter API-Typen

---

## Page-Komponente

```typescript
// pages/RecipesPage.tsx
import { useRecipes, useDeleteRecipe } from '@/hooks/useRecipes'
import { RecipeList } from '@/components/recipes/RecipeList'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { Link } from 'react-router-dom'
import axios from 'axios'

export function RecipesPage() {
  const { data: recipes, isLoading, isError } = useRecipes()
  const deleteRecipe = useDeleteRecipe()
  const { toast } = useToast()

  function handleDelete(id: number) {
    deleteRecipe.mutate(id, {
      onSuccess: () => toast({ title: 'Rezept gelöscht' }),
      onError: (error) => toast({
        title: 'Fehler beim Löschen',
        description: axios.isAxiosError(error) && error.response?.status === 409
          ? 'Das Rezept ist einem Menü zugewiesen. Bitte zuerst alle Zuweisungen entfernen.'
          : 'Das Rezept konnte nicht gelöscht werden.',
        variant: 'destructive',
      }),
    })
  }

  if (isLoading) return <div>Wird geladen...</div>
  if (isError) return <div>Fehler beim Laden der Rezepte.</div>

  return (
    <div className="container mx-auto py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold">Rezepte</h1>
        <Button asChild>
          <Link to="/recipes/new">Neues Rezept</Link>
        </Button>
      </div>
      <RecipeList recipes={recipes ?? []} onDelete={handleDelete} />
    </div>
  )
}
```

Regeln für Pages:
- Holt Daten via Hooks, gibt sie als Props weiter
- Behandelt Loading- und Error-States
- Toast für Erfolg und Fehler bei Mutations
- Keine Geschäftslogik — nur Darstellung und Event-Handling

---

## UI-Komponente

```typescript
// components/recipes/RecipeCard.tsx
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { RecipeResponse } from '@/types/api'

interface RecipeCardProps {
  recipe: RecipeResponse
  onDelete: (id: number) => void
}

const MEAL_TYPE_LABELS: Record<string, string> = {
  breakfast: 'Frühstück',
  snack_am:  'Znüni',
  lunch:     'Mittagessen',
  snack_pm:  'Zvieri',
  dinner:    'Abendessen',
}

export function RecipeCard({ recipe, onDelete }: RecipeCardProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <CardTitle className="text-lg">{recipe.title}</CardTitle>
          <Badge variant="secondary">
            {MEAL_TYPE_LABELS[recipe.meal_type] ?? recipe.meal_type}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        {recipe.description && (
          <p className="text-sm text-muted-foreground mb-4">{recipe.description}</p>
        )}
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={`/recipes/${recipe.id}`}>Bearbeiten</a>
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => onDelete(recipe.id)}
          >
            Löschen
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
```

---

## Formular-Komponente

```typescript
// components/recipes/RecipeForm.tsx
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from '@/components/ui/form'
import type { RecipeResponse } from '@/types/api'

const recipeSchema = z.object({
  title:         z.string().min(3, 'Mindestens 3 Zeichen'),
  description:   z.string().optional(),
  instructions:  z.string().optional(),
  base_servings: z.number({ invalid_type_error: 'Zahl erforderlich' }).int().min(1),
  meal_type:     z.enum(['breakfast', 'snack_am', 'lunch', 'snack_pm', 'dinner']),
  allergens:     z.array(z.enum(['gluten', 'lactose', 'nuts', 'egg'])).default([]),
  dietary_labels: z.array(z.enum(['vegan', 'vegetarian'])).default([]),
})

type RecipeFormValues = z.infer<typeof recipeSchema>

interface RecipeFormProps {
  defaultValues?: Partial<RecipeFormValues>
  onSubmit: (data: RecipeFormValues) => void
  isLoading?: boolean
}

export function RecipeForm({ defaultValues, onSubmit, isLoading }: RecipeFormProps) {
  const form = useForm<RecipeFormValues>({
    resolver: zodResolver(recipeSchema),
    defaultValues: {
      title: '',
      base_servings: 10,
      meal_type: 'lunch',
      allergens: [],
      dietary_labels: [],
      ...defaultValues,
    },
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Titel</FormLabel>
              <FormControl>
                <Input placeholder="Spaghetti Bolognese" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {/* weitere Felder gleich aufgebaut */}
        <Button type="submit" disabled={isLoading}>
          {isLoading ? 'Wird gespeichert...' : 'Speichern'}
        </Button>
      </form>
    </Form>
  )
}
```

Regeln für Formulare:
- Immer `react-hook-form` + `zod` Schema
- Validierungsfehler erscheinen via `<FormMessage />` direkt unter dem Feld
- `isLoading` deaktiviert den Submit-Button während die Mutation läuft
- Gleiche Formularkomponente für Create und Edit — `defaultValues` macht den Unterschied
- Allergene und Ernährungslabels getrennt erfassen; Allergie-Abgleich ist Release 2. Klarstellen, dass manuelle, fehlende Tags keine Allergensicherheit garantieren.
- Zutaten aus dem eigenen Katalog auswählen oder manuell erstellen; ähnliche Namen nicht automatisch zusammenführen.
- Einkaufslisten als veraltet kennzeichnen, wenn Menü oder verwendete Rezepte geändert wurden, und die letzte Generierung anzeigen. In der Vorschau berechnete und erhaltene manuelle Mengen getrennt darstellen und Overrides markieren.
- Vor dem Verwerfen entfallener Overrides ausdrücklich bestätigen lassen; Abbruch belässt die Liste unverändert. Bei einem Konflikt wegen zwischenzeitlicher Änderungen eine neue Vorschau anfordern.
- Alle Daten sind privat; Login setzt eine bestätigte E-Mail voraus. Gruppen und öffentliche Galerie gehören zu Release 2.

---

## API-Instanz

```typescript
// lib/api.ts
import axios from 'axios'
import { supabase } from '@/lib/supabase'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL + '/api/v1',
})

// Auth-Token automatisch bei jedem Request anhängen
api.interceptors.request.use(async (config) => {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Den zentralen Client aus src/lib/api.ts verwenden. Bei 401 erneuert er
// die Sitzung einmal. Bei einem Ausfall bleibt die Anmeldung bestehen.
```

---

## Regeln zusammengefasst

- Kein `fetch` oder `axios` direkt in Komponenten — immer via Hook
- Kein `any` in TypeScript — Typen aus `src/types/api.ts` verwenden
- Kein Inline-Styling — nur Tailwind-Klassen
- shadcn/ui für alle Standard-Elemente: Button, Input, Card, Badge, Dialog, Toast
- Loading-State immer behandeln
- Error-State immer behandeln
- Toast für alle Mutations: Erfolg grün, Fehler rot (`variant: 'destructive'`)
