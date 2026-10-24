import { useState } from 'react'
import { ApiError, NetworkError } from '@/shared/api/httpClient'
import { ContextualDialog } from './components/ContextualDialog'
import { RecoverPasswordScreen } from './RecoverPasswordScreen'
import { recoverPassword } from './api'

export function RecoverPasswordRoute() {
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState<string>()

  async function handleSubmit(email: string) {
    setSubmitting(true)
    try {
      await recoverPassword(email)
      // AUTH-RECOVER responde igual exista o no la cuenta (anti-enumeración).
      setNotice(
        'Si el correo está registrado, recibirás un enlace para continuar.',
      )
    } catch (error) {
      if (error instanceof ApiError) {
        setNotice('El servicio no está disponible en este momento.')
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
      <RecoverPasswordScreen
        onSubmit={(email) => void handleSubmit(email)}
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
