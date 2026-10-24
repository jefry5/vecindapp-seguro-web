import { useState, type FormEvent } from 'react'
import { AccessCard } from './components/AccessCard'
import { TextField } from './components/TextField'
import { Button } from '@/shared/components/Button'
import { LinkButton } from './components/LinkButton'
import { emailError } from './validation'

type RecoverPasswordScreenProps = {
  onSubmit: (email: string) => void
  submitting?: boolean
}

// Figma: 01 · ACCESO — 03 · Recuperar contraseña (537:680 desktop,
// 537:16229 tablet, 537:16424 móvil).
export function RecoverPasswordScreen({
  onSubmit,
  submitting = false,
}: RecoverPasswordScreenProps) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string>()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextError = emailError(email)
    setError(nextError)
    if (!nextError) {
      onSubmit(email)
    }
  }

  return (
    <AccessCard>
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex w-full flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <h1 className="text-[24px] leading-[34px] font-semibold text-neutral-900 sm:text-[28px] sm:leading-[39px]">
            Recuperar contraseña
          </h1>
          <p className="text-sm text-neutral-500">
            Recibe un enlace en tu correo.
          </p>
        </div>
        <TextField
          label="Correo institucional"
          type="email"
          autoComplete="email"
          placeholder="ana@institucion.gob.pe"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={error}
        />
        <Button type="submit" disabled={submitting}>
          Enviar enlace de recuperación
        </Button>
        <LinkButton to="/iniciar-sesion" variant="secondary">
          Volver a iniciar sesión
        </LinkButton>
      </form>
    </AccessCard>
  )
}
