import axios from 'axios'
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
import { CampNavigation } from '@/components/CampNavigation'
import { useUnsavedChanges } from '@/hooks/unsaved-changes'
import {
  NotebookActions,
  NotebookDocument,
  NotebookHeader,
  NotebookSection,
} from '@/components/NotebookDocument'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/controls'

type Values = z.infer<typeof campSchema>
type Camp = components['schemas']['CampResponse']
type CampInput = components['schemas']['CampCreate']

function campSaveMessage(error: unknown, editing: boolean) {
  if (axios.isAxiosError<{ detail?: { message?: string } }>(error)) {
    switch (error.response?.status) {
      case 409:
        return editing
          ? (error.response.data?.detail?.message ??
              'Prüfe den Zeitraum und die bereits geplanten Mahlzeiten.')
          : 'Bitte prüfe, ob das Lager bereits existiert, oder ändere den Lagernamen.'
      case 404:
        return 'Dieses Lager ist nicht mehr verfügbar. Öffne die Lagerübersicht erneut.'
      case 422:
        return 'Bitte prüfe Lagername, Teilnehmerzahl und Zeitraum. Das Enddatum darf nicht vor dem Startdatum liegen.'
    }
  }
  return 'Das Lager konnte nicht gespeichert werden. Bitte versuche es erneut.'
}

export function CampForm() {
  const create = useCreateCamp()
  return <CampFields isSaving={create.isPending} save={(data) => create.mutateAsync(data)} />
}

export function CampEditPage() {
  const { id = '' } = useParams()
  const { data, isLoading } = useCamp(id)
  const update = useUpdateCamp(id)
  if (isLoading) return <p role="status">Lager wird geladen …</p>
  if (!data)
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
    setError,
    formState: { errors, dirtyFields, isDirty },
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
  const { allowNavigation } = useUnsavedChanges(isDirty)
  async function submit(values: Values) {
    try {
      const saved = await save({ ...values, location: values.location || null }, dirtyFields)
      toast(camp ? 'Lager gespeichert.' : 'Lager erstellt.')
      allowNavigation()
      navigate(camp ? '/camps' : `/camps/${saved.id}/menu`)
    } catch (error) {
      setError('root.save', { message: campSaveMessage(error, Boolean(camp)) })
    }
  }
  return (
    <NotebookDocument backTo="/camps" backLabel="Lager">
      <form onSubmit={handleSubmit(submit)} noValidate aria-labelledby="camp-editor-title">
        <NotebookHeader id="camp-editor-title" title={camp ? 'Lager bearbeiten' : 'Neues Lager'}>
          {camp && (
            <div className="mt-3 space-y-2">
              <p className="break-words font-semibold">{camp.name}</p>
              <CampNavigation campId={camp.id} section="details" />
            </div>
          )}
        </NotebookHeader>
        <NotebookSection title="Lagerdetails">
          <Field label="Lagername" error={errors.name?.message}>
            <Input {...register('name')} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            <Field label="Ort (optional)" error={errors.location?.message}>
              <Input {...register('location')} />
            </Field>
            <Field label="Anzahl Personen" error={errors.headcount?.message}>
              <Input type="number" min="1" step="1" {...register('headcount')} />
            </Field>
          </div>
        </NotebookSection>
        <NotebookSection title="Zeitraum">
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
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
              Ein neues Startdatum verschiebt auch die geplanten Mahlzeiten.
            </p>
          )}
        </NotebookSection>
        <NotebookActions>
          {errors.root?.save?.message && (
            <p role="alert" className="text-sm text-red-700">
              {errors.root.save.message}
            </p>
          )}
          <Button type="submit" disabled={isSaving}>
            {isSaving ? 'Wird gespeichert …' : camp ? 'Änderungen speichern' : 'Lager erstellen'}
          </Button>
        </NotebookActions>
      </form>
    </NotebookDocument>
  )
}
