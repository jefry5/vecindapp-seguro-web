import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError, NetworkError } from '@/shared/api/httpClient'
import { logout } from '@/shared/api/session'
import { isAuthority } from '@/shared/api/types'
import { ContextualDialog } from './components/ContextualDialog'
import { RegisterScreen, type RegistrationDetails } from './RegisterScreen'
import { registerAuthority, validateInvitation } from './api'

// Mensajes por código de error de AUTH-INVITE / AUTH-REGISTER-AUTHORITY
// (services/access.py del backend). Nunca se muestran detalles internos.
const ERROR_MESSAGES: Record<string, string> = {
  INVALID_INVITATION: 'El código de invitación no es válido.',
  EXPIRED_INVITATION:
    'La invitación venció. Solicita un nuevo código a tu institución.',
  INVITATION_EXHAUSTED:
    'La invitación ya no tiene usos disponibles. Solicita un nuevo código a tu institución.',
  EMAIL_NOT_ALLOWED:
    'Ese correo no está permitido por la invitación. Usa el correo indicado por tu institución.',
  EMAIL_EXISTS: 'Ya existe una cuenta con ese correo. Inicia sesión.',
  IDEMPOTENCY_CONFLICT:
    'La solicitud no coincide con un intento anterior. Revisa los datos e intenta de nuevo.',
  SERVICE_UNAVAILABLE:
    'El registro no está disponible en este momento. Intenta más tarde.',
}

function describeRegistrationError(error: unknown): string {
  if (error instanceof ApiError) {
    const known = ERROR_MESSAGES[error.code]
    if (known) return known
    if (error.status === 422) {
      // VALIDATION: el mensaje del backend ya es para el usuario (p. ej.
      // longitud mínima de contraseña) y solo nombra el problema.
      return error.message || 'Revisa los datos ingresados.'
    }
    if (error.status === 429) {
      return 'Demasiados intentos. Intenta de nuevo en unos minutos.'
    }
    return 'El servicio no está disponible en este momento.'
  }
  if (error instanceof NetworkError) {
    return 'No se pudo conectar con el servidor. Revisa tu conexión.'
  }
  return 'Ocurrió un error inesperado. Intenta de nuevo.'
}

export function RegisterRoute() {
  const navigate = useNavigate()
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState<string>()
  // Evita un segundo envío antes de que React vuelva a renderizar con el
  // botón deshabilitado (doble clic o Enter repetido).
  const inFlight = useRef(false)

  async function handleSubmitDetails(details: RegistrationDetails) {
    if (inFlight.current) return
    inFlight.current = true
    setSubmitting(true)
    try {
      // AUTH-INVITE (solo lectura) → AUTH-REGISTER-AUTHORITY con la prueba
      // firmada. El servidor revalida la invitación y fija rol y ámbito.
      const { invitationToken } = await validateInvitation(
        details.invitationCode,
      )
      const { account } = await registerAuthority({
        invitationToken,
        name: details.fullName,
        email: details.email,
        phone: details.phone,
        dni: details.dni,
        password: details.password,
      })
      if (!isAuthority(account)) {
        // No debería ocurrir (la invitación siempre da rol autoridad), pero
        // la web solo admite autoridades: se revoca la sesión recién abierta.
        await logout().catch(() => undefined)
        setNotice('Esta web es solo para cuentas de autoridad.')
        return
      }
      // OperatorShell confirma la sesión y el rol con AUTH-ME.
      void navigate('/tablero', { replace: true })
    } catch (error) {
      setNotice(describeRegistrationError(error))
    } finally {
      inFlight.current = false
      setSubmitting(false)
    }
  }

  return (
    <>
      <RegisterScreen
        onSubmitDetails={(details) => void handleSubmitDetails(details)}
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
