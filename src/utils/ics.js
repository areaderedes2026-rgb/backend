function fold(line) {
  const s = String(line)
  if (s.length <= 74) return s
  let out = s.slice(0, 74)
  let rest = s.slice(74)
  while (rest.length) {
    out += `\r\n ${rest.slice(0, 73)}`
    rest = rest.slice(73)
  }
  return out
}

export function icsEscape(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

export function toIcsLocal(iso, hasTime) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (t) => parts.find((p) => p.type === t)?.value || '00'
  const y = get('year')
  const m = get('month')
  const day = get('day')
  if (!hasTime) return `${y}${m}${day}`
  return `${y}${m}${day}T${get('hour')}${get('minute')}${get('second')}`
}

export function buildCalendarIcs(events, { calName = 'Agenda Trancas' } = {}) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Municipalidad de Trancas//Agenda//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(calName)}`,
    'X-WR-TIMEZONE:America/Argentina/Buenos_Aires',
  ]
  for (const event of events || []) {
    if (!event?.eventDate) continue
    const hasTime = event.hasTime !== false
    const start = toIcsLocal(event.eventDate, hasTime)
    const endSrc = event.endsAt || event.eventDate
    let end = toIcsLocal(endSrc, hasTime)
    if (hasTime && end === start) {
      const plus = new Date(new Date(event.eventDate).getTime() + 60 * 60 * 1000)
      end = toIcsLocal(plus.toISOString(), true)
    }
    const uid = `${event.slug || event.id}@trancasciudad.com`
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
    lines.push('BEGIN:VEVENT')
    lines.push(`UID:${uid}`)
    lines.push(`DTSTAMP:${stamp}`)
    if (hasTime) {
      lines.push(`DTSTART;TZID=America/Argentina/Buenos_Aires:${start}`)
      lines.push(`DTEND;TZID=America/Argentina/Buenos_Aires:${end}`)
    } else {
      lines.push(`DTSTART;VALUE=DATE:${start}`)
      lines.push(`DTEND;VALUE=DATE:${end}`)
    }
    lines.push(`SUMMARY:${icsEscape(event.title)}`)
    if (event.place) lines.push(`LOCATION:${icsEscape(event.place)}`)
    const desc = [event.summary, event.externalUrl].filter(Boolean).join('\\n')
    if (desc) lines.push(`DESCRIPTION:${icsEscape(event.summary || '')}`)
    if (event.url) lines.push(`URL:${icsEscape(event.url)}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return `${lines.map(fold).join('\r\n')}\r\n`
}
