import { createHash } from 'node:crypto'
import { REPORT_ICONS, REPORT_STATUS_LABELS } from '../data/reportCategories.js'
import {
  addVote,
  changePoll,
  changeReport,
  countNewReports,
  countReportsByOrigin,
  createPollRow,
  createReportRow,
  deletePoll,
  deleteReport,
  deleteReportCategory,
  findPollById,
  findReportByCode,
  findReportById,
  findReportByToken,
  insertReportCategory,
  listPolls,
  listReportCategories,
  listReports,
  reportsStats,
  sortReportCategories,
  updateReportCategory,
  votesOf,
} from '../models/civic.model.js'
import { AppError } from '../utils/AppError.js'
import { clientIp } from '../utils/clientIp.js'
import { assertOptimisticLock } from '../utils/concurrency.js'
import { limited, phone, sortedIds, spot, text, webUrl } from '../utils/fields.js'
import { escapeHtml, isMailConfigured, sendMail } from '../utils/mail.js'
import { getNeighborhoodsContent } from './neighborhoods.service.js'

const TOWN = { lat: -26.2312, lng: -65.2818 }
/** El departamento entra holgado; más lejos es un punto marcado por error. */
const MAX_KM = 60
/** Más lejos, el punto puede ser de un barrio que no está cargado: mejor no adivinar. */
const HOOD_KM = 0.7
const MAX_PHOTOS = 3
/** Un celular comparte la conexión con mucha gente: el tope es alto, solo frena abusos. */
const MAX_REPORTS_PER_DAY = 25
const MAX_VOTES_PER_ORIGIN = 60
const MIN_FOR_STATS = 5
const MAIL_WAIT_MS = 8000
const RESULTS_MODES = ['after_vote', 'on_close', 'always']

const hash = (value) => createHash('sha256').update(`${text(process.env.CIVIC_IP_SALT) || 'trancas-civic'}:${value}`).digest('hex')
const originOf = (req) => hash(clientIp(req))
/** El sitio identifica cada dispositivo con un código al azar; sin él (versión anterior) se usa la conexión. */
const voterOf = (req, device) => (/^[\w-]{16,64}$/.test(text(device)) ? hash(`equipo:${text(device)}`) : originOf(req))

