import { useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, useParams } from 'react-router-dom'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Field, Select } from '@/components/ui/controls'
import { Input } from '@/components/ui/input'
import { useChangeMenuSlot, useCreateMenu } from '../hooks/camp-menu'
import { useCampMenu, useCamps, useRecipes } from '../hooks/resources'
import { campDates, people } from '../lib/format'
import { useToast } from '../lib/toast'
import { mealLabels, mealTypes } from '../lib/validation'
import type { components } from '../types/api'

type Schemas = components['schemas']
type Camp = Schemas['CampResponse']
type Entry = Schemas['MenuEntryResponse']
type Assignment = Schemas['MenuEntryUpdate']

const calendarDate = new Intl.DateTimeFormat('de-CH', { dateStyle: 'full', timeZone: 'UTC' })
const dayMilliseconds = 86_400_000
const daysPerPage = 31
const assignmentSchema = z.object({
  recipe_id: z.coerce.number().int().positive('Bitte ein Rezept auswählen.'),
  headcount: z.coerce
    .number()
    .int('Bitte eine ganze Zahl eingeben.')
    .positive('Bitte eine positive Anzahl eingeben.')
    .max(2147483647, 'Maximal 2147483647 eingeben.'),
})

export function MenuIndexPage() {
  const { data, isLoading, isError } = useCamps()
  return (
    <>
      <h1 className="mb-8 text-3xl font-bold">Deine Menüpläne</h1>
      {isLoading ? (
        <p role="status">Lager werden geladen …</p>
      ) : isError ? (
        <p role="alert">Lager konnten nicht geladen werden.</p>
      ) : data?.length ? (
        <ul className="grid gap-3">
          {data.map((camp) => (
            <li key={camp.id}>
              <Link
                className="block rounded-xl border bg-white p-5 text-forest hover:underline"
                to={`/camps/${camp.id}/menu`}
              >
                <span className="font-semibold">{camp.name}</span> · {campDates(camp)}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          Noch keine Lager vorhanden.{' '}
          <Link className="text-forest underline" to="/camps/new">
            Erstes Lager erstellen
          </Link>
        </p>
      )}
    </>
  )
}

export function MenuPage() {
  const { id = '' } = useParams()
  const { data, isLoading, isError } = useCampMenu(id)
  const create = useCreateMenu(id)
  const toast = useToast()
  if (isLoading) return <p role="status">Lager und Menüplan werden geladen …</p>
  if (isError || !data)
    return (
      <div>
        <h1 className="text-2xl font-bold">Menüplan nicht verfügbar</h1>
        <p className="mt-3" role="alert">
          Das Lager konnte nicht geladen werden.
        </p>
        <Link className="mt-4 inline-block text-forest underline" to="/camps">
          Zu den Lagern
        </Link>
      </div>
    )
  const { camp, menu_plan: plan } = data
  return (
    <>
      <Link to="/camps" className="text-sm font-semibold text-forest underline">
        ← Lager
      </Link>
      <h1 className="mt-4 text-3xl font-bold">Menüplan · {camp.name}</h1>
      <p className="mt-2 text-stone-600">{campDates(camp)}</p>
      {plan ? (
        <>
          <Button asChild variant="outline" className="mt-4">
            <Link to={`/shopping-lists?camp=${camp.id}`}>Einkaufsliste öffnen</Link>
          </Button>
          <MenuCalendar key={plan.id} campId={id} camp={camp} plan={plan} />
        </>
      ) : (
        <div className="mt-8 rounded-xl border bg-white p-6">
          <p className="font-semibold">Noch kein Menüplan vorhanden.</p>
          <Button
            type="button"
            className="mt-3"
            disabled={create.isPending}
            onClick={() =>
              create.mutate(undefined, { onSuccess: () => toast('Menüplan erstellt.') })
            }
          >
            {create.isPending ? 'Wird erstellt …' : 'Menüplan erstellen'}
          </Button>
        </div>
      )}
    </>
  )
}

function MenuCalendar({
  campId,
  camp,
  plan,
}: {
  campId: string
  camp: Camp
  plan: Schemas['MenuPlanResponse']
}) {
  const [singleDay, setSingleDay] = useState(false)
  const [selectedDay, setSelectedDay] = useState(1)
  const [dateDraft, setDateDraft] = useState<string | null>(null)
  const [activeSlot, setActiveSlot] = useState<
    (Pick<Entry, 'day' | 'meal_type'> & { editing: boolean }) | null
  >(null)
  const editing = activeSlot?.editing ? activeSlot : null
  const slotButton = useRef<HTMLButtonElement>(null)
  const change = useChangeMenuSlot(campId)
  const toast = useToast()
  useLayoutEffect(() => {
    if (activeSlot && !activeSlot.editing && !change.isPending) {
      slotButton.current?.focus()
    }
  }, [activeSlot, change.isPending])
  // Parsing ISO date-only strings gives midnight UTC, so local DST cannot shift the day index.
  const start = Date.parse(camp.start_date)
  const dayCount = (Date.parse(camp.end_date) - start) / dayMilliseconds + 1
  const activeDay = Math.min(selectedDay, dayCount)
  const firstDay = singleDay
    ? activeDay
    : Math.floor((activeDay - 1) / daysPerPage) * daysPerPage + 1
  const lastDay = singleDay ? activeDay : Math.min(firstDay + daysPerPage - 1, dayCount)
  const days = useMemo(
    () =>
      Array.from({ length: lastDay - firstDay + 1 }, (_, index) => {
        const day = firstDay + index
        const date = new Date(start + (day - 1) * dayMilliseconds)
        return { day, iso: date.toISOString().slice(0, 10), label: calendarDate.format(date) }
      }),
    [start, firstDay, lastDay],
  )
  const entries = useMemo(
    () => new Map(plan.entries.map((entry) => [`${entry.day}:${entry.meal_type}`, entry])),
    [plan.entries],
  )
  function jumpTo(day: number) {
    setSelectedDay(day)
    setActiveSlot(null)
  }
  function closeEditor(day: number, meal_type: Entry['meal_type']) {
    setActiveSlot({ day, meal_type, editing: false })
  }
  return (
    <div className="mt-8">
      <h2 className="text-xl font-bold">{plan.name}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          variant={singleDay ? 'outline' : 'default'}
          aria-pressed={!singleDay}
          disabled={change.isPending}
          onClick={() => setSingleDay(false)}
        >
          Gesamtansicht
        </Button>
        <Button
          type="button"
          variant={singleDay ? 'default' : 'outline'}
          aria-pressed={singleDay}
          disabled={change.isPending}
          onClick={() => {
            if (editing) setSelectedDay(editing.day)
            setSingleDay(true)
          }}
        >
          Tagesansicht
        </Button>
      </div>
      {singleDay ? (
        <div className="mt-4 max-w-sm">
          <Field label="Lagertag">
            <Input
              type="date"
              min={camp.start_date}
              max={camp.end_date}
              value={dateDraft ?? days[0].iso}
              disabled={change.isPending}
              onChange={(event) => {
                const { value, valueAsNumber } = event.target
                const dayOffset = (valueAsNumber - start) / dayMilliseconds
                if (dayOffset >= 0 && dayOffset < dayCount) {
                  jumpTo(dayOffset + 1)
                  setDateDraft(null)
                } else {
                  setDateDraft(value)
                }
              }}
              onBlur={() => setDateDraft(null)}
            />
          </Field>
        </div>
      ) : dayCount > daysPerPage ? (
        <nav aria-label="Lagertage im Menüplan" className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={firstDay === 1 || change.isPending}
            onClick={() => jumpTo(firstDay - daysPerPage)}
          >
            Zurück
          </Button>
          <p role="status" className="text-sm text-stone-600">
            Tage {firstDay}–{lastDay} von {dayCount}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={lastDay === dayCount || change.isPending}
            onClick={() => jumpTo(lastDay + 1)}
          >
            Weiter
          </Button>
        </nav>
      ) : null}
      <div className="mt-5 grid gap-5">
        {days.map(({ day, iso, label }) => (
          <section
            key={day}
            aria-labelledby={`menu-day-${day}`}
            className="rounded-xl border bg-white p-5"
          >
            <h3 id={`menu-day-${day}`} className="text-lg font-semibold">
              Tag {day} · <time dateTime={iso}>{label}</time>
            </h3>
            <ul className="mt-3 divide-y">
              {mealTypes.map((meal_type) => {
                const entry = entries.get(`${day}:${meal_type}`)
                const isActiveSlot = activeSlot?.day === day && activeSlot.meal_type === meal_type
                const isEditing = isActiveSlot && activeSlot.editing
                const meal = mealLabels[meal_type]
                return (
                  <li key={meal_type} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="font-semibold">{meal}</h4>
                        {entry ? (
                          <p className="mt-1 text-sm text-stone-700">
                            <span>{entry.recipe_title}</span> ·{' '}
                            <span>{people(entry.headcount)}</span>
                          </p>
                        ) : (
                          <p className="mt-1 text-sm text-stone-500">Nicht geplant</p>
                        )}
                      </div>
                      {!isEditing && (
                        <Button
                          ref={isActiveSlot ? slotButton : undefined}
                          type="button"
                          variant="outline"
                          disabled={change.isPending}
                          onClick={() => setActiveSlot({ day, meal_type, editing: true })}
                        >
                          {meal} {entry ? 'bearbeiten' : 'planen'}
                        </Button>
                      )}
                    </div>
                    {isEditing && (
                      <SlotEditor
                        mealType={meal_type}
                        entry={entry}
                        headcount={camp.headcount}
                        busy={change.isPending}
                        onCancel={() => closeEditor(day, meal_type)}
                        onChange={(assignment) =>
                          change.mutate(
                            { day, meal_type, assignment },
                            {
                              onSuccess: () => {
                                closeEditor(day, meal_type)
                                toast(assignment ? 'Zuweisung gespeichert.' : 'Zuweisung entfernt.')
                              },
                            },
                          )
                        }
                      />
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

function SlotEditor({
  mealType,
  entry,
  headcount,
  busy,
  onCancel,
  onChange,
}: {
  mealType: Entry['meal_type']
  entry?: Entry
  headcount: number
  busy: boolean
  onCancel: () => void
  onChange: (assignment: Assignment | null) => void
}) {
  const { data: recipes, isLoading, isError } = useRecipes()
  const cancelButton = useRef<HTMLButtonElement>(null)
  const focusedOnOpen = useRef(false)
  const {
    register,
    handleSubmit,
    setFocus,
    formState: { errors },
  } = useForm<Assignment>({
    resolver: zodResolver(assignmentSchema),
    defaultValues: { recipe_id: entry?.recipe_id ?? 0, headcount: entry?.headcount ?? headcount },
  })
  const matching: ReactElement[] = []
  const others: ReactElement[] = []
  if (!isError && recipes) {
    for (const recipe of recipes) {
      const sameMealType = recipe.meal_type === mealType
      const group = sameMealType ? matching : others
      group.push(
        <option value={recipe.id} key={recipe.id}>
          {recipe.title}
          {!sameMealType && ` · ${mealLabels[recipe.meal_type]}`}
        </option>,
      )
    }
  }
  const canAssign = matching.length > 0 || others.length > 0
  const recipeReady = !isLoading && canAssign
  useLayoutEffect(() => {
    const cancel = cancelButton.current
    if (!focusedOnOpen.current) {
      focusedOnOpen.current = true
      if (recipeReady) setFocus('recipe_id')
      else cancel?.focus()
    } else if (recipeReady && cancel?.ownerDocument.activeElement === cancel) {
      setFocus('recipe_id')
    }
  }, [recipeReady, setFocus])

  return (
    <form
      className="mt-3 rounded-lg bg-stone-50 p-4"
      onSubmit={handleSubmit((assignment) => onChange(assignment))}
      noValidate
    >
      {isLoading ? (
        <p role="status">Rezepte werden geladen …</p>
      ) : isError ? (
        <p role="alert">Rezepte konnten nicht geladen werden.</p>
      ) : canAssign ? (
        <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
          <Field label="Rezept" error={errors.recipe_id?.message}>
            <Select aria-invalid={!!errors.recipe_id} {...register('recipe_id')}>
              <option value="0">Rezept auswählen</option>
              {matching.length > 0 && (
                <optgroup label={`Für ${mealLabels[mealType]}`}>{matching}</optgroup>
              )}
              {others.length > 0 && <optgroup label="Andere Mahlzeitentypen">{others}</optgroup>}
            </Select>
          </Field>
          <Field label="Anzahl Personen" error={errors.headcount?.message}>
            <Input
              type="number"
              min="1"
              step="1"
              aria-invalid={!!errors.headcount}
              {...register('headcount')}
            />
          </Field>
        </fieldset>
      ) : (
        <p>
          Noch keine Rezepte vorhanden.{' '}
          <Link className="text-forest underline" to="/recipes/new">
            Rezept erstellen
          </Link>
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {canAssign && (
          <Button type="submit" disabled={busy}>
            Zuweisung speichern
          </Button>
        )}
        {entry && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => onChange(null)}>
            Zuweisung entfernen
          </Button>
        )}
        <Button ref={cancelButton} type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          Abbrechen
        </Button>
        {busy && <span role="status">Änderung wird gespeichert …</span>}
      </div>
    </form>
  )
}
