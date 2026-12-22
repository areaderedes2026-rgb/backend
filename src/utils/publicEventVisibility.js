const TZ = 'America/Argentina/Buenos_Aires'

/** Día calendario en Trancas (AAAA-MM-DD), sin importar la zona horaria del servidor. */
export function dayKeyAr(value) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
}

/** Lo que termina a la madrugada pertenece a la noche anterior. */
const NIGHT_MS = 6 * 60 * 60 * 1000

/** Primer y último día de un evento. */
export function eventDays(event) {
  const from = dayKeyAr(event?.eventDate)
  const to = event?.endsAt ? dayKeyAr(new Date(event.endsAt).getTime() - NIGHT_MS) : from
  return { from, to: to > from ? to : from }
}

/** Un evento está vigente hasta que termina su último día. */
export function isPublicEventStillVisible(event, now = Date.now()) {
  const { from, to } = eventDays(event)
  if (!from) return false
  return to >= dayKeyAr(now) || (Boolean(event.endsAt) && new Date(event.endsAt).getTime() > now)
}
