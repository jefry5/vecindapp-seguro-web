import { Navigate, Route, Routes } from 'react-router'
import { LoginRoute } from '@/features/acceso/LoginRoute'
import { RegisterRoute } from '@/features/acceso/RegisterRoute'
import { RecoverPasswordRoute } from '@/features/acceso/RecoverPasswordRoute'
import { CentroOperativoScreen } from '@/features/centro-operativo/CentroOperativoScreen'

// Rutas de ME-66: acceso y centro operativo. Historial y cuenta quedan
// pendientes (ver resumen de la actividad).
export function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/iniciar-sesion" replace />} />
      <Route path="/iniciar-sesion" element={<LoginRoute />} />
      <Route path="/registro" element={<RegisterRoute />} />
      <Route path="/recuperar-contrasena" element={<RecoverPasswordRoute />} />
      <Route path="/centro" element={<CentroOperativoScreen />} />
      <Route
        path="/centro/incidencias/:eventId"
        element={<CentroOperativoScreen />}
      />
    </Routes>
  )
}
