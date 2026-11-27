import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export type MapPoint = {
  id: string
  latitude: number
  longitude: number
  title: string
  subtitle: string
  /** Color del punto: ya decidido por quien llama (severidad u otro criterio). */
  color: string
}

type IncidentsMapProps = {
  points: MapPoint[]
  onSelect?: (id: string) => void
  className?: string
}

// Lima, Perú: centro por defecto cuando no hay puntos que encuadrar (mismas
// coordenadas de ejemplo que usa el seed del backend).
const FALLBACK_CENTER: [number, number] = [-12.0551303, -77.1026218]

/**
 * Mapa real con OpenStreetMap (Leaflet): sin API key ni cuenta, igual que el
 * embed de la vista de ubicación de una incidencia. Aquí hacen falta varios
 * puntos a la vez, algo que ese embed no admite, así que esto sí es una
 * librería nueva — justificada por ese motivo concreto.
 */
export function IncidentsMap({
  points,
  onSelect,
  className,
}: IncidentsMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersRef = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      center: FALLBACK_CENTER,
      zoom: 13,
    })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)
    markersRef.current = L.layerGroup().addTo(map)
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      markersRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const markers = markersRef.current
    if (!map || !markers) return
    markers.clearLayers()
    for (const point of points) {
      const marker = L.circleMarker([point.latitude, point.longitude], {
        radius: 9,
        color: '#ffffff',
        weight: 2,
        fillColor: point.color,
        fillOpacity: 1,
      })
      const popup = document.createElement('div')
      const title = document.createElement('p')
      title.className = 'font-semibold text-neutral-900'
      title.textContent = point.title
      const subtitle = document.createElement('p')
      subtitle.className = 'text-neutral-500'
      subtitle.textContent = point.subtitle
      popup.append(title, subtitle)
      marker.bindPopup(popup)
      if (onSelect) {
        marker.on('click', () => onSelect(point.id))
      }
      marker.addTo(markers)
    }
    if (points.length > 0) {
      map.fitBounds(
        L.latLngBounds(points.map((p) => [p.latitude, p.longitude])),
        { padding: [24, 24], maxZoom: 15 },
      )
    } else {
      map.setView(FALLBACK_CENTER, 13)
    }
  }, [points, onSelect])

  return (
    <div
      ref={containerRef}
      aria-label="Mapa con la ubicación de las incidencias pendientes"
      // Leaflet usa z-index internos de hasta 1000 (controles, popups) que
      // sin esto compiten con el resto de la página en vez de quedar
      // contenidos en el mapa — por eso se veía por encima de un diálogo.
      className={`isolate h-full w-full rounded-lg ${className ?? ''}`}
    />
  )
}
