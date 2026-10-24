import { useState, type FormEvent } from 'react'
import { AccessCard } from './components/AccessCard'
import { TextField } from './components/TextField'
import { PasswordField } from './components/PasswordField'
import { Button } from '@/shared/components/Button'
import { AuthLink } from './components/AuthLink'
import {
  dniError,
  emailError,
  passwordMinLengthError,
  repeatPasswordError,
  requiredError,
} from './validation'

export type RegistrationDetails = {
  invitationCode: string
  fullName: string
  dni: string
  email: string
  password: string
}

type DetailsErrors = Partial<Record<keyof RegistrationDetails, string>>

type RegisterScreenProps = {
  /**
   * Quien integre el endpoint real decide cuándo pasar a "verifying": solo
   * tras una respuesta válida del servidor, nunca de forma optimista (ver
   * skill integrar-contrato-api y docs/producto.md).
   */
  step?: 'form' | 'verifying'
  onSubmitDetails: (details: RegistrationDetails) => void
  onVerifyCode?: (code: string) => void
  onResendCode?: () => void
  onEditDetails?: () => void
  verificationEmail?: string
  verificationError?: string
  submitting?: boolean
}

// Figma: 01 · ACCESO — 02 · Registro y verificación (537:577 desktop,
// 537:16150 tablet, 537:16347 móvil) con el paso de verificación inline
// (605:2455 / Registration · Inline verification) y sus errores
// (626:7757, 626:7799, 626:8490, 626:8530).
export function RegisterScreen({
  step = 'form',
  onSubmitDetails,
  onVerifyCode,
  onResendCode,
  onEditDetails,
  verificationEmail,
  verificationError,
  submitting = false,
}: RegisterScreenProps) {
  const [details, setDetails] = useState<RegistrationDetails>({
    invitationCode: '',
    fullName: '',
    dni: '',
    email: '',
    password: '',
  })
  const [repeatPassword, setRepeatPassword] = useState('')
  const [errors, setErrors] = useState<DetailsErrors>({})
  const [repeatError, setRepeatError] = useState<string>()
  const [code, setCode] = useState('')

  function updateField<K extends keyof RegistrationDetails>(
    field: K,
    value: string,
  ) {
    setDetails((current) => ({ ...current, [field]: value }))
  }

  function handleSubmitDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors: DetailsErrors = {
      invitationCode: requiredError(
        details.invitationCode,
        'Ingresa tu código de invitación.',
      ),
      fullName: requiredError(
        details.fullName,
        'Ingresa tu nombre y apellidos.',
      ),
      dni: dniError(details.dni),
      email: emailError(details.email),
      password: passwordMinLengthError(details.password),
    }
    const nextRepeatError = repeatPasswordError(
      details.password,
      repeatPassword,
    )
    setErrors(nextErrors)
    setRepeatError(nextRepeatError)
    const hasError = Object.values(nextErrors).some(Boolean) || nextRepeatError
    if (!hasError) {
      onSubmitDetails(details)
    }
  }

  function handleVerifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onVerifyCode?.(code)
  }

  if (step === 'verifying') {
    return (
      <AccessCard>
        <div className="flex w-full flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-[24px] leading-[34px] font-semibold text-neutral-900 sm:text-[28px] sm:leading-[39px]">
              Crear cuenta de operador
            </h1>
            <p className="text-sm text-neutral-500">
              Ingresa el código enviado a tu correo.
            </p>
          </div>
          <form
            onSubmit={handleVerifyCode}
            noValidate
            className="flex w-full flex-col gap-3"
          >
            {verificationEmail ? (
              <p className="text-sm text-neutral-900">{verificationEmail}</p>
            ) : null}
            <TextField
              label="Código de 6 dígitos"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              error={verificationError}
            />
            <Button type="submit" disabled={submitting}>
              Verificar y entrar
            </Button>
            <div className="flex w-full gap-2">
              <Button
                type="button"
                variant="link"
                className="flex-1"
                onClick={() => onResendCode?.()}
              >
                Reenviar código
              </Button>
              <Button
                type="button"
                variant="link"
                className="flex-1"
                onClick={() => onEditDetails?.()}
              >
                Editar datos
              </Button>
            </div>
          </form>
        </div>
      </AccessCard>
    )
  }

  return (
    <AccessCard>
      <form
        onSubmit={handleSubmitDetails}
        noValidate
        className="flex w-full flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <h1 className="text-[24px] leading-[34px] font-semibold text-neutral-900 sm:text-[28px] sm:leading-[39px]">
            Crear cuenta de operador
          </h1>
          <p className="text-sm text-neutral-500">
            Usa el código de tu institución.
          </p>
        </div>
        <div className="flex w-full flex-col gap-3">
          <TextField
            label="Código de invitación"
            autoComplete="off"
            placeholder="ME-CALLAO-2026"
            value={details.invitationCode}
            onChange={(event) =>
              updateField('invitationCode', event.target.value)
            }
            error={errors.invitationCode}
          />
          <TextField
            label="Nombre y apellidos"
            autoComplete="name"
            placeholder="Ana Torres"
            value={details.fullName}
            onChange={(event) => updateField('fullName', event.target.value)}
            error={errors.fullName}
          />
          <TextField
            label="DNI"
            inputMode="numeric"
            autoComplete="off"
            placeholder="12345678"
            value={details.dni}
            onChange={(event) => updateField('dni', event.target.value)}
            error={errors.dni}
          />
          <TextField
            label="Correo institucional"
            type="email"
            autoComplete="email"
            placeholder="ana@institucion.gob.pe"
            value={details.email}
            onChange={(event) => updateField('email', event.target.value)}
            error={errors.email}
          />
          <PasswordField
            label="Contraseña"
            autoComplete="new-password"
            value={details.password}
            onChange={(event) => updateField('password', event.target.value)}
            error={errors.password}
          />
          <PasswordField
            label="Confirmar contraseña"
            autoComplete="new-password"
            value={repeatPassword}
            onChange={(event) => setRepeatPassword(event.target.value)}
            error={repeatError}
          />
          <Button type="submit" disabled={submitting}>
            Crear cuenta
          </Button>
        </div>
        <div className="flex w-full flex-col items-center pt-2">
          <p className="text-sm text-neutral-500">¿Ya tienes una cuenta?</p>
          <AuthLink to="/iniciar-sesion" className="w-full">
            Inicia sesión
          </AuthLink>
        </div>
      </form>
    </AccessCard>
  )
}
