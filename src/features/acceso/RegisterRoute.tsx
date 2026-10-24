import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError, NetworkError } from '@/shared/api/httpClient'
import { ContextualDialog } from './components/ContextualDialog'
import { RegisterScreen, type RegistrationDetails } from './RegisterScreen'
import {
  registerAuthorityWeb,
  resendCode,
  validateInvitation,
  verifyEmail,
} from './api'

export function RegisterRoute() {
  const navigate = useNavigate()
  const [step, setStep] = useState<'form' | 'verifying'>('form')
  const [challengeId, setChallengeId] = useState<string>()
  const [verificationEmail, setVerificationEmail] = useState<string>()
  const [verificationError, setVerificationError] = useState<string>()
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState<string>()

  function handleServiceError(error: unknown) {
    if (error instanceof ApiError) {
      if (error.status === 409) {
        setNotice(
          'Ya existe una cuenta con ese correo, o la invitación se agotó.',
        )
      } else if (error.status === 422) {
        setNotice(error.message || 'Revisa los datos ingresados.')
      } else if (error.status === 429) {
        setNotice('Demasiados intentos. Intenta de nuevo en unos minutos.')
      } else {
        setNotice('El servicio no está disponible en este momento.')
      }
    } else if (error instanceof NetworkError) {
      setNotice('No se pudo conectar con el servidor. Revisa tu conexión.')
    } else {
      throw error
    }
  }

  async function handleSubmitDetails(details: RegistrationDetails) {
    setSubmitting(true)
    try {
      // AUTH-INVITE → AUTH-REGISTER-AUTHORITY-WEB (contratos-api.md 1908, 2051).
      const { invitationToken } = await validateInvitation(
        details.invitationCode,
      )
      const { challengeId: newChallengeId } = await registerAuthorityWeb({
        invitationToken,
        name: details.fullName,
        email: details.email,
        dni: details.dni,
        password: details.password,
      })
      setChallengeId(newChallengeId)
      setVerificationEmail(details.email)
      setStep('verifying')
    } catch (error) {
      handleServiceError(error)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleVerifyCode(code: string) {
    if (!challengeId) return
    setSubmitting(true)
    setVerificationError(undefined)
    try {
      await verifyEmail(challengeId, code)
      void navigate('/centro', { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        setVerificationError('Código inválido o vencido.')
      } else {
        handleServiceError(error)
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleResendCode() {
    if (!challengeId) return
    try {
      const result = await resendCode(challengeId)
      setChallengeId(result.challengeId)
    } catch (error) {
      handleServiceError(error)
    }
  }

  return (
    <>
      <RegisterScreen
        step={step}
        onSubmitDetails={(details) => void handleSubmitDetails(details)}
        onVerifyCode={(code) => void handleVerifyCode(code)}
        onResendCode={() => void handleResendCode()}
        onEditDetails={() => setStep('form')}
        verificationEmail={verificationEmail}
        verificationError={verificationError}
        submitting={submitting}
      />
      {notice ? (
        <ContextualDialog
          title="Aviso"
          message={notice}
          onClose={() => setNotice(undefined)}
        />
      ) : null}
    </>
  )
}
