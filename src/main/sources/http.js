const TIMEOUT_MS = 20000

// Turn an error response body into one short readable line. HTML error pages
// are reduced to their <title> instead of being dumped on screen.
function summarizeBody(body) {
  const text = String(body || '').trim()
  if (!text) return ''
  if (/^<!doctype html|^<html/i.test(text)) {
    const title = text.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim()
    return title || ''
  }
  try {
    const json = JSON.parse(text)
    return String(json.message || json.error || json.detail || '').slice(0, 120)
  } catch {
    return text.replace(/\s+/g, ' ').slice(0, 120)
  }
}

export class HttpError extends Error {
  constructor(status, statusText, detail) {
    super(`HTTP ${status} ${statusText}`.trim() + (detail && !statusText.includes(detail) ? ` (${detail})` : ''))
    this.status = status
  }
}

export async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { Accept: 'application/json', ...(options.headers || {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    const detail = summarizeBody(body)
    throw new HttpError(res.status, res.statusText, detail === `Error ${res.status}` ? '' : detail)
  }
  return res.json()
}
