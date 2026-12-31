import { zodResolver } from '@hookform/resolvers/zod'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { Button } from '../components/ui/button'
import { Field, Select } from '../components/ui/controls'
import { Input } from '../components/ui/input'
import { useCampMenu, useCamps } from '../hooks/resources'
import {
  isShoppingConflict,
  useGenerateShoppingList,
  useShoppingLists,
  useShoppingPreview,
  useUpdateShoppingItem,
  type ShoppingItem,
  type ShoppingPreview,
} from '../hooks/shopping'
import type { ShoppingList } from '../lib/contracts'
import { useToast } from '../lib/toast'

const overrideSchema = z.object({
  amount: z
    .string()
    .trim()
    .regex(
      /^(?:\d{1,31}(?:[,.]\d{1,13})?)?$/,
      'Gib eine nicht negative Menge mit höchstens 13 Nachkommastellen ein.',
    ),
})

type OverrideFields = z.infer<typeof overrideSchema>

function GroupedItems({ items, listId }: { items: ShoppingItem[]; listId?: number }) {
  if (!items.length)
    return <p className="mt-4 text-stone-600">Diese Einkaufsliste enthält keine Zutaten.</p>

  const groups = new Map<string, ShoppingItem[]>()
  for (const item of items) {
    const category = item.category || 'Ohne Kategorie'
    const group = groups.get(category)
    if (group) group.push(item)
    else groups.set(category, [item])
  }

  return (
    <div className="mt-4 space-y-5">
      {[...groups]
        .sort(([a], [b]) => a.localeCompare(b, 'de-CH'))
        .map(([category, group]) => (
          <div key={category}>
            <h4 className="border-b pb-1 font-semibold text-stone-700">{category}</h4>
            <ul className="divide-y">
              {group
                .sort(
                  (a, b) =>
                    a.ingredient_name.localeCompare(b.ingredient_name, 'de-CH') ||
                    a.unit.localeCompare(b.unit),
                )
                .map((item) => (
                  <li key={`${item.ingredient_id}:${item.unit}`} className="space-y-2 py-3">
                    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                      <p className="font-semibold">{item.ingredient_name}</p>
                      <div>
                        <p>
                          {item.amount_override ?? item.amount} {item.unit}
                        </p>
                        {item.amount_override !== null && (
                          <p className="text-sm text-stone-600">
                            Manuell angepasst · Berechnet: {item.amount} {item.unit}
                          </p>
                        )}
                      </div>
                    </div>
                    {listId !== undefined && <OverrideControl listId={listId} item={item} />}
                  </li>
                ))}
            </ul>
          </div>
        ))}
    </div>
  )
}

function OverrideControl({ listId, item }: { listId: number; item: ShoppingItem }) {
  const [editing, setEditing] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)

  useLayoutEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false
      trigger.current?.focus()
    }
  }, [editing])

  function close() {
    restoreFocus.current = true
    setEditing(false)
  }

  return editing ? (
    <OverrideEditor listId={listId} item={item} close={close} />
  ) : (
    <Button ref={trigger} type="button" variant="ghost" onClick={() => setEditing(true)}>
      Menge anpassen
    </Button>
  )
}

function OverrideEditor({
  listId,
  item,
  close,
}: {
  listId: number
  item: ShoppingItem
  close: () => void
}) {
  const save = useUpdateShoppingItem(listId, item.ingredient_id, item.unit)
  const toast = useToast()
  const { control, handleSubmit, setFocus } = useForm<OverrideFields>({
    resolver: zodResolver(overrideSchema),
    defaultValues: { amount: item.amount_override ?? '' },
  })

  useLayoutEffect(() => {
    setFocus('amount')
  }, [setFocus])

  function apply(amount: string | null) {
    save.mutate(
      { amount_override: amount },
      {
        onSuccess: () => {
          close()
          toast('Menge gespeichert.')
        },
      },
    )
  }

  return (
    <form
      className="space-y-2"
      onSubmit={handleSubmit(({ amount }) => apply(amount ? amount.replace(',', '.') : null))}
    >
      <Controller
        control={control}
        name="amount"
        render={({ field, fieldState }) => (
          <Field label={`Manuelle Menge (${item.unit})`} error={fieldState.error?.message}>
            <Input
              {...field}
              aria-invalid={fieldState.invalid}
              inputMode="decimal"
              className="max-w-64"
              disabled={save.isPending}
            />
          </Field>
        )}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          Menge speichern
        </Button>
        {item.amount_override !== null && (
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => apply(null)}
          >
            Manuelle Menge entfernen
          </Button>
        )}
        <Button type="button" variant="ghost" disabled={save.isPending} onClick={close}>
          Abbrechen
        </Button>
      </div>
      {save.isError && (
        <p role="alert" className="text-sm text-red-700">
          Die Menge konnte nicht gespeichert werden.
        </p>
      )}
    </form>
  )
}

