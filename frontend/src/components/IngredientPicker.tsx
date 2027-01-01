import { useEffect, useId, useRef, useState } from 'react'
import { useIngredients } from '../hooks/resources'
import type { CatalogIngredient } from '../lib/contracts'
import { Input } from './ui/input'

const pageSize = 20

export function IngredientPicker({
  selected,
  onSelect,
}: {
  selected: Pick<CatalogIngredient, 'id' | 'name'> | null
  onSelect: (item: CatalogIngredient | null) => void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [offset, setOffset] = useState(0)
  const [active, setActive] = useState(-1)
  const waiting = term !== search.trim()
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setTerm(search.trim()), 200)
    return () => clearTimeout(timer)
  }, [search, waiting])
  const catalog = useIngredients(term, offset, pageSize, open && !waiting)
  const items = waiting ? [] : (catalog.data ?? [])
  const count = Math.min(items.length, pageSize)
  const activeId = open && active >= 0 && active < count ? `${id}-${active}` : undefined
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeId])

  function close() {
    setOpen(false)
    setSearch('')
    setTerm('')
    setOffset(0)
    setActive(-1)
  }
  function page(next: number) {
    input.current?.focus()
    setActive(-1)
    setOffset(next)
  }
  function choose(item: CatalogIngredient) {
    close()
    if (item.id !== selected?.id) onSelect(item)
  }

  return (
    <div
      className="relative min-w-0"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          input.current?.focus()
          close()
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close()
      }}
    >
      <label className="text-sm font-semibold" htmlFor={id}>
        Zutat
      </label>
      <p id={`${id}-help`} className="text-sm text-stone-600">
        Bestehende Zutat aus dem Katalog wählen
      </p>
      <Input
        id={id}
        ref={input}
        role="combobox"
        aria-expanded={open}
        aria-describedby={`${id}-help`}
        aria-autocomplete="list"
        aria-controls={open ? `${id}-options` : undefined}
        aria-activedescendant={activeId}
        autoComplete="off"
        maxLength={255}
        placeholder={selected?.name ?? 'Im Katalog suchen'}
        value={open ? search : (selected?.name ?? '')}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setOpen(true)
          setSearch(event.target.value)
          setOffset(0)
          setActive(-1)
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          switch (event.key) {
            case 'ArrowDown':
            case 'ArrowUp':
              event.preventDefault()
              setOpen(true)
              if (count)
                setActive(
                  event.key === 'ArrowDown'
                    ? (active + 1) % count
                    : active <= 0
                      ? count - 1
                      : active - 1,
                )
              break
            case 'Enter':
              event.preventDefault()
              if (activeId) choose(items[active])
              else setOpen(true)
              break
            case 'PageDown':
              if (open && items.length > pageSize) {
                event.preventDefault()
                page(offset + pageSize)
              }
              break
            case 'PageUp':
              if (open && offset) {
                event.preventDefault()
                page(offset - pageSize)
              }
          }
        }}
      />
      {selected && (
        <button
          type="button"
          className="mt-2 text-sm font-semibold text-forest underline"
          onClick={() => onSelect(null)}
        >
          Neue Zutat erfassen
        </button>
      )}
      {open && (
        <div
          className="absolute z-10 w-full rounded-lg border bg-white p-2 text-sm shadow-lg"
          onMouseDown={(event) => event.preventDefault()}
        >
          {waiting || catalog.isLoading ? (
            <p role="status">Zutaten werden geladen …</p>
          ) : catalog.isError ? (
            <p role="alert">Katalog nicht verfügbar. Du kannst neue Zutaten erfassen.</p>
          ) : (
            !count && <p role="status">Keine Zutaten gefunden.</p>
          )}
          <ul
            key={`${term}:${offset}`}
            role="listbox"
            aria-label="Zutatenkatalog"
            id={`${id}-options`}
            className="max-h-48 overflow-y-auto"
          >
            {items.map(
              (item, index) =>
                index < pageSize && (
                  <li
                    key={item.id}
                    id={`${id}-${index}`}
                    role="option"
                    aria-selected={selected?.id === item.id}
                    className={`cursor-pointer break-words rounded p-2 hover:underline ${index === active ? 'bg-forest text-white' : ''}`}
                    onClick={() => choose(item)}
                  >
                    {item.name}
                  </li>
                ),
            )}
          </ul>
          <div className="flex flex-wrap justify-between gap-2 font-semibold text-forest underline">
            {offset > 0 && (
              <button type="button" onClick={() => page(offset - pageSize)}>
                Zurück
              </button>
            )}
            {items.length > pageSize && (
              <button type="button" onClick={() => page(offset + pageSize)}>
                Weiter
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
