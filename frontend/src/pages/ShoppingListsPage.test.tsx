// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ShoppingListsPage } from './ShoppingListsPage'
import type { ShoppingList } from '../lib/contracts'

const state = vi.hoisted(() => ({ data: [] as ShoppingList[], isLoading: false, isError: false }))
vi.mock('../hooks/resources', () => ({ useShoppingLists: () => state }))
afterEach(() => {
  cleanup()
  state.data = []
  state.isLoading = false
  state.isError = false
})

describe('shopping lists', () => {
  it('shows an honest empty state', () => {
    render(
      <MemoryRouter>
        <ShoppingListsPage />
      </MemoryRouter>,
    )
    expect(screen.getByText('Noch keine Einkaufslisten vorhanden.')).toBeTruthy()
  })
  it('shows stale lists and manual quantities alongside calculated amounts', () => {
    state.data = [
      {
        id: 1,
        camp_id: 2,
        camp_name: 'Sommerlager',
        generated_at: '2026-01-01T12:00:00Z',
        is_stale: true,
        items: [
          {
            ingredient_id: 3,
            ingredient_name: 'Mehl',
            category: 'Backwaren',
            amount: '2500',
            unit: 'g',
            amount_override: '0',
          },
          {
            ingredient_id: 3,
            ingredient_name: 'Mehl',
            category: 'Backwaren',
            amount: '1',
            unit: 'Pkg',
            amount_override: null,
          },
        ],
      },
    ]
    render(
      <MemoryRouter>
        <ShoppingListsPage />
      </MemoryRouter>,
    )
    expect(screen.getByText('Sommerlager')).toBeTruthy()
    expect(screen.getByText('Nicht aktuell – der Menüplan wurde geändert.')).toBeTruthy()
    expect(screen.getAllByText('Mehl')).toHaveLength(2)
    expect(screen.getAllByText('Backwaren')).toHaveLength(2)
    expect(screen.getByText('0 g')).toBeTruthy()
    expect(screen.getByText('Manuell angepasst · Berechnet: 2500 g')).toBeTruthy()
    expect(screen.getByText('1 Pkg')).toBeTruthy()
  })
})
