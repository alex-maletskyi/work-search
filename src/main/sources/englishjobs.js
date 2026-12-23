import { fetchText } from './http.js'
import { robotsFor } from './webpage.js'
import { stripHtml } from '../text.js'

// englishjobs.be lists only English-speaking jobs in Belgium. It has no API,
// so its search pages are read. No key and no daily limit; each role's result
// is saved for 12 hours so rescans stay light on the site.
// Ad links go through the site's /clickout/ redirect, which robots.txt asks
// bots not to follow, so only the list preview is read. The link still opens
// the ad when the user clicks it.
const ORIGIN = 'https://englishjobs.be'
const PER_PAGE = 20
export const MAX_PAGES = 3
// One request at a time with a pause between them: a scan with ~20 roles
// sends ~60 requests, and the site answers "429 Too Many Requests" when they
// arrive all at once. After a 429 the app stops asking until the time the site
// gives (Retry-After), or 5 minutes.
let pauseMs = 600
const DEFAULT_WAIT_S = 5 * 60
const MAX_WAIT_S = 30 * 60
let queue = Promise.resolve()
let blockedUntil = 0

export const setPause = (ms) => (pauseMs = ms)
export const resetRateLimit = () => {
  blockedUntil = 0
  queue = Promise.resolve()
}

export class RateLimited extends Error {
  constructor(until) {
    super('englishjobs.be asked the app to slow down')
    this.until = until
  }
}

function getPage(url) {
  const turn = queue.then(async () => {
    if (Date.now() < blockedUntil) throw new RateLimited(blockedUntil)
    try {
      return (await fetchText(url)).text
    } catch (err) {
      if (err.status === 429) {
        blockedUntil = Date.now() + Math.min(err.retryAfter ?? DEFAULT_WAIT_S, MAX_WAIT_S) * 1000
        throw new RateLimited(blockedUntil)
      }
      throw err
    } finally {
      if (pauseMs) await new Promise((resolve) => setTimeout(resolve, pauseMs))
    }
  })
  queue = turn.catch(() => {})
  return turn
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const DATE = new RegExp(`^(${MONTHS.join('|')})\\s+(\\d{1,2})$`, 'i')

// "Front-end Developer" -> /jobs/front-end-developer
export const searchUrl = (role, page = 1) =>
  `${ORIGIN}/jobs/${encodeURIComponent(role.trim().toLowerCase().replace(/[\s/]+/g, '-'))}${page > 1 ? `?page=${page}` : ''}`

// "December 8" has no year: it is the latest such date that isn't in the future.
export function listDate(text, now = Date.now()) {
  const m = String(text).trim().match(DATE)
  if (!m) return null
  const month = MONTHS.indexOf(m[1].toLowerCase())
  let year = new Date(now).getUTCFullYear()
  if (Date.UTC(year, month, Number(m[2])) > now + 864e5) year--
  return new Date(Date.UTC(year, month, Number(m[2]))).toISOString()
}

// Number of matches in the page heading ("95 developer English-speaking jobs").
// When nothing matches, the site shows other jobs without a number: null.
export function resultCount(html) {
  const m = String(html).match(/serp-count-text">\s*([\d.,\s]+)</)
  return m ? Number(m[1].replace(/\D/g, '')) : null
}

// Jobs on one search page. Each ad shows: title, then company, location and
// date, then tags such as "remote work" or "student", and a short preview.
export function parseList(html, now = Date.now()) {
  const text = String(html)
  const starts = [...text.matchAll(/<div id="([0-9a-f]{8,})" class="job js-job/g)]
  return starts
    .map((start, i) => {
      const block = text.slice(start.index, starts[i + 1]?.index ?? text.length)
      const href = block.match(/<a href="([^"]+)"[^>]*class="js-joblink/)?.[1]
      const title = stripHtml(block.match(/itemprop="title"[^>]*>([\s\S]*?)<\/h3>/)?.[1] || '')
      if (!href || !title) return null
      const items = [...block.matchAll(/<li class="flex text-sm[^"]*">([\s\S]*?)<\/li>/g)].map((m) => stripHtml(m[1]))
      const at = items.findIndex((item) => DATE.test(item))
      const before = at === -1 ? items.slice(0, 2) : items.slice(0, at)
      const tags = at === -1 ? items.slice(2) : items.slice(at + 1)
      const [company, location] = before.length >= 2 ? before : ['', before[0] || '']
      const preview = block.match(/<div class="mr-4 flex-1[^"]*">([\s\S]*?)<\/div>/)?.[1] || ''
      return {
        id: `englishjobs:${start[1]}`,
        source: 'englishjobs',
        sourceName: 'englishjobs.be',
        title,
        company,
        location,
        remote: tags.some((t) => /remote/i.test(t)),
        description: [stripHtml(preview.replace(/<img[^>]*>/gi, '')), tags.length ? `Tags: ${tags.join(', ')}` : '']
          .filter(Boolean)
          .join('\n\n'),
        url: new URL(href.replace(/&amp;/g, '&'), ORIGIN).href,
        postedAt: at === -1 ? null : listDate(items[at], now),
        salary: ''
      }
    })
    .filter(Boolean)
}

export const englishjobs = {
  id: 'englishjobs',
  name: 'englishjobs.be',
  needsKey: false,
  cacheHours: 12, // saved per role, see searchPerRole in scan.js
  isConfigured: () => true,

  async search({ role }) {
    const first = searchUrl(role)
    if (!(await robotsFor(ORIGIN)).allowed(new URL(first).pathname)) {
      throw new Error('robots.txt no longer allows reading its search pages')
    }
    const text = await getPage(first) // a failure here fails the role (not saved, tried next scan)
    const count = resultCount(text)
    if (!count) return [] // no match for this role: the page lists unrelated jobs
    const pages = Math.min(MAX_PAGES, Math.ceil(count / PER_PAGE))
    const rest = await Promise.all(
      Array.from({ length: pages - 1 }, (_, i) => getPage(searchUrl(role, i + 2)).catch(() => null))
    )
    const seen = new Set()
    const jobs = [text, ...rest]
      .filter(Boolean)
      .flatMap((html) => parseList(html))
      .filter((job) => !seen.has(job.id) && seen.add(job.id))
    // A missing page 2 or 3: show what we have, but don't save the role for
    // 12 hours, so the next scan reads it whole.
    return rest.includes(null) ? { jobs, partial: true } : jobs
  }
}
