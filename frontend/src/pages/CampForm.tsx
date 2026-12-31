import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { campSchema } from '../lib/validation'
import { useCreateCamp } from '../hooks/resources'
import { useToast } from '../lib/toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/controls'

type Values = z.infer<typeof campSchema>
export function CampForm() {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(campSchema),
    defaultValues: { name: '', location: '', start_date: '', end_date: '', headcount: 1 },
  })
  const create = useCreateCamp()
  const navigate = useNavigate()
  const toast = useToast()
  async function submit(values: Values) {
    try {
      await create.mutateAsync({ ...values, location: values.location || null })
      toast('Lager erstellt.')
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
      <h1 className="mb-6 mt-4 text-3xl font-bold">Neues Lager</h1>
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
            <Input type="date" {...register('start_date')} />
          </Field>
          <Field label="Enddatum" error={errors.end_date?.message}>
            <Input type="date" {...register('end_date')} />
          </Field>
        </div>
        <Field label="Anzahl Personen" error={errors.headcount?.message}>
          <Input type="number" min="1" step="1" {...register('headcount')} />
        </Field>
        <Button disabled={create.isPending}>
          {create.isPending ? 'Wird gespeichert …' : 'Lager erstellen'}
        </Button>
      </form>
    </div>
  )
}
