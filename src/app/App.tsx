import { Route, Routes } from 'react-router'

// Única ruta técnica: comprueba que React, el router y Tailwind arrancan.
// Las rutas del producto se añadirán en sus actividades correspondientes.
export function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <main className="grid min-h-svh place-items-center p-4">
            <h1 className="text-center text-2xl font-semibold">
              VecindApp Seguro — entorno web preparado
            </h1>
          </main>
        }
      />
    </Routes>
  )
}
