import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { loginSchema, minimumPasswordLength, registerSchema } from '../lib/validation'
import { useToast } from '../lib/toast'
import { Field } from '@/components/ui/controls'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Footer } from '../components/Layout'

type Values = z.infer<typeof registerSchema>
export function AuthPage({ register: registering }: { register: boolean }) {
  const [sent, setSent] = useState(false)
  const [failure, setFailure] = useState<string>()
  const confirmationHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (sent) confirmationHeading.current?.focus()
  }, [sent])
  const toast = useToast()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(registering ? registerSchema : loginSchema),
    defaultValues: { email: '', password: '', confirm: '' },
  })
  function reportFailure(message: string) {
    setFailure(message)
    toast(message, true)
  }

  async function submit(values: Values) {
    if (!supabase) return
    setFailure(undefined)
    try {
      if (registering) {
        const { data, error } = await supabase.auth.signUp({
          email: values.email,
          password: values.password,
          options: { emailRedirectTo: `${window.location.origin}/login` },
        })
        if (error) {
          reportFailure(
            'Die Registrierung konnte nicht abgeschlossen werden. Bitte versuche es später erneut.',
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
          reportFailure(
            'Anmeldung nicht möglich. Bitte prüfe deine Angaben und bestätige deine E-Mail-Adresse.',
          )
          return
        }
      }
    } catch {
      reportFailure(
        'Die Anfrage konnte nicht abgeschlossen werden. Bitte versuche es später erneut.',
      )
    }
  }
  return (
    <div className="flex min-h-screen flex-col">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-6 sm:px-8 sm:py-12">
        <Link to="/" className="wordmark mb-5 self-start text-xl font-bold text-forest">
          Pfadi Koch
        </Link>
        {!registering && (
          <header className="mb-4 sm:mb-6">
            <h1 className="text-3xl font-bold">Lagerküche planen</h1>
            <p className="mt-2 text-stone-700">
              Erstelle deinen Menüplan und berechne automatisch die Einkaufsliste mit den passenden
              Mengen.
            </p>
            <Button asChild variant="outline" className="mt-3">
              <Link to="/register">Konto erstellen</Link>
            </Button>
          </header>
        )}
        <div className="border-y border-stone-300 py-5 sm:py-6">
          {registering ? (
            <h1
              id="auth-title"
              ref={confirmationHeading}
              tabIndex={sent ? -1 : undefined}
              className="text-3xl font-bold"
            >
              {sent ? 'Prüfe dein E-Mail-Postfach' : 'Konto erstellen'}
            </h1>
          ) : (
            <h2 id="auth-title" className="text-xl font-bold">
              Willkommen zurück
            </h2>
          )}
          {sent ? (
            <div className="mt-4">
              <p className="text-stone-700">
                Falls die Registrierung möglich ist, erhältst du eine E-Mail. Öffne den
                Bestätigungslink und melde dich danach an. Falls keine E-Mail ankommt, prüfe auch
                deinen Spamordner.
              </p>
              <Button asChild className="mt-4">
                <Link to="/login">Zur Anmeldung</Link>
              </Button>
            </div>
          ) : (
            <form
              aria-labelledby="auth-title"
              aria-describedby={failure ? 'auth-submit-error' : undefined}
              onSubmit={handleSubmit(submit)}
              className="mt-4 space-y-4"
              noValidate
            >
              {registering && (
                <p className="text-stone-700">
                  Bestätige deine E-Mail-Adresse, bevor du dich anmeldest. Deine Lagerdaten bleiben
                  in deinem Konto privat.
                </p>
              )}
              <Field label="E-Mail" error={errors.email?.message}>
                <Input type="email" autoComplete="email" {...register('email')} />
              </Field>
              <div>
                <Field label="Passwort" error={errors.password?.message}>
                  <Input
                    type="password"
                    autoComplete={registering ? 'new-password' : 'current-password'}
                    aria-describedby={registering ? 'register-password-hint' : undefined}
                    {...register('password')}
                  />
                </Field>
                {registering && (
                  <p id="register-password-hint" className="mt-1 text-sm text-stone-600">
                    Mindestens {minimumPasswordLength} Zeichen.
                  </p>
                )}
              </div>
              {registering && (
                <Field label="Passwort bestätigen" error={errors.confirm?.message}>
                  <Input type="password" autoComplete="new-password" {...register('confirm')} />
                </Field>
              )}
              {failure && (
                <p id="auth-submit-error" className="text-sm text-red-700">
                  {failure}
                </p>
              )}
              <Button className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Bitte warten …' : registering ? 'Registrieren' : 'Anmelden'}
              </Button>
            </form>
          )}
          {registering && !sent && (
            <div className="mt-4 text-sm">
              Bereits ein Konto?{' '}
              <Link className="font-semibold text-forest underline" to="/login">
                Anmelden
              </Link>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  )
}
