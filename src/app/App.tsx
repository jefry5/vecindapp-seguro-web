import { Navigate, Route, Routes } from 'react-router'
import { LoginRoute } from '@/features/acceso/LoginRoute'
import { RegisterRoute } from '@/features/acceso/RegisterRoute'
import { RecoverPasswordRoute } from '@/features/acceso/RecoverPasswordRoute'
import { CentroOperativoScreen } from '@/features/centro-operativo/CentroOperativoScreen'
import { HistorialScreen } from '@/features/centro-operativo/HistorialScreen'
import { TableroScreen } from '@/features/centro-operativo/TableroScreen'
import { OperatorShell } from './OperatorShell'

// Rutas de ME-66: acceso, centro operativo e historial (bajo OperatorShell:
// cabecera + sesión + diálogos de cuenta/avisos). Avisos/notificaciones
// como pantalla propia queda pendiente (hoy es el diálogo del header).
export function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/iniciar-sesion" replace />} />
      <Route path="/iniciar-sesion" element={<LoginRoute />} />
      <Route path="/registro" element={<RegisterRoute />} />
      <Route path="/recuperar-contrasena" element={<RecoverPasswordRoute />} />
      <Route element={<OperatorShell />}>
        <Route path="/tablero" element={<TableroScreen />} />
        <Route path="/centro" element={<CentroOperativoScreen />} />
        <Route
          path="/centro/incidencias/:eventId"
          element={<CentroOperativoScreen />}
        />
        <Route path="/historial" element={<HistorialScreen />} />
      </Route>
    </Routes>
  )
}
