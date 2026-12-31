import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { loginSchema, registerSchema } from '../lib/validation'
import { useToast } from '../lib/toast'
import { Field } from '@/components/ui/controls'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Footer } from '../components/Layout'

type Values = z.infer<typeof registerSchema>
export function AuthPage({ register: registering }: { register: boolean }) {
  const [sent, setSent] = useState(false)
  const toast = useToast()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(registering ? registerSchema : loginSchema),
    defaultValues: { email: '', password: '', confirm: '' },
  })
  async function submit(values: Values) {
    if (!supabase) return
    try {
      if (registering) {
        const { data, error } = await supabase.auth.signUp({
          email: values.email,
          password: values.password,
          options: { emailRedirectTo: `${window.location.origin}/login` },
        })
        if (error) {
          toast(
            'Die Registrierung konnte nicht abgeschlossen werden. Bitte versuche es später erneut.',
            true,
          )
          return
        }
        // Email confirmation must be enabled in the Supabase project.
        if (data.session) await supabase.auth.signOut({ scope: 'local' })
        setSent(true)
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: values.email,
          password: values.password,
        })
        if (error || !data.user?.email_confirmed_at) {
          if (data.session) await supabase.auth.signOut({ scope: 'local' })
          toast(
            'Anmeldung nicht möglich. Bitte prüfe deine Angaben und bestätige deine E-Mail-Adresse.',
            true,
          )
          return
        }
      }
    } catch {
      toast('Die Anfrage konnte nicht abgeschlossen werden. Bitte versuche es später erneut.', true)
    }
  }
  return (
    <div className="flex min-h-screen flex-col">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
        <Link to="/" className="mb-8 text-center text-2xl font-bold text-forest">
          ◒ Pfadi Koch
        </Link>
        <div className="rounded-2xl border bg-white p-7 shadow-sm sm:p-9">
          <h1 className="text-2xl font-bold">
            {registering ? 'Konto erstellen' : 'Willkommen zurück'}
          </h1>
          <p className="mt-2 text-sm text-stone-500">
            {registering
              ? 'Plane dein nächstes Lager mit Pfadi Koch.'
              : 'Melde dich an, um deine Lagerküche zu planen.'}
          </p>
          {sent ? (
            <div className="mt-6 rounded-lg bg-moss p-4 text-sm">
              Falls die Registrierung möglich ist, erhältst du eine E-Mail. Öffne zuerst den
              Bestätigungslink und melde dich danach an.{' '}
              <Link className="font-semibold underline" to="/login">
                Zur Anmeldung
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit(submit)} className="mt-6 space-y-4" noValidate>
              <Field label="E-Mail" error={errors.email?.message}>
                <Input type="email" autoComplete="email" {...register('email')} />
              </Field>
              <Field label="Passwort" error={errors.password?.message}>
                <Input
                  type="password"
                  autoComplete={registering ? 'new-password' : 'current-password'}
                  {...register('password')}
                />
              </Field>
              {registering && (
                <Field label="Passwort bestätigen" error={errors.confirm?.message}>
                  <Input type="password" autoComplete="new-password" {...register('confirm')} />
                </Field>
              )}
              <Button className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Bitte warten …' : registering ? 'Registrieren' : 'Anmelden'}
              </Button>
            </form>
          )}
          <p className="mt-6 text-center text-sm text-stone-600">
            {registering ? 'Schon ein Konto?' : 'Noch kein Konto?'}{' '}
            <Link
              className="font-semibold text-forest underline"
              to={registering ? '/login' : '/register'}
            >
              {registering ? 'Anmelden' : 'Registrieren'}
            </Link>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  )
}
