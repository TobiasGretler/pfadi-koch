import { zodResolver } from '@hookform/resolvers/zod'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { Button } from '../components/ui/button'
import { Field, Select } from '../components/ui/controls'
import { Input } from '../components/ui/input'
import { useCampMenu, useCamps } from '../hooks/resources'
import {
  isShoppingConflict,
  isShoppingMissing,
  isShoppingOutcomeUnknown,
  shoppingError,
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
  amounts: z.record(
    z.string(),
    z
      .string()
      .trim()
      .regex(
        /^(?:\d{1,31}(?:[,.]\d{1,13})?)?$/,
        'Gib eine nicht negative Menge mit höchstens 13 Nachkommastellen ein.',
      ),
  ),
})

type OverrideFields = z.infer<typeof overrideSchema>

function itemKey(item: ShoppingItem) {
  return `${item.ingredient_id}:${item.unit}`
}

function comparableAmount(amount: string) {
  if (!amount) return ''
  const [whole, fraction = ''] = amount.replace(',', '.').split('.')
  const decimals = fraction.replace(/0+$/, '')
  return `${whole.replace(/^0+(?=\d)/, '')}${decimals ? `.${decimals}` : ''}`
}

function GroupedItems({
  items,
  renderOverride,
}: {
  items: ShoppingItem[]
  renderOverride?: (item: ShoppingItem) => ReactNode
}) {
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
    <div className="mt-4 space-y-3">
      {[...groups]
        .sort(([a], [b]) => a.localeCompare(b, 'de-CH'))
        .map(([category, group]) => (
          <div key={category}>
            <h4 className="border-b pb-1 text-sm font-semibold text-stone-700">{category}</h4>
            <ul className="divide-y">
              {group
                .sort(
                  (a, b) =>
                    a.ingredient_name.localeCompare(b.ingredient_name, 'de-CH') ||
                    a.unit.localeCompare(b.unit),
                )
                .map((item) => (
                  <li
                    key={itemKey(item)}
                    className="grid grid-cols-2 items-baseline gap-x-3 gap-y-1 py-1.5"
                  >
                    <p className="min-w-0 break-words font-medium">{item.ingredient_name}</p>
                    <div className="min-w-0 break-words text-right tabular-nums">
                      <p className="font-medium">
                        {item.amount_override ?? item.amount} {item.unit}
                      </p>
                      {item.amount_override !== null && (
                        <p className="text-sm text-stone-600">
                          Manuell angepasst · Berechnet: {item.amount} {item.unit}
                        </p>
                      )}
                    </div>
                    {renderOverride && <div className="col-start-2">{renderOverride(item)}</div>}
                  </li>
                ))}
            </ul>
          </div>
        ))}
    </div>
  )
}