function Regeneration({ camp }: { camp: number }) {
  const heading = useId()
  const request = useShoppingPreview(camp)
  const generate = useGenerateShoppingList(camp)
  const [preview, setPreview] = useState<ShoppingPreview>()
  const [confirmed, setConfirmed] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const previewHeading = useRef<HTMLHeadingElement>(null)
  const restoreFocus = useRef(false)
  const conflict = isShoppingConflict(generate.error)

  useLayoutEffect(() => {
    if (preview) {
      previewHeading.current?.focus()
    } else if (restoreFocus.current) {
      restoreFocus.current = false
      trigger.current?.focus()
    }
  }, [preview])

  function closePreview() {
    restoreFocus.current = true
    setPreview(undefined)
  }

  function loadPreview() {
    generate.reset()
    request.mutate(undefined, {
      onSuccess: (next) => {
        setConfirmed(false)
        setPreview(next)
      },
    })
  }

  function savePreview(staged: ShoppingPreview) {
    generate.mutate(
      { revision: staged.revision, confirm_removals: confirmed },
      {
        onSuccess: closePreview,
        onError: (error) => {
          if (isShoppingConflict(error)) closePreview()
        },
      },
    )
  }

  if (!preview)
    return (
      <div className="mt-4 space-y-2">
        {conflict && (
          <p role="alert" className="text-red-700">
            Die Einkaufsliste hat sich geändert. Bitte lade eine neue Vorschau.
          </p>
        )}
        {request.isError && (
          <p role="alert" className="text-red-700">
            Die Vorschau konnte nicht geladen werden.
          </p>
        )}
        <Button
          ref={trigger}
          type="button"
          disabled={request.isPending || generate.isPending}
          onClick={loadPreview}
        >
          {request.isPending
            ? 'Vorschau wird berechnet …'
            : conflict
              ? 'Neue Vorschau laden'
              : 'Neugenerierung prüfen'}
        </Button>
      </div>
    )

  const removals = preview.removed_overrides
  return (
    <section aria-labelledby={heading} className="mt-4 rounded-lg border bg-stone-50 p-4">
      <h3 id={heading} ref={previewHeading} tabIndex={-1} className="font-bold">
        Vorschau der Neugenerierung
      </h3>
      <GroupedItems items={preview.items} />
      {!!removals.length && (
        <div className="mt-4 space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <h4 className="font-semibold">Entfallende manuelle Anpassungen</h4>
          <ul className="list-disc pl-5">
            {removals.map((item) => (
              <li key={`${item.ingredient_id}:${item.unit}`}>
                {item.ingredient_name} –{' '}
                <span>
                  {item.amount_override} {item.unit}
                </span>
              </li>
            ))}
          </ul>
          <label className="flex gap-2">
            <input
              type="checkbox"
              className="accent-forest"
              checked={confirmed}
              disabled={generate.isPending}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            Entfallende manuelle Anpassungen verwerfen
          </label>
        </div>
      )}
      {generate.isError && (
        <p role="alert" className="mt-3 text-red-700">
          Die Neugenerierung konnte nicht gespeichert werden. Die bisherige Liste bleibt erhalten.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={generate.isPending || (removals.length > 0 && !confirmed)}
          onClick={() => savePreview(preview)}
        >
          Neugenerierung speichern
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={generate.isPending}
          onClick={closePreview}
        >
          Abbrechen
        </Button>
      </div>
    </section>
  )
}

function InitialGeneration({ camp, name }: { camp: number; name: string }) {
  const menu = useCampMenu(String(camp))
  const generate = useGenerateShoppingList(camp)
  return (
    <section className="rounded-2xl border bg-white p-6 shadow-sm">
      <h2 className="text-xl font-bold">{name}</h2>
      <Link
        className="mt-2 inline-block font-semibold text-forest underline"
        to={`/camps/${camp}/menu`}
      >
        Menüplan ansehen →
      </Link>
      {menu.isLoading ? (
        <p role="status" className="mt-2">
          Menüplan wird geladen …
        </p>
      ) : menu.isError ? (
        <p role="alert" className="mt-2">
          Der Menüplan konnte nicht geladen werden.
        </p>
      ) : !menu.data?.menu_plan ? (
        <p className="mt-2">Erstelle zuerst einen Menüplan für dieses Lager.</p>
      ) : (
        <div className="mt-3 space-y-2">
          {generate.isError && (
            <p role="alert" className="text-red-700">
              Die Einkaufsliste konnte nicht generiert werden.
            </p>
          )}
          <Button
            type="button"
            disabled={generate.isPending}
            onClick={() => generate.mutate({ confirm_removals: false })}
          >
            Einkaufsliste generieren
          </Button>
        </div>
      )}
    </section>
  )
}

export function ShoppingListsPage() {
  const lists = useShoppingLists()
  const camps = useCamps()
  const [params, setParams] = useSearchParams()
  const selected = params.get('camp') ?? ''
  const camp = camps.data?.find(({ id }) => String(id) === selected)
  const missingCamp = !!selected && !camp && camps.isSuccess
  const shown = selected
    ? lists.data?.filter(({ camp_id }) => String(camp_id) === selected)
    : lists.data

  return (
    <>
      <h1 className="mb-8 text-3xl font-bold">Deine Einkaufslisten</h1>
      <div className="mb-6 max-w-sm">
        <Field label="Lager">
          <Select
            value={camp || missingCamp ? selected : ''}
            disabled={camps.isLoading || camps.isError}
            onChange={(event) => {
              const value = event.target.value
              setParams(value ? { camp: value } : {})
            }}
          >
            <option value="">Alle Lager</option>
            {missingCamp && <option value={selected}>Lager nicht gefunden</option>}
            {camps.data?.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        {camps.isError && <p role="alert">Lager konnten nicht geladen werden.</p>}
        {missingCamp && <p role="alert">Dieses Lager wurde nicht gefunden.</p>}
      </div>
      {lists.isLoading ? (
        <p role="status">Einkaufslisten werden geladen …</p>
      ) : lists.isError ? (
        <p role="alert">Einkaufslisten konnten nicht geladen werden.</p>
      ) : (
        <div className="space-y-6">
          {!shown?.length && <p>Noch keine Einkaufslisten vorhanden.</p>}
          {camp && !shown?.length && (
            <InitialGeneration key={camp.id} camp={camp.id} name={camp.name} />
          )}
          {shown?.map((list) => (
            <SavedList key={list.id} list={list} />
          ))}
        </div>
      )}
    </>
  )
}

function SavedList({ list }: { list: ShoppingList }) {
  return (
    <section className="rounded-2xl border bg-white p-6 shadow-sm">
      <h2 className="text-xl font-bold">{list.camp_name}</h2>
      <p className="mt-2 text-sm text-stone-600">
        Letzte Generierung:{' '}
        <time dateTime={list.generated_at}>
          {new Date(list.generated_at).toLocaleString('de-CH')}
        </time>
      </p>
      <p
        className={`mt-2 text-sm font-semibold ${list.is_stale ? 'text-amber-700' : 'text-forest'}`}
      >
        {list.is_stale ? 'Veraltet – bitte neu generieren.' : 'Aktuell'}
      </p>
      <Link
        className="mt-2 inline-block text-sm font-semibold text-forest underline"
        to={`/camps/${list.camp_id}/menu`}
      >
        Menüplan ansehen →
      </Link>
      <h3 className="sr-only">Gespeicherte Zutaten</h3>
      <GroupedItems items={list.items} listId={list.id} />
      <Regeneration camp={list.camp_id} />
    </section>
  )
}
