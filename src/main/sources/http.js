const TIMEOUT_MS = 20000
// Identify ourselves honestly; some sites refuse requests with no user agent.
export const USER_AGENT = 'Mozilla/5.0 (compatible; WorkHunt/0.1; personal job search app)'
// Ask every site for English, so language redirects (e.g. to /de_DE/) don't happen.
export const ACCEPT_LANGUAGE = 'en-GB,en;q=0.9'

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

// Retry-After is either a number of seconds or a date.
export function retryAfterSeconds(value, now = Date.now()) {
  if (!value) return null
  if (/^\d+$/.test(value.trim())) return Number(value)
  const at = Date.parse(value)
  return Number.isNaN(at) ? null : Math.max(0, Math.round((at - now) / 1000))
}

export class HttpError extends Error {
  constructor(status, statusText, detail, retryAfter = null) {
    super(`HTTP ${status} ${statusText}`.trim() + (detail && !statusText.includes(detail) ? ` (${detail})` : ''))
    this.status = status
    this.retryAfter = retryAfter // seconds the site asks us to wait (429/503), if it said
  }
}

async function request(url, options = {}, accept) {
  const res = await fetch(url, {
    ...options,
    headers: { Accept: accept, 'Accept-Language': ACCEPT_LANGUAGE, 'User-Agent': USER_AGENT, ...(options.headers || {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    const detail = summarizeBody(body)
    throw new HttpError(res.status, res.statusText, detail === `Error ${res.status}` ? '' : detail, retryAfterSeconds(res.headers?.get?.('retry-after')))
  }
  return res
}

export async function fetchJson(url, options = {}) {
  return (await request(url, options, 'application/json')).json()
}

// Raw bytes, for compressed files such as sitemap.xml.gz.
export async function fetchBytes(url, options = {}) {
  const res = await request(url, options, 'application/xml,application/gzip,*/*;q=0.8')
  return Buffer.from(await res.arrayBuffer())
}

// Returns { text, url } where url is the final address after redirects.
export async function fetchText(url, options = {}) {
  const res = await request(url, options, 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8')
  return { text: await res.text(), url: res.url || url }
}
