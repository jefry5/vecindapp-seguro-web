import { useState, type FormEvent } from 'react'
import { AccessCard } from './components/AccessCard'
import { TextField } from './components/TextField'
import { PasswordField } from './components/PasswordField'
import { Button } from '@/shared/components/Button'
import { AuthLink } from './components/AuthLink'
import { emailError, passwordRequiredError } from './validation'

export type LoginCredentials = {
  email: string
  password: string
  remember: boolean
}

type LoginScreenProps = {
  onSubmit: (credentials: LoginCredentials) => void
  /** Error devuelto por el servidor (credenciales rechazadas, etc.). */
  submitError?: string
  submitting?: boolean
}

// Figma: 01 · ACCESO — 01 · Inicio de sesión (537:548 desktop, 537:16127
// tablet, 537:16324 móvil) y sus variantes de error (626:7738…626:8589).
export function LoginScreen({
  onSubmit,
  submitError,
  submitting = false,
}: LoginScreenProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string }>(
    {},
  )

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = {
      email: emailError(email),
      password: passwordRequiredError(password),
    }
    setErrors(nextErrors)
    if (!nextErrors.email && !nextErrors.password) {
      onSubmit({ email, password, remember })
    }
  }

  return (
    <AccessCard>
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex w-full flex-col gap-3"
      >
        <h1 className="text-[24px] leading-[34px] font-semibold text-neutral-900 sm:text-[28px] sm:leading-[39px]">
          Iniciar sesión
        </h1>
        {submitError ? (
          <p
            role="alert"
            className="text-[13px] leading-[19px] text-danger-600"
          >
            {submitError}
          </p>
        ) : null}
        <TextField
          label="Correo institucional"
          type="email"
          autoComplete="email"
          placeholder="ana@institucion.gob.pe"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <PasswordField
          label="Contraseña"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />
        <label className="flex items-center gap-2 text-sm text-neutral-700">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
            className="size-4 accent-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          />
          Recordar sesión
        </label>
        <AuthLink to="/recuperar-contrasena">
          ¿Olvidaste tu contraseña?
        </AuthLink>
        <Button type="submit" disabled={submitting}>
          Iniciar sesión
        </Button>
        <div className="flex w-full flex-col items-center pt-4">
          <p className="text-sm text-neutral-500">¿Aún no tienes una cuenta?</p>
          <AuthLink to="/registro" className="w-full">
            Crear cuenta de operador
          </AuthLink>
        </div>
      </form>
    </AccessCard>
  )
}
