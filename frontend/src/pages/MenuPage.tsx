import { useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, useParams } from 'react-router-dom'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Field, Select } from '@/components/ui/controls'
import { Input } from '@/components/ui/input'
import { isMenuRevisionConflict, useChangeMenuSlot, useCreateMenu } from '../hooks/camp-menu'
import { useCampMenu, useCamps, useRecipes } from '../hooks/resources'
import { campDates, people } from '../lib/format'
import { useToast } from '../lib/toast'
import { mealLabels, mealTypes } from '../lib/validation'
import type { components } from '../types/api'

type Schemas = components['schemas']
type Camp = Schemas['CampResponse']
type Entry = Schemas['MenuEntryResponse']
type Assignment = Schemas['MenuEntryUpdate']
type Slot = Pick<Entry, 'day' | 'meal_type'>
type Selection = Slot & {
  edit: { revision: string; dateLabel: string } | null
}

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
        <ul className="divide-y border-y">
          {data.map((camp) => (
            <li key={camp.id}>
              <Link
                className="w-full flex-wrap gap-x-3 py-2 text-forest hover:underline"
                to={`/camps/${camp.id}/menu`}
              >
                <span className="font-semibold">{camp.name}</span>
                <span className="text-sm text-stone-600">{campDates(camp)}</span>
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
  const { data, isLoading, isFetching, refetch } = useCampMenu(id)
  const create = useCreateMenu(id)
  const toast = useToast()
  if (isLoading) return <p role="status">Lager und Menüplan werden geladen …</p>
  if (!data)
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
          <MenuCalendar
            key={plan.id}
            campId={id}
            camp={camp}
            plan={plan}
            refreshing={isFetching}
            reload={() => void refetch()}
          />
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

function RecipeLink({ entry }: { entry: Entry }) {
  return (
    <Link
      to={`/recipes/${entry.recipe_id}`}
      className="text-forest underline [overflow-wrap:anywhere]"
    >
      {entry.recipe_title}
    </Link>
  )
}

function MenuCalendar({
  campId,
  camp,
  plan,
  refreshing,
  reload,
}: {
  campId: string
  camp: Camp
  plan: Schemas['MenuPlanResponse']
  refreshing: boolean
  reload: () => void
}) {
  const [singleDay, setSingleDay] = useState(
    () =>
      typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches,
  )
  const [selectedDay, setSelectedDay] = useState(1)
  const [dateDraft, setDateDraft] = useState<string | null>(null)
  const [activeSlot, setActiveSlot] = useState<Selection | null>(null)
  const [dirty, setDirty] = useState(false)
  const [navigationBlocked, setNavigationBlocked] = useState(false)
  const edit = activeSlot?.edit
  const slotButton = useRef<HTMLButtonElement>(null)
  const dayHeading = useRef<HTMLHeadingElement>(null)
  const focusDay = useRef(false)
  useLayoutEffect(() => {
    if (singleDay && focusDay.current) {
      dayHeading.current?.focus()
      focusDay.current = false
    }
  }, [singleDay])
  const change = useChangeMenuSlot(campId)
  const toast = useToast()
  useLayoutEffect(() => {
    if (activeSlot && !activeSlot.edit && !change.isPending) {
      const target = slotButton.current ?? dayHeading.current
      target?.focus()
    }
  }, [activeSlot, change.isPending])
  // Parsing ISO date-only strings gives midnight UTC, so local DST cannot shift the day index.
  const start = Date.parse(camp.start_date)
  const dayCount = (Date.parse(camp.end_date) - start) / dayMilliseconds + 1
  // Keep an open editor visible if a refresh shortens the camp past its day.
  const activeDay = edit && activeSlot ? activeSlot.day : Math.min(selectedDay, dayCount)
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
  function navigate(action: () => void) {
    if (dirty) {
      setNavigationBlocked(true)
      return
    }
    finishEditing(null)
    action()
  }
  function jumpTo(day: number) {
    if (day === activeDay) return
    navigate(() => setSelectedDay(day))
  }
  function finishEditing(slot: Selection | null) {
    change.reset()
    setDirty(false)
    setNavigationBlocked(false)
    setActiveSlot(slot)
  }
  return (
    <div className="mt-8">
      <h2 className={plan.name === 'Menüplan' ? 'sr-only' : 'text-xl font-bold'}>{plan.name}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          variant={singleDay ? 'outline' : 'default'}
          aria-pressed={!singleDay}
          disabled={change.isPending}
          onClick={() => {
            if (singleDay) navigate(() => setSingleDay(false))
          }}
        >
          Gesamtansicht
        </Button>
        <Button
          type="button"
          variant={singleDay ? 'default' : 'outline'}
          aria-pressed={singleDay}
          disabled={change.isPending}
          onClick={() => setSingleDay(true)}
        >
          Tagesansicht
        </Button>
      </div>
      {singleDay ? (
        <nav aria-label="Lagertag wechseln" className="mt-4 flex flex-wrap items-end gap-2">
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
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={activeDay <= 1 || change.isPending}
              onClick={() => jumpTo(Math.min(activeDay - 1, dayCount))}
            >
              Vorheriger Tag
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={activeDay >= dayCount || change.isPending}
              onClick={() => jumpTo(activeDay + 1)}
            >
              Nächster Tag
            </Button>
          </div>
        </nav>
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
      <div className="mt-5 divide-y border-y">
        {days.map(({ day, iso, label }) => (
          <section key={day} aria-labelledby={`menu-day-${day}`} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <h3
                id={`menu-day-${day}`}
                ref={singleDay ? dayHeading : undefined}
                tabIndex={singleDay ? -1 : undefined}
                className="text-lg font-semibold"
              >
                Tag {day} · <time dateTime={iso}>{label}</time>
              </h3>
              {!singleDay && (
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Tag öffnen: ${label}`}
                  onClick={() => {
                    setSelectedDay(day)
                    focusDay.current = true
                    setSingleDay(true)
                  }}
                >
                  Tag öffnen
                </Button>
              )}
            </div>
            {!singleDay ? (
              <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 text-sm sm:grid-cols-5">
                {mealTypes.map((meal) => {
                  const entry = entries.get(`${day}:${meal}`)
                  return (
                    <div key={meal} className="contents sm:block">
                      <dt className="font-medium">{mealLabels[meal]}</dt>
                      <dd className="text-stone-600">
                        {entry ? <RecipeLink entry={entry} /> : '—'}
                      </dd>
                    </div>
                  )
                })}
              </dl>
            ) : (
              <ul className="mt-2 divide-y">
                {mealTypes.map((meal_type) => {
                  const entry = entries.get(`${day}:${meal_type}`)
                  const isActiveSlot = activeSlot?.day === day && activeSlot.meal_type === meal_type
                  const currentEdit = isActiveSlot ? edit : null
                  const meal = mealLabels[meal_type]
                  const removedDay = day > dayCount
                  const newerRevision = !!currentEdit && currentEdit.revision !== plan.updated_at
                  const conflict =
                    !change.isPending && (newerRevision || isMenuRevisionConflict(change.error))
                  return (
                    <li key={meal_type} className="py-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-3">
                        <div className="min-w-0 py-1 sm:grid sm:grid-cols-[7rem_minmax(0,1fr)] sm:items-center sm:gap-x-3">
                          <h4 className="font-semibold">{meal}</h4>
                          {entry ? (
                            <p className="text-sm text-stone-700">
                              <RecipeLink entry={entry} /> · <span>{people(entry.headcount)}</span>
                            </p>
                          ) : (
                            <p className="text-sm text-stone-500">Nicht geplant</p>
                          )}
                        </div>
                        {!currentEdit && !removedDay && (
                          <Button
                            ref={isActiveSlot ? slotButton : undefined}
                            type="button"
                            variant="outline"
                            disabled={change.isPending}
                            onClick={() =>
                              navigate(() =>
                                setActiveSlot({
                                  day,
                                  meal_type,
                                  edit: { revision: plan.updated_at, dateLabel: label },
                                }),
                              )
                            }
                          >
                            {meal} {entry ? 'bearbeiten' : 'planen'}
                          </Button>
                        )}
                      </div>
                      {currentEdit && (
                        <SlotEditor
                          key={meal_type}
                          mealType={meal_type}
                          entry={entry}
                          headcount={camp.headcount}
                          busy={change.isPending}
                          onDirtyChange={setDirty}
                          navigationBlocked={dirty && navigationBlocked}
                          review={
                            removedDay ? (
                              <p role="alert" className="text-sm">
                                Dieser Tag liegt nicht mehr im Lagerzeitraum. Die Zuweisung kann
                                hier nicht gespeichert werden.
                              </p>
                            ) : conflict ? (
                              <div className="grid justify-items-start gap-1">
                                <p role="alert" className="text-sm">
                                  Der Menüplan hat sich geändert. Prüfe den aktuellen Stand oben.
                                  {currentEdit.dateLabel !== label &&
                                    ` Der Entwurf war für ${currentEdit.dateLabel}.`}
                                </p>
                                <Button
                                  type="button"
                                  variant="outline"
                                  disabled={change.isPending || refreshing}
                                  onClick={() => {
                                    if (!newerRevision) {
                                      reload()
                                      return
                                    }
                                    change.reset()
                                    setActiveSlot({
                                      day,
                                      meal_type,
                                      edit: { revision: plan.updated_at, dateLabel: label },
                                    })
                                  }}
                                >
                                  {newerRevision
                                    ? 'Aktuellen Stand übernehmen'
                                    : 'Menüplan neu laden'}
                                </Button>
                              </div>
                            ) : null
                          }
                          onCancel={() => finishEditing({ day, meal_type, edit: null })}
                          onChange={(assignment) =>
                            change.mutate(
                              {
                                day,
                                meal_type,
                                assignment,
                                expected_updated_at: currentEdit.revision,
                              },
                              {
                                onSuccess: () => {
                                  finishEditing({ day, meal_type, edit: null })
                                  toast(
                                    assignment ? 'Zuweisung gespeichert.' : 'Zuweisung entfernt.',
                                  )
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
            )}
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
  review,
  navigationBlocked,
  onDirtyChange,
  onCancel,
  onChange,
}: {
  mealType: Entry['meal_type']
  entry?: Entry
  headcount: number
  busy: boolean
  review: ReactElement | null
  navigationBlocked: boolean
  onDirtyChange: (dirty: boolean) => void
  onCancel: () => void
  onChange: (assignment: Assignment | null) => void
}) {
  const { data: recipes, isLoading, isError } = useRecipes()
  const cancelButton = useRef<HTMLButtonElement>(null)
  const navigationNotice = useRef<HTMLParagraphElement>(null)
  const focusedOnOpen = useRef(false)
  const {
    register,
    handleSubmit,
    setFocus,
    formState: { errors, isDirty },
  } = useForm<Assignment>({
    resolver: zodResolver(assignmentSchema),
    defaultValues: { recipe_id: entry?.recipe_id ?? 0, headcount: entry?.headcount ?? headcount },
  })
  useLayoutEffect(() => {
    onDirtyChange(isDirty)
  }, [isDirty, onDirtyChange])
  useLayoutEffect(() => {
    if (navigationBlocked) navigationNotice.current?.focus()
  }, [navigationBlocked])
  const matching: ReactElement[] = []
  const others: ReactElement[] = []
  if (recipes) {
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
      className="my-2 border-l-2 border-forest bg-stone-50 p-3"
      onSubmit={handleSubmit((assignment) => {
        if (!busy && !review) onChange(assignment)
      })}
      noValidate
    >
      {review}
      {isLoading ? (
        <p role="status">Rezepte werden geladen …</p>
      ) : isError && !recipes ? (
        <p role="alert">Rezepte konnten nicht geladen werden.</p>
      ) : canAssign ? (
        <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
          <Field label="Rezept" error={errors.recipe_id?.message}>
            <Select
              aria-invalid={!!errors.recipe_id}
              {...register('recipe_id', { setValueAs: Number })}
            >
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
              {...register('headcount', { setValueAs: Number })}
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
      {navigationBlocked && (
        <p ref={navigationNotice} tabIndex={-1} role="status" className="mt-2 text-sm font-medium">
          Speichere die Zuweisung oder brich die Bearbeitung ab, bevor du wechselst.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {canAssign && (
          <Button type="submit" disabled={busy || !!review}>
            Zuweisung speichern
          </Button>
        )}
        <Button ref={cancelButton} type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          Abbrechen
        </Button>
        {busy && <span role="status">Änderung wird gespeichert …</span>}
      </div>
      {entry && !review && (
        <details className="mt-2 border-t">
          <summary className="cursor-pointer content-center py-2 text-sm font-medium">
            Zuweisung entfernen …
          </summary>
          <Button
            type="button"
            variant="outline"
            className="text-red-700"
            disabled={busy}
            onClick={() => onChange(null)}
          >
            Zuweisung entfernen
          </Button>
        </details>
      )}
    </form>
  )
}
