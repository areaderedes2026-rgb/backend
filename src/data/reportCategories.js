export const REPORT_CATEGORY_SEED = [
  { slug: 'baches', name: 'Baches', icon: 'cone', area: 'Obras y Servicios Públicos', sortOrder: 10 },
  { slug: 'luminarias', name: 'Luminarias', icon: 'light', area: 'Obras y Servicios Públicos', sortOrder: 20 },
  { slug: 'residuos', name: 'Residuos', icon: 'trash', area: 'Servicios Urbanos', sortOrder: 30 },
  { slug: 'arbolado', name: 'Arbolado', icon: 'tree', area: 'Ambiente', sortOrder: 40 },
  { slug: 'agua-cloacas', name: 'Agua y cloacas', icon: 'drop', area: 'Obras y Servicios Públicos', sortOrder: 50 },
  { slug: 'senalizacion', name: 'Señalización', icon: 'sign', area: 'Tránsito', sortOrder: 60 },
  { slug: 'animales', name: 'Animales sueltos', icon: 'paw', area: 'Zoonosis', sortOrder: 70 },
  { slug: 'otro', name: 'Otro', icon: 'dot', area: 'Atención al vecino', sortOrder: 80 },
]

export const REPORT_ICONS = ['cone', 'light', 'trash', 'tree', 'drop', 'sign', 'paw', 'dot']

export const REPORT_STATUS_LABELS = {
  received: 'Recibido',
  review: 'En revisión',
  assigned: 'Asignado',
  in_progress: 'En proceso',
  resolved: 'Resuelto',
  dismissed: 'No corresponde',
}