function haversineKm(aLat, aLng, bLat, bLng) {
  const toRad = (n) => (Number(n) * Math.PI) / 180
  const h =
    Math.sin(toRad(bLat - aLat) / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(toRad(bLng - aLng) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** El barrio elegido (vacío si no está en la lista) o, si no se informó, el más cercano al punto. */
async function resolveNeighborhood(chosen, lat, lng) {
  if (chosen === '') return ''
  const { neighborhoods = [] } = await getNeighborhoodsContent()
  if (neighborhoods.some((hood) => hood.id === chosen)) return chosen
  const near = neighborhoods
    .map((hood) => ({ id: hood.id, km: haversineKm(lat, lng, hood.lat, hood.lng) }))
    .filter((hood) => hood.km <= HOOD_KM)
    .sort((a, b) => a.km - b.km)
  return near[0]?.id || ''
}

function emailAddress(value) {
  const out = limited(value, 180, 'El correo')
  if (out && !/^\S+@\S+\.\S+$/.test(out)) throw new AppError('Revisá el correo.', 400)
  return out
}

/** Solo las fotos subidas por el sitio: un reporte lo puede mandar cualquiera. */
function sitePhotos(value) {
  const list = (Array.isArray(value) ? value : []).map(text).filter(Boolean)
  if (list.length > MAX_PHOTOS) throw new AppError(`Se pueden adjuntar hasta ${MAX_PHOTOS} fotos.`, 400)
  if (list.some((url) => !url.startsWith(`https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/`))) {
    throw new AppError('Volvé a adjuntar la foto.', 400)
  }
  return list
}

/* Público */

function pollState(poll, now = Date.now()) {
  const closed = now > new Date(poll.closesAt).getTime()
  return { closed, live: poll.isActive && !closed && now >= new Date(poll.opensAt).getTime() }
}

function publicPoll(poll, votedOptionId = '') {
  const { live, closed } = pollState(poll)
  const showResults = closed || poll.resultsMode === 'always' || (poll.resultsMode === 'after_vote' && Boolean(votedOptionId))
  const total = poll.options.reduce((sum, option) => sum + option.votes, 0)
  return {
    id: poll.id,
    question: poll.question,
    opensAt: poll.opensAt,
    closesAt: poll.closesAt,
    isActive: poll.isActive,
    isFeatured: poll.isFeatured,
    resultsMode: poll.resultsMode,
    live,
    closed,
    showResults,
    votedOptionId,
    totalVotes: showResults ? total : 0,
    options: poll.options.map((option) => ({
      id: option.id,
      label: option.label,
      votes: showResults ? option.votes : 0,
      percent: showResults && total ? Math.round((option.votes / total) * 100) : 0,
    })),
  }
}

/** Las que se muestran: primero las abiertas (la destacada arriba) y después las cerradas, de la más nueva a la más vieja. */
async function visiblePolls(req) {
  const voter = voterOf(req, req.query.voter)
  const [polls, votes] = await Promise.all([listPolls(), votesOf(voter)])
  const shown = polls.filter((poll) => poll.isActive)
  const toPublic = (poll) => publicPoll(poll, votes[poll.id])
  return {
    live: shown.filter((poll) => pollState(poll).live).map(toPublic),
    closed: shown
      .filter((poll) => pollState(poll).closed)
      .sort((a, b) => new Date(b.closesAt) - new Date(a.closesAt))
      .map(toPublic),
  }
}

export async function getPublicCivicHome(req) {
  const [categories, polls, stats] = await Promise.all([listReportCategories({ onlyActive: true }), visiblePolls(req), reportsStats()])
  const shown = categories.map(({ slug, name, icon }) => ({ slug, name, icon, isActive: true }))
  return {
    categories: shown.slice(0, 4),
    allCategories: shown,
    poll: polls.live[0] || polls.closed[0] || null,
    stats: stats.received >= MIN_FOR_STATS ? stats : null,
    mailConfigured: isMailConfigured(),
  }
}

export const getPublicPolls = visiblePolls

export async function submitReport(req) {
  const body = req.body || {}
  // Campo oculto: solo lo completan los programas automáticos.
  if (text(body.companyWebsite)) return { code: 'R-0000-00000' }

  const clientToken = /^[\w-]{16,64}$/.test(text(body.clientToken)) ? text(body.clientToken) : ''
  const repeated = clientToken && (await findReportByToken(clientToken))
  if (repeated) return { code: repeated.code }

  const category = (await listReportCategories({ onlyActive: true })).find((item) => item.slug === body.categorySlug)
  if (!category) throw new AppError('Elegí qué querés reportar.', 400)
  const { lat, lng } = spot(body)
  if (lat == null) throw new AppError('Marcá el lugar en el mapa.', 400)
  if (haversineKm(lat, lng, TOWN.lat, TOWN.lng) > MAX_KM) throw new AppError('Ese punto queda fuera de Trancas. Marcá de nuevo el lugar.', 400)
  if (body.consent !== true && body.consent !== 'true') throw new AppError('Necesitamos tu consentimiento para usar los datos.', 400)

  const data = {
    categorySlug: category.slug,
    lat,
    lng,
    address: limited(body.address, 220, 'La dirección'),
    neighborhoodId: await resolveNeighborhood(body.neighborhoodId, lat, lng),
    description: limited(body.description, 800, 'La descripción'),
    photos: sitePhotos(body.photos),
    contactName: limited(body.contactName, 120, 'El nombre'),
    contactPhone: phone(limited(body.contactPhone, 40, 'El teléfono'), 'El teléfono'),
    contactEmail: emailAddress(body.contactEmail),
    assignedArea: category.areaName,
    originHash: originOf(req),
    clientToken,
  }
  if ((await countReportsByOrigin(data.originHash, 24)) >= MAX_REPORTS_PER_DAY) {
    throw new AppError('Recibimos muchos reportes desde esta conexión. Probá de nuevo mañana.', 429)
  }
  try {
    return { code: (await createReportRow(data)).code }
  } catch (error) {
    // El mismo envío llegó dos veces a la vez.
    const twin = error.code === 'ER_DUP_ENTRY' && clientToken && (await findReportByToken(clientToken))
    if (twin) return { code: twin.code }
    throw error
  }
}

/** Los números son correlativos: no se muestra nada que diga quién reportó ni la dirección exacta. */
export async function trackReport(code) {
  const report = await findReportByCode(text(code).toUpperCase())
  if (!report) throw new AppError('No encontramos ese número de reporte.', 404)
  const { neighborhoods = [] } = await getNeighborhoodsContent()
  return {
    code: report.code,
    categorySlug: report.categorySlug,
    categoryName: report.categoryName,
    categoryIcon: report.categoryIcon,
    status: report.status,
    neighborhoodId: report.neighborhoodId,
    neighborhoodName: neighborhoods.find((hood) => hood.id === report.neighborhoodId)?.name || '',
    publicReply: report.publicReply,
    resolutionPhoto: report.resolutionPhoto,
    dismissedReason: report.dismissedReason,
    history: report.history,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
  }
}

export async function votePoll(req) {
  const body = req.body || {}
  const poll = await findPollById(req.params.id)
  if (!poll || !poll.isActive) throw new AppError('Esa encuesta ya no está publicada.', 404)
  if (!pollState(poll).live) throw new AppError('Esta encuesta ya no recibe votos.', 400)
  const optionId = text(body.optionId)
  if (!poll.options.some((option) => option.id === optionId)) throw new AppError('Elegí una opción.', 400)
  if (text(body.companyWebsite)) return { poll: publicPoll(poll) }

  const voter = voterOf(req, body.voter)
  const result = await addVote({ pollId: poll.id, optionId, voter, origin: originOf(req), maxPerOrigin: MAX_VOTES_PER_ORIGIN })
  if (result === 'crowded') throw new AppError('Recibimos muchos votos desde esta conexión. Probá con otra red.', 429)
  const voted = (await votesOf(voter))[poll.id] || ''
  return { repeated: result === 'repeated', poll: publicPoll(await findPollById(poll.id), voted) }
}

/* Panel: reportes */

export const adminListReports = listReports

export async function adminGetReport(id) {
  const report = await findReportById(id)
  if (!report) throw new AppError('Ese reporte no existe o fue eliminado.', 404)
  return report
}

async function notifyContact(report) {
  if (!report.contactEmail || !isMailConfigured()) return false
  const label = REPORT_STATUS_LABELS[report.status]
  const name = report.contactName || 'vecino/a'
  const message = report.status === 'dismissed' ? report.dismissedReason : report.publicReply
  const link = `https://trancasciudad.com/participa?code=${report.code}`
  await sendMail({
    to: report.contactEmail,
    subject: `Tu reporte ${report.code}: ${label}`,
    text: [`Hola ${name}:`, `Tu reporte ${report.code} (${report.categoryName}) está en estado: ${label}.`, message, `Seguilo en ${link}`, 'Municipalidad de Trancas']
      .filter(Boolean)
      .join('\n\n'),
    html: `<p>Hola <strong>${escapeHtml(name)}</strong>:</p>
      <p>Tu reporte <strong>${escapeHtml(report.code)}</strong> (${escapeHtml(report.categoryName)}) está en estado: <strong>${escapeHtml(label)}</strong>.</p>
      ${message ? `<p>${escapeHtml(message)}</p>` : ''}
      <p><a href="${link}">Seguir mi reporte</a></p>
      <p>Municipalidad de Trancas</p>`,
  })
  return true
}

/** El cambio ya está guardado: si el correo falla o tarda, se avisa y no se pierde nada. */
async function tryNotify(report) {
  const timeout = new Promise((resolve) => setTimeout(resolve, MAIL_WAIT_MS, false).unref())
  const mail = notifyContact(report).catch((error) => {
    console.error('[civic] no se pudo avisar por correo:', error?.message || error)
    return false
  })
  return Promise.race([mail, timeout])
}

export async function adminUpdateReport(id, body = {}) {
  const categories = await listReportCategories()
  const change = await changeReport(id, (current) => {
    assertOptimisticLock(body.expectedUpdatedAt, current.updatedAt, 'reporte', Boolean(body.forceOverwrite))
    const pick = (key) => (body[key] === undefined ? current[key] : body[key])
    const data = {
      categorySlug: text(pick('categorySlug')),
      status: text(pick('status')),
      assignedArea: limited(pick('assignedArea'), 160, 'El área'),
      publicReply: limited(pick('publicReply'), 800, 'La respuesta'),
      resolutionPhoto: webUrl(pick('resolutionPhoto'), 'La foto'),
      dismissedReason: limited(pick('dismissedReason'), 280, 'El motivo'),
      internalNotes: limited(pick('internalNotes'), 5000, 'Las notas'),
    }
    if (!REPORT_STATUS_LABELS[data.status]) throw new AppError('Elegí el estado.', 400)
    if (data.categorySlug !== current.categorySlug && !categories.some((item) => item.slug === data.categorySlug)) throw new AppError('Elegí el tipo.', 400)
    const dismissed = data.status === 'dismissed'
    if (dismissed && !data.dismissedReason) throw new AppError('Contale al vecino por qué no corresponde.', 400)
    const [message, before] = dismissed ? [data.dismissedReason, current.dismissedReason] : [data.publicReply, current.publicReply]
    const isNews = message && message !== before
    return { data, step: data.status !== current.status || isNews ? { status: data.status, message: isNews ? message : '' } : null }
  })
  if (!change) throw new AppError('Ese reporte no existe o fue eliminado.', 404)
  const { before, after } = change
  const isNews = after.history.length > before.history.length || after.status !== before.status
  const wantsMail = isNews && body.notify !== false && Boolean(after.contactEmail) && isMailConfigured()
  return { report: after, mail: wantsMail ? ((await tryNotify(after)) ? 'sent' : 'failed') : 'none' }
}

export async function adminDeleteReport(id) {
  if (!(await deleteReport(id))) throw new AppError('Ese reporte no existe o fue eliminado.', 404)
}

export const adminNewCount = async () => ({ count: await countNewReports(), mailConfigured: isMailConfigured() })

/** Excel en español separa con punto y coma. Un texto que empieza como fórmula se neutraliza. */
function csvCell(value) {
  const cell = String(value ?? '').replace(/\r?\n/g, ' ')
  return `"${(/^[=+@\t]|^-(?![\d.]+$)/.test(cell) ? `'${cell}` : cell).replace(/"/g, '""')}"`
}

export async function reportsCsv(filters) {
  const [reports, { neighborhoods = [] }] = await Promise.all([listReports(filters), getNeighborhoodsContent()])
  const hoods = new Map(neighborhoods.map((hood) => [hood.id, hood.name]))
  const when = (value) => new Date(value).toLocaleString('es-AR', { timeZone: 'America/Argentina/Tucuman', dateStyle: 'short', timeStyle: 'short' })
  const rows = reports.map((r) => [
    r.code,
    REPORT_STATUS_LABELS[r.status] || r.status,
    r.categoryName,
    hoods.get(r.neighborhoodId) || '',
    r.address,
    r.description,
    r.assignedArea,
    r.publicReply,
    when(r.createdAt),
    when(r.updatedAt),
    r.lat,
    r.lng,
  ])
  const headers = ['Número', 'Estado', 'Tipo', 'Barrio', 'Dirección', 'Descripción', 'Área', 'Respuesta', 'Recibido', 'Último cambio', 'Latitud', 'Longitud']
  return `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')}`
}

/* Panel: tipos de reporte */

export const adminCategories = () => listReportCategories()

const sameName = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }) === 0

async function readCategory(body, slug = '') {
  const categories = await listReportCategories()
  const current = categories.find((item) => item.slug === slug)
  if (slug && !current) throw new AppError('Ese tipo no existe o fue eliminado.', 404)
  const data = {
    name: limited(body?.name, 80, 'El nombre'),
    icon: REPORT_ICONS.includes(body?.icon) ? body.icon : 'dot',
    areaName: limited(body?.areaName, 160, 'El área'),
    isActive: body?.isActive !== false,
  }
  if (!data.name) throw new AppError('Falta el nombre.', 400)
  if (categories.some((item) => item.slug !== slug && sameName(item.name, data.name))) throw new AppError('Ya hay un tipo con ese nombre.', 400)
  if (!data.isActive && !categories.some((item) => item.slug !== slug && item.isActive)) {
    throw new AppError('Tiene que quedar al menos un tipo a la vista.', 400)
  }
  return { data, categories, current }
}

const findCategory = async (slug) => (await listReportCategories()).find((item) => item.slug === slug)

export async function adminCreateCategory(body) {
  const { data, categories } = await readCategory(body)
  const base =
    data.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 70) || 'tipo'
  let slug = base
  // «order» es una ruta del servidor.
  for (let n = 2; slug === 'order' || categories.some((item) => item.slug === slug); n += 1) slug = `${base}-${n}`
  await insertReportCategory({ ...data, slug })
  return findCategory(slug)
}

