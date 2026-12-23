import { createHash } from 'node:crypto'
import { AppError } from '../utils/AppError.js'
import { isMailConfigured, sendMail, escapeHtml } from '../utils/mail.js'
import { getNeighborhoodsContent } from './neighborhoods.service.js'
import { REPORT_STATUSES } from '../data/reportCategories.js'
import {
  addVote,
  countNewReports,
  countReportsByIpSince,
  createPollRow,
  createReportRow,
  findPollById,
  findReportByCode,
  findReportById,
  hasVoted,
  listPolls,
  listReportCategories,
  listReportsAdmin,
  mapReportPublic,
  reportsStats,
  updatePollRow,
  updateReportRow,
  upsertReportCategory,
} from '../models/civic.model.js'

const STATUS_LABEL = {
  received: 'Recibido',
  review: 'En revisión',
  assigned: 'Asignado',
  in_progress: 'En proceso',
  resolved: 'Resuelto',
  dismissed: 'No corresponde',
}

function hashIp(req) {
  const ip = String(req.ip || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim()
  const salt = String(process.env.CIVIC_IP_SALT || 'trancas-civic').trim()
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex')
}

function haversineKm(aLat, aLng, bLat, bLng) {
  const toRad = (n) => (Number(n) * Math.PI) / 180
  const R = 6371
  const dLat = toRad(bLat - aLat)
  const dLon = toRad(bLng - aLng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Más lejos, el punto puede ser de un barrio que no está cargado: mejor no adivinar. */
const HOOD_KM = 0.7

/** El barrio elegido (vacío si no está en la lista) o, si no se informó, el más cercano al punto. */
async function resolveNeighborhood(chosen, lat, lng) {
  if (chosen === '') return ''
  const { neighborhoods = [] } = await getNeighborhoodsContent()
  if (neighborhoods.some((h) => h.id === chosen)) return chosen
  let best = null
  let bestKm = Infinity
  for (const h of neighborhoods) {
    const km = haversineKm(lat, lng, h.lat, h.lng)
    if (km < bestKm) {
      bestKm = km
      best = h.id
    }
  }
  return bestKm <= HOOD_KM ? best : ''
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
}

async function verifyTurnstile(token, ip) {
  const secret = String(process.env.TURNSTILE_SECRET || process.env.TURNSTILE_SECRET_KEY || '').trim()
  if (!secret) return true
  if (!token) return false
  const body = new URLSearchParams({
    secret,
    response: String(token),
    remoteip: ip || '',
  })
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  })
  const data = await res.json().catch(() => ({}))
  return Boolean(data.success)
}

function pollWindow(poll, now = Date.now()) {
  const opens = new Date(poll.opensAt).getTime()
  const closes = new Date(poll.closesAt).getTime()
  const open = Number.isFinite(opens) ? now >= opens : true
  const closed = Number.isFinite(closes) ? now > closes : false
  return { open, closed, live: poll.isActive && open && !closed }
}

function sanitizePollPublic(poll, { voted = false } = {}) {
  const { live, closed } = pollWindow(poll)
  const mode = poll.resultsMode || 'after_vote'
  const showResults =
    mode === 'always' || (mode === 'after_vote' && voted) || (mode === 'on_close' && closed)
  const total = poll.options.reduce((s, o) => s + (Number(o.votes) || 0), 0)
  return {
    id: poll.id,
    question: poll.question,
    opensAt: poll.opensAt,
    closesAt: poll.closesAt,
    isActive: poll.isActive,
    isFeatured: poll.isFeatured,
    resultsMode: mode,
    live,
    closed,
    showResults,
    totalVotes: showResults ? total : 0,
    options: poll.options.map((o) => ({
      id: o.id,
      label: o.label,
      votes: showResults ? Number(o.votes) || 0 : 0,
      percent: showResults && total ? Math.round(((Number(o.votes) || 0) / total) * 100) : 0,
    })),
  }
}

export async function getPublicCivicHome() {
  const [categories, polls, stats] = await Promise.all([
    listReportCategories({ onlyActive: true }),
    listPolls({ includeInactive: true }),
    reportsStats(),
  ])
  const now = Date.now()
  const live = polls.filter((p) => pollWindow(p, now).live)
  const featured = live.find((p) => p.isFeatured) || live[0] || null
  const closed = polls
    .filter((p) => pollWindow(p, now).closed)
    .sort((a, b) => new Date(b.closesAt) - new Date(a.closesAt))
  const homePoll = featured || closed[0] || null
  const enoughStats = stats.received >= 5
  return {
    categories: categories.slice(0, 4),
    allCategories: categories,
    poll: homePoll ? sanitizePollPublic(homePoll) : null,
    stats: enoughStats
      ? {
          received: stats.received,
          resolved: stats.resolved,
          avgHours: stats.avgHours,
        }
      : null,
    mailConfigured: isMailConfigured(),
    turnstileSiteKey: String(process.env.TURNSTILE_SITE_KEY || process.env.VITE_TURNSTILE_SITE_KEY || '').trim(),
  }
}

export async function getPublicPollsArchive() {
  const polls = await listPolls({ includeInactive: true })
  const now = Date.now()
  const live = polls.filter((p) => pollWindow(p, now).live).map((p) => sanitizePollPublic(p))
  const closed = polls
    .filter((p) => pollWindow(p, now).closed)
    .sort((a, b) => new Date(b.closesAt) - new Date(a.closesAt))
    .map((p) => sanitizePollPublic(p, { voted: true }))
  return { live, closed }
}

export async function submitReport(req) {
  const body = req.body || {}
  if (String(body.companyWebsite || body.website || '').trim()) {
    return { code: 'R-0000-00000', honeypot: true }
  }
  const ip = String(req.ip || '').split(',')[0]
  const token = body.turnstileToken || body['cf-turnstile-response']
  const okCaptcha = await verifyTurnstile(token, ip)
  if (!okCaptcha) {
    throw new AppError('No pudimos validar el envío. Recargá la página e intentá de nuevo.', 400)
  }
  const ipHash = hashIp(req)
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const n = await countReportsByIpSince(ipHash, since)
  if (n >= 8) {
    throw new AppError('Llegaste al límite de reportes por hoy. Probá mañana o seguí uno existente.', 429)
  }

  const lat = Number(body.lat)
  const lng = Number(body.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new AppError('Marcá el lugar en el mapa.', 400)
  }
  const categories = await listReportCategories({ onlyActive: true })
  const cat = categories.find((c) => c.slug === body.categorySlug)
  if (!cat) throw new AppError('Elegí una categoría válida.', 400)

  const photos = Array.isArray(body.photos) ? body.photos.map(String).filter(Boolean).slice(0, 3) : []
  const neighborhoodId = await resolveNeighborhood(body.neighborhoodId, lat, lng)

  if (body.consent !== true && body.consent !== 'true') {
    throw new AppError('Necesitamos tu consentimiento para usar los datos.', 400)
  }
  const report = await createReportRow({
    categorySlug: cat.slug,
    lat,
    lng,
    address: String(body.address || '').trim().slice(0, 220),
    neighborhoodId,
    description: String(body.description || '').trim().slice(0, 800),
    photos,
    contactName: String(body.contactName || '').trim().slice(0, 120),
    contactPhone: String(body.contactPhone || '').trim().slice(0, 40),
    contactEmail: String(body.contactEmail || '').trim().slice(0, 180),
    assignedArea: cat.areaName,
    ipHash,
  })
  return { code: report.code }
}

export async function trackReport(code) {
  const raw = await findReportByCode(String(code || '').trim().toUpperCase())
  if (!raw) throw new AppError('No encontramos ese número de reporte.', 404)
  return mapReportPublic(raw)
}

export async function adminListReports(query) {
  return listReportsAdmin(query)
}

export async function adminGetReport(id) {
  const row = await findReportById(id)
  if (!row) throw new AppError('Reporte no encontrado.', 404)
  return row
}

async function notifyContact(report, nextStatus) {
  const email = String(report.contactEmail || '').trim()
  if (!email || !isMailConfigured()) return { mailed: false }
  const label = STATUS_LABEL[nextStatus] || nextStatus
  const subject = `Actualización de tu reporte ${report.code}`
  const text = [
    `Hola ${report.contactName || 'vecino/a'},`,
    '',
    `Tu reporte ${report.code} cambió de estado: ${label}.`,
    report.publicReply ? `Respuesta del municipio: ${report.publicReply}` : '',
    '',
    'Podés seguirlo en trancasciudad.com/participa',
    '',
    'Municipalidad de Trancas',
  ]
    .filter(Boolean)
    .join('\n')
  const html = `<p>Hola <strong>${escapeHtml(report.contactName || 'vecino/a')}</strong>,</p>
    <p>Tu reporte <strong>${escapeHtml(report.code)}</strong> cambió de estado: <strong>${escapeHtml(label)}</strong>.</p>
    ${report.publicReply ? `<p>${escapeHtml(report.publicReply)}</p>` : ''}
    <p>Municipalidad de Trancas</p>`
  try {
    await sendMail({ to: email, subject, text, html })
    return { mailed: true }
  } catch (err) {
    console.error('[civic] mail aviso falló:', err?.message || err)
    return { mailed: false, mailError: err?.message }
  }
}

export async function adminPatchReport(id, body) {
  const current = await adminGetReport(id)
  const status = body.status ? String(body.status) : undefined
  if (status && !REPORT_STATUSES.includes(status)) {
    throw new AppError('Estado inválido.', 400)
  }
  const updated = await updateReportRow(id, {
    status,
    publicReply: body.publicReply,
    resolutionPhoto: body.resolutionPhoto,
    internalNotes: body.internalNotes,
    assignedArea: body.assignedArea,
    dismissedReason: body.dismissedReason,
  })
  let notify = { mailed: false }
  if (status && status !== current.status) {
    notify = await notifyContact(updated, status)
  }
  return { report: updated, notify, mailConfigured: isMailConfigured() }
}

export async function adminCategories() {
  return listReportCategories()
}

export async function adminSaveCategory(body) {
  const slug = slugify(body.slug || body.name)
  if (!slug) throw new AppError('El slug es obligatorio.', 400)
  return upsertReportCategory({
    slug,
    name: String(body.name || '').trim().slice(0, 80),
    icon: String(body.icon || 'dot').slice(0, 40),
    areaName: String(body.areaName || '').trim().slice(0, 160),
    isActive: body.isActive !== false,
    sortOrder: Number(body.sortOrder) || 0,
  })
}

export async function adminListPolls() {
  return listPolls({ includeInactive: true })
}

function validatePollOptions(options) {
  const list = Array.isArray(options) ? options.map((o) => ({ label: String(o.label || '').trim(), votes: Number(o.votes) || 0 })) : []
  const clean = list.filter((o) => o.label)
  if (clean.length < 2 || clean.length > 6) {
    throw new AppError('La encuesta necesita entre 2 y 6 opciones.', 400)
  }
  return clean
}

export async function adminCreatePoll(body) {
  const question = String(body.question || '').trim()
  if (question.length < 8) throw new AppError('Escribí la pregunta de la encuesta.', 400)
  return createPollRow({
    question,
    opensAt: body.opensAt,
    closesAt: body.closesAt,
    isActive: body.isActive !== false,
    isFeatured: Boolean(body.isFeatured),
    resultsMode: ['after_vote', 'on_close', 'always'].includes(body.resultsMode)
      ? body.resultsMode
      : 'after_vote',
    options: validatePollOptions(body.options),
  })
}

export async function adminUpdatePoll(id, body) {
  const current = await findPollById(id)
  if (!current) throw new AppError('Encuesta no encontrada.', 404)
  return updatePollRow(id, {
    question: String(body.question || current.question).trim(),
    opensAt: body.opensAt || current.opensAt,
    closesAt: body.closesAt || current.closesAt,
    isActive: body.isActive !== false,
    isFeatured: Boolean(body.isFeatured),
    resultsMode: body.resultsMode || current.resultsMode,
    options: body.options ? validatePollOptions(body.options) : undefined,
  })
}

export async function votePoll(req) {
  const body = req.body || {}
  if (String(body.companyWebsite || '').trim()) {
    return { ok: true, honeypot: true }
  }
  const poll = await findPollById(req.params.id)
  if (!poll) throw new AppError('Encuesta no encontrada.', 404)
  const { live } = pollWindow(poll)
  if (!live) throw new AppError('Esta encuesta ya no admite votos.', 400)
  const optionId = String(body.optionId || '')
  if (!poll.options.some((o) => o.id === optionId)) {
    throw new AppError('Elegí una opción válida.', 400)
  }
  const ipHash = hashIp(req)
  if (await hasVoted(poll.id, ipHash)) {
    throw new AppError('Ya registramos un voto desde este dispositivo.', 409)
  }
  const updated = await addVote(poll.id, optionId, ipHash)
  return sanitizePollPublic(updated, { voted: true })
}

export async function adminNewCount() {
  return { count: await countNewReports(), mailConfigured: isMailConfigured() }
}

export function reportsToCsv(rows) {
  const headers = [
    'codigo',
    'estado',
    'categoria',
    'barrio',
    'direccion',
    'lat',
    'lng',
    'area',
    'creado',
    'actualizado',
  ]
  const lines = [headers.join(',')]
  for (const r of rows) {
    const cells = [
      r.code,
      r.status,
      r.categoryName,
      r.neighborhoodId,
      r.address,
      r.lat,
      r.lng,
      r.assignedArea,
      r.createdAt,
      r.updatedAt,
    ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
    lines.push(cells.join(','))
  }
  return lines.join('\n')
}

export { STATUS_LABEL }
