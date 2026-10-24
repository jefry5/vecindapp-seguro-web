import { Navigate, Route, Routes } from 'react-router'
import { LoginScreen } from '@/features/acceso/LoginScreen'
import { RegisterScreen } from '@/features/acceso/RegisterScreen'
import { RecoverPasswordScreen } from '@/features/acceso/RecoverPasswordScreen'

// Rutas del recorrido de acceso (ME-66). El resto de la web (centro
// operativo, historial, cuenta) se añade en las actividades que las
// implementen.
export function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/iniciar-sesion" replace />} />
      <Route
        path="/iniciar-sesion"
        element={
          <LoginScreen
            onSubmit={(credentials) => {
              // Pendiente: no hay cliente HTTP ni contrato (contratos-api.md)
              // en este repositorio. Integrar en la actividad correspondiente
              // (skill integrar-contrato-api).
              console.warn(
                '[acceso] iniciar-sesion: integración pendiente',
                credentials.email,
              )
            }}
          />
        }
      />
      <Route
        path="/registro"
        element={
          <RegisterScreen
            onSubmitDetails={(details) => {
              console.warn(
                '[acceso] registro: integración pendiente',
                details.email,
              )
            }}
          />
        }
      />
      <Route
        path="/recuperar-contrasena"
        element={
          <RecoverPasswordScreen
            onSubmit={(email) => {
              console.warn(
                '[acceso] recuperar-contrasena: integración pendiente',
                email,
              )
            }}
          />
        }
      />
    </Routes>
  )
}