export async function adminUpdateCategory(slug, body) {
  const { data } = await readCategory(body, slug)
  await updateReportCategory(slug, data)
  return findCategory(slug)
}

export async function adminDeleteCategory(slug) {
  const categories = await listReportCategories()
  const category = categories.find((item) => item.slug === slug)
  if (!category) throw new AppError('Ese tipo no existe o fue eliminado.', 404)
  if (category.reports) throw new AppError('Ese tipo ya tiene reportes. Podés ocultarlo para que no se use más.', 400)
  if (!categories.some((item) => item.slug !== slug && item.isActive)) throw new AppError('Tiene que quedar al menos un tipo a la vista.', 400)
  await deleteReportCategory(slug)
}

export async function adminOrderCategories(slugs) {
  const categories = await listReportCategories()
  await sortReportCategories(sortedIds(slugs, categories.map((item) => item.slug)))
  return listReportCategories()
}

/* Panel: encuestas */

export const adminListPolls = () => listPolls()

function pollDate(value, label) {
  const date = new Date(value || NaN)
  if (Number.isNaN(date.getTime())) throw new AppError(`Falta cuándo ${label}.`, 400)
  return date
}

/** Los votos nunca vienen del panel. Con votos cargados, una opción se puede corregir pero no quitar. */
function readPoll(body = {}, current = null) {
  const question = limited(body.question, 280, 'La pregunta')
  if (question.length < 8) throw new AppError('Escribí la pregunta.', 400)
  const options = (Array.isArray(body.options) ? body.options : [])
    .map((option) => ({
      id: current?.options.some((saved) => saved.id === text(option?.id)) ? text(option.id) : '',
      label: limited(option?.label, 180, 'La opción'),
    }))
    .filter((option) => option.label)
  if (options.length < 2 || options.length > 6) throw new AppError('La encuesta necesita entre 2 y 6 opciones.', 400)
  if (options.some((option, i) => options.some((other, j) => j < i && sameName(option.label, other.label)))) throw new AppError('Hay dos opciones iguales.', 400)
  const lost = current?.options.find((saved) => saved.votes && !options.some((option) => option.id === saved.id))
  if (lost) throw new AppError(`«${lost.label}» ya tiene votos y no se puede quitar.`, 400)
  const opensAt = pollDate(body.opensAt, 'abre')
  const closesAt = pollDate(body.closesAt, 'cierra')
  if (closesAt <= opensAt) throw new AppError('El cierre tiene que ser después de la apertura.', 400)
  return {
    question,
    options,
    opensAt,
    closesAt,
    isActive: body.isActive !== false,
    isFeatured: body.isFeatured === true,
    resultsMode: RESULTS_MODES.includes(body.resultsMode) ? body.resultsMode : 'after_vote',
  }
}

export const adminCreatePoll = async (body) => createPollRow(readPoll(body))

export async function adminUpdatePoll(id, body = {}) {
  const poll = await changePoll(id, (current) => {
    assertOptimisticLock(body.expectedUpdatedAt, current.updatedAt, 'encuesta', Boolean(body.forceOverwrite))
    return readPoll(body, current)
  })
  if (!poll) throw new AppError('Esa encuesta no existe o fue eliminada.', 404)
  return poll
}

export async function adminDeletePoll(id) {
  if (!(await deletePoll(id))) throw new AppError('Esa encuesta no existe o fue eliminada.', 404)
}
