import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError, NetworkError } from '@/shared/api/httpClient'
import { logout } from '@/shared/api/session'
import { isAuthority } from '@/shared/api/types'
import { ContextualDialog } from './components/ContextualDialog'
import { LoginScreen, type LoginCredentials } from './LoginScreen'
import { login } from './api'

export function LoginRoute() {
  const navigate = useNavigate()
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string>()
  const [notice, setNotice] = useState<string>()

  async function handleSubmit(credentials: LoginCredentials) {
    setSubmitting(true)
    setSubmitError(undefined)
    try {
      const { account } = await login(credentials.email, credentials.password)
      if (!isAuthority(account)) {
        // Credenciales válidas de otro rol: se revoca la sesión recién
        // abierta (logout() olvida el token local aunque falle) y no se
        // entra al centro operativo.
        await logout().catch(() => undefined)
        setSubmitError('Esta web es solo para cuentas de autoridad.')
        return
      }
      void navigate('/tablero', { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          setSubmitError('Correo o contraseña incorrectos.')
        } else if (error.status === 403) {
          setSubmitError('Tu cuenta aún no está activa.')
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
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <LoginScreen
        onSubmit={(c) => void handleSubmit(c)}
        submitError={submitError}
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