function OverrideEditor({ list, close }: { list: ShoppingList; close: () => void }) {
  const hint = useId()
  const toast = useToast()
  const save = useUpdateShoppingItem(list.id)
  const form = useRef<HTMLFormElement>(null)
  const [originalItems] = useState(list.items)
  const baseline = useRef<Record<string, string> | null>(null)
  if (!baseline.current) {
    baseline.current = Object.fromEntries(
      originalItems.map((item) => [itemKey(item), item.amount_override ?? '']),
    )
  }
  const savedAmounts = baseline.current
  const [failures, setFailures] = useState<Record<string, { message: string; blocked: boolean }>>(
    {},
  )
  const focusFailure = useRef(false)
  const {
    control,
    handleSubmit,
    resetField,
    formState: { isSubmitting, submitCount },
  } = useForm<OverrideFields>({
    resolver: zodResolver(overrideSchema),
    defaultValues: { amounts: savedAmounts },
  })

  useLayoutEffect(() => {
    form.current?.querySelector('input')?.focus()
  }, [])

  useLayoutEffect(() => {
    if (!isSubmitting && focusFailure.current) {
      focusFailure.current = false
      form.current
        ?.querySelector<HTMLElement>('input[aria-invalid="true"]:not(:disabled), [data-save-error]')
        ?.focus()
    }
  }, [isSubmitting, submitCount])

  async function apply({ amounts }: OverrideFields) {
    const remaining = { ...failures }
    let saved = false
    for (const item of originalItems) {
      const key = itemKey(item)
      if (
        remaining[key]?.blocked ||
        comparableAmount(amounts[key]) === comparableAmount(savedAmounts[key])
      )
        continue

      const amount = amounts[key].replace(',', '.')
      try {
        await save.mutateAsync({
          ingredient: item.ingredient_id,
          unit: item.unit,
          data: { amount_override: amount || null },
        })
        savedAmounts[key] = amount
        resetField(`amounts.${key}`, { defaultValue: amount })
        delete remaining[key]
        saved = true
      } catch (error) {
        const unknown = isShoppingOutcomeUnknown(error)
        remaining[key] = {
          blocked: unknown || isShoppingMissing(error),
          message: unknown
            ? 'Der Speicherstatus der Menge ist unklar. Prüfe die angezeigte Menge, bevor du die Position erneut bearbeitest.'
            : shoppingError(error, 'Die Menge konnte nicht gespeichert werden.'),
        }
      }
    }
    if (saved) toast('Mengen gespeichert.')
    if (Object.keys(remaining).length) {
      focusFailure.current = true
      setFailures(remaining)
    } else {
      close()
    }
  }

  const currentItems = new Map(list.items.map((item) => [itemKey(item), item]))

  return (
    <form
      ref={form}
      onSubmit={handleSubmit(apply, () => {
        focusFailure.current = true
      })}
    >
      <p id={hint} className="mt-3 text-sm text-stone-600">
        Feld leeren und speichern, um wieder die berechnete Menge zu verwenden.
      </p>
      <GroupedItems
        items={originalItems.map((item) => currentItems.get(itemKey(item)) ?? item)}
        renderOverride={(item) => {
          const key = itemKey(item)
          const failure = failures[key]
          const errorId = `${hint}-${key}`
          return (
            <Controller
              control={control}
              name={`amounts.${key}`}
              render={({ field, fieldState }) => {
                const message = fieldState.error?.message ?? failure?.message
                return (
                  <>
                    <Input
                      {...field}
                      aria-label={`Manuelle Menge für ${item.ingredient_name} (${item.unit})`}
                      aria-invalid={fieldState.invalid || !!failure}
                      aria-describedby={message ? `${hint} ${errorId}` : hint}
                      inputMode="decimal"
                      className="ml-auto min-h-11 max-w-48 text-right tabular-nums"
                      disabled={isSubmitting || failure?.blocked}
                      onChange={(event) => {
                        field.onChange(event)
                        if (failure) {
                          setFailures((current) => {
                            const next = { ...current }
                            delete next[key]
                            return next
                          })
                        }
                      }}
                    />
                    {message && (
                      <p
                        id={errorId}
                        role="alert"
                        tabIndex={-1}
                        data-save-error={failure ? '' : undefined}
                        className="mt-1 text-sm text-red-700"
                      >
                        {message}
                      </p>
                    )}
                  </>
                )
              }}
            />
          )
        }}
      />
      {Object.keys(failures).length > 0 && (
        <p className="mt-3 text-sm text-stone-600">
          Erfolgreich gespeicherte Mengen bleiben erhalten. Abbrechen verwirft nur offene
          Änderungen.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11" disabled={isSubmitting}>
          {isSubmitting ? 'Mengen werden gespeichert …' : 'Mengen speichern'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          disabled={isSubmitting}
          onClick={close}
        >
          Abbrechen
        </Button>
      </div>
    </form>
  )
}

function Regeneration({
  camp,
  editing,
  onBusyChange,
}: {
  camp: number
  editing: boolean
  onBusyChange: (busy: boolean) => void
}) {
  const heading = useId()
  const request = useShoppingPreview(camp)
  const generate = useGenerateShoppingList(camp)
  const [preview, setPreview] = useState<ShoppingPreview>()
  const [confirmed, setConfirmed] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const previewHeading = useRef<HTMLHeadingElement>(null)
  const restoreFocus = useRef(false)
  const busy = !!preview || request.isPending || generate.isPending
  useLayoutEffect(() => onBusyChange(busy), [busy, onBusyChange])

  const conflict = isShoppingConflict(generate.error)
  const unknown = isShoppingOutcomeUnknown(generate.error)
  const saveProblem = !generate.isError
    ? undefined
    : conflict
      ? 'Die Einkaufsliste hat sich geändert. Bitte lade eine neue Vorschau.'
      : unknown
        ? 'Der Speicherstatus der Neugenerierung ist unklar. Prüfe den aktuellen Stand, bevor du erneut speicherst.'
        : shoppingError(generate.error, 'Die Neugenerierung konnte nicht gespeichert werden.')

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
          if (
            isShoppingConflict(error) ||
            isShoppingMissing(error) ||
            isShoppingOutcomeUnknown(error)
          )
            closePreview()
        },
      },
    )
  }

  if (!preview)
    return (
      <div className="mt-4 space-y-2">
        {saveProblem && (
          <p role="alert" className="text-red-700">
            {saveProblem}
          </p>
        )}
        {request.isError && (
          <p role="alert" className="text-red-700">
            {isShoppingOutcomeUnknown(request.error)
              ? 'Die Vorschau konnte nicht geladen werden.'
              : shoppingError(request.error, 'Die Vorschau konnte nicht geladen werden.')}
          </p>
        )}
        <Button
          ref={trigger}
          type="button"
          disabled={editing || request.isPending || generate.isPending}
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
    <section aria-labelledby={heading} className="mt-5 border-l-2 border-forest/30 pl-4">
      <h3 id={heading} ref={previewHeading} tabIndex={-1} className="font-bold">
        Vorschau der Neugenerierung
      </h3>
      <GroupedItems items={preview.items} />
      {!!removals.length && (
        <div className="mt-4 space-y-2 border-t border-red-200 pt-3">
          <h4 className="font-semibold text-red-700">Entfallende manuelle Anpassungen</h4>
          <ul className="divide-y">
            {removals.map((item) => (
              <li
                key={`${item.ingredient_id}:${item.unit}`}
                className="grid grid-cols-2 items-baseline gap-x-4 py-2"
              >
                <span className="min-w-0 break-words">{item.ingredient_name}</span>
                <span className="min-w-0 break-words text-right tabular-nums">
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
      {saveProblem && (
        <p role="alert" className="mt-3 text-red-700">
          {saveProblem}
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
    <section className="border-t pt-5">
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
              {isShoppingOutcomeUnknown(generate.error)
                ? 'Der Speicherstatus ist unklar. Prüfe die Einkaufslisten, bevor du es erneut versuchst.'
                : shoppingError(generate.error, 'Die Einkaufsliste konnte nicht generiert werden.')}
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
  const heading = useId()
  const [editing, setEditing] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)

  useLayoutEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false
      trigger.current?.focus()
    }
  }, [editing])

  return (
    <section aria-labelledby={heading} className="border-t pt-5">
      <h2 id={heading} className="text-xl font-bold">
        {list.camp_name}
      </h2>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <p className="text-stone-600">
          Letzte Generierung:{' '}
          <time dateTime={list.generated_at}>
            {new Date(list.generated_at).toLocaleString('de-CH')}
          </time>
        </p>
        <p className={`font-semibold ${list.is_stale ? 'text-red-700' : 'text-forest'}`}>
          {list.is_stale ? 'Veraltet – bitte neu generieren.' : 'Aktuell'}
        </p>
        <Link className="font-semibold text-forest underline" to={`/camps/${list.camp_id}/menu`}>
          Menüplan ansehen →
        </Link>
      </div>
      <h3 className="sr-only">Gespeicherte Zutaten</h3>
      {editing ? (
        <OverrideEditor
          list={list}
          close={() => {
            restoreFocus.current = true
            setEditing(false)
          }}
        />
      ) : (
        <>
          <Button
            ref={trigger}
            type="button"
            variant="outline"
            className="mt-3 min-h-11"
            disabled={regenerating || !list.items.length}
            onClick={() => setEditing(true)}
          >
            Mengen bearbeiten
          </Button>
          <GroupedItems items={list.items} />
        </>
      )}
      <Regeneration camp={list.camp_id} editing={editing} onBusyChange={setRegenerating} />
    </section>
  )
}
