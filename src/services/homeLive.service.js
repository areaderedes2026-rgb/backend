import { getHomeLiveContentRow, upsertHomeLiveContentRow } from '../models/homeLive.model.js'
import { assertOptimisticLock } from '../utils/concurrency.js'

function cleanText(value, maxLen = 0) {
  const out = String(value || '').trim()
  if (!maxLen) return out
  return out.slice(0, maxLen)
}

function cleanBool(value, fallback = true) {
  if (typeof value === 'boolean') return value
  if (value === 0 || value === '0' || value === 'false') return false
  if (value === 1 || value === '1' || value === 'true') return true
  return fallback
}

function sanitizeChip(raw, index) {
  const label = cleanText(raw?.label, 80)
  if (!label) return null
  return {
    id: cleanText(raw?.id, 60) || `chip-${index + 1}`,
    label,
    href: cleanText(raw?.href, 2048) || '#',
  }
}

function sanitizePayload(payload) {
  const chips = Array.isArray(payload?.chips)
    ? payload.chips.map((item, idx) => sanitizeChip(item, idx)).filter(Boolean).slice(0, 8)
    : []

  return {
    headlineLine1: cleanText(payload?.headlineLine1, 40),
    headlineLine2: cleanText(payload?.headlineLine2, 48),
    assistantPlaceholder: cleanText(payload?.assistantPlaceholder, 160),
    assistantPlaceholderMobile: cleanText(payload?.assistantPlaceholderMobile, 80),
    chips,
    pharmacy: {
      enabled: cleanBool(payload?.pharmacy?.enabled, false),
      name: cleanText(payload?.pharmacy?.name, 120),
      hours: cleanText(payload?.pharmacy?.hours, 80),
      note: cleanText(payload?.pharmacy?.note, 160),
    },
    waste: {
      enabled: cleanBool(payload?.waste?.enabled, false),
      zone: cleanText(payload?.waste?.zone, 120),
      time: cleanText(payload?.waste?.time, 80),
      note: cleanText(payload?.waste?.note, 160),
    },
    radio: {
      enabled: cleanBool(payload?.radio?.enabled, true),
      label: cleanText(payload?.radio?.label, 80),
      subtitle: cleanText(payload?.radio?.subtitle, 120),
      streamUrl: cleanText(payload?.radio?.streamUrl, 2048),
      pageUrl: cleanText(payload?.radio?.pageUrl, 2048),
    },
  }
}

export async function getHomeLiveContent() {
  return getHomeLiveContentRow() || {}
}

export async function saveHomeLiveContent(payload) {
  const current = await getHomeLiveContentRow()
  assertOptimisticLock(
    payload?.expectedUpdatedAt,
    current?.updatedAt,
    'panel en vivo del inicio',
    Boolean(payload?.forceOverwrite),
  )
  const data = sanitizePayload(payload)
  return upsertHomeLiveContentRow(data)
}
