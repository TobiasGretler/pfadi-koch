import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { z } from 'zod'
import { campSchema } from '../lib/validation'
import { useCamp, useUpdateCamp } from '../hooks/camp-menu'
import { useCreateCamp } from '../hooks/resources'
import type { components } from '../types/api'
import { useToast } from '../lib/toast'
import { changedFields } from '../lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/controls'

type Values = z.infer<typeof campSchema>
type Camp = components['schemas']['CampResponse']
type CampInput = components['schemas']['CampCreate']

export function CampForm() {
  const create = useCreateCamp()
  return <CampFields isSaving={create.isPending} save={(data) => create.mutateAsync(data)} />
}

export function CampEditPage() {
  const { id = '' } = useParams()
  const { data, isLoading, isError } = useCamp(id)
  const update = useUpdateCamp(id)
  if (isLoading) return <p role="status">Lager wird geladen …</p>
  if (isError || !data)
    return (
      <>
        <h1 className="text-2xl font-bold">Lager nicht verfügbar</h1>
        <p role="alert" className="mt-3">
          Das Lager konnte nicht geladen werden.
        </p>
        <Link to="/camps" className="mt-4 inline-block text-forest underline">
          Zu den Lagern
        </Link>
      </>
    )
  return (
    <CampFields
      key={data.id}
      camp={data}
      isSaving={update.isPending}
      save={(input, dirty) => update.mutateAsync(changedFields(input, dirty))}
    />
  )
}

function CampFields({
  camp,
  isSaving,
  save,
}: {
  camp?: Camp
  isSaving: boolean
  save: (input: CampInput, dirty: Partial<Record<keyof CampInput, unknown>>) => Promise<Camp>
}) {
  const {
    register,
    handleSubmit,
    formState: { errors, dirtyFields },
  } = useForm<Values>({
    resolver: zodResolver(campSchema),
    defaultValues: {
      name: camp?.name ?? '',
      location: camp?.location ?? '',
      start_date: camp?.start_date ?? '',
      end_date: camp?.end_date ?? '',
      headcount: camp?.headcount ?? 1,
    },
  })
  const navigate = useNavigate()
  const toast = useToast()
  async function submit(values: Values) {
    try {
      await save({ ...values, location: values.location || null }, dirtyFields)
      toast(camp ? 'Lager gespeichert.' : 'Lager erstellt.')
      navigate('/camps')
    } catch {
      /* Global API notification. */
    }
  }
  return (
    <div className="max-w-2xl">
      <Link className="text-sm font-semibold text-forest underline" to="/camps">
        ← Lager
      </Link>
      <h1 className="mb-6 mt-4 text-3xl font-bold">{camp ? 'Lager bearbeiten' : 'Neues Lager'}</h1>
      <form
        onSubmit={handleSubmit(submit)}
        noValidate
        className="space-y-5 rounded-2xl border bg-white p-6 shadow-sm"
      >
        <Field label="Lagername" error={errors.name?.message}>
          <Input {...register('name')} />
        </Field>
        <Field label="Ort (optional)" error={errors.location?.message}>
          <Input {...register('location')} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Startdatum" error={errors.start_date?.message}>
            <Input
              type="date"
              aria-describedby={camp ? 'camp-date-help' : undefined}
              {...register('start_date')}
            />
          </Field>
          <Field label="Enddatum" error={errors.end_date?.message}>
            <Input
              type="date"
              aria-describedby={camp ? 'camp-date-help' : undefined}
              {...register('end_date')}
            />
          </Field>
        </div>
        {camp && (
          <p id="camp-date-help" className="text-sm text-stone-600">
            Wenn du das Startdatum verschiebst, verschieben sich auch die geplanten Mahlzeiten.
            Entferne zuerst die Zuweisungen auf den Tagen, die beim Kürzen wegfallen würden.
          </p>
        )}
        <Field label="Anzahl Personen" error={errors.headcount?.message}>
          <Input type="number" min="1" step="1" {...register('headcount')} />
        </Field>
        <Button type="submit" disabled={isSaving}>
          {isSaving ? 'Wird gespeichert …' : camp ? 'Änderungen speichern' : 'Lager erstellen'}
        </Button>
      </form>
    </div>
  )
}
