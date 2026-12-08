import { fetchText } from './http.js'
import { stripHtml, decodeEntities } from '../text.js'
import { pageTitle, mainText, jobPostingsFromJsonLd, jsonLdLocation, links } from '../markup.js'

// Generic careers page reader, for companies not on a known job platform
// (e.g. Odoo). It opens the careers page, follows links that look like job
// ads on the same site (one level deep), and reads each ad.

export const MAX_JOB_PAGES = 40
const CACHE_HOURS = 12
const CONCURRENCY = 4

const JOB_PATH = /\/(jobs?|vacatures?|vacancies|vacancy|vacatures?|offres?|offres-d-emploi|emplois?|careers?|career|positions?|openings?|opportunities|job-offers?|werken-bij|join-us)\/[^/]+/i
const SKIP_PATH = /\/(page\/\d+|apply|application|login|signin|sign-in|register|search|category|categories|tag|tags|country|department|feed|rss|wp-content|cdn-cgi)(\/|$)|\.(pdf|jpe?g|png|gif|svg|webp|zip|docx?)$/i

export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i], i).then(
        (value) => ({ ok: true, value }),
        (error) => ({ ok: false, error })
      )
    }
  })
  await Promise.all(workers)
  return results
}

// Minimal robots.txt support: honour Disallow rules for all user agents.
async function loadRobots(origin) {
  try {
    const { text } = await fetchText(`${origin}/robots.txt`)
    const rules = []
    let applies = false
    for (const line of text.split(/\r?\n/)) {
      const [rawKey, ...rest] = line.split(':')
      const key = rawKey.trim().toLowerCase()
      const value = rest.join(':').trim()
      if (key === 'user-agent') applies = value === '*' || /workhunt/i.test(value)
      else if (key === 'disallow' && applies && value) rules.push(value.replace(/\*.*$/, ''))
    }
    return (path) => !rules.some((r) => path.startsWith(r))
  } catch {
    return () => true
  }
}

export function findJobLinks(html, pageUrl) {
  const base = new URL(pageUrl)
  const basePath = base.pathname.replace(/\/$/, '')
  const seen = new Set()
  const out = []
  for (const u of links(html, pageUrl)) {
    if (u.hostname !== base.hostname || !/^https?:$/.test(u.protocol)) continue
    u.hash = ''
    u.search = ''
    const path = u.pathname.replace(/\/$/, '')
    if (!path || path === basePath || SKIP_PATH.test(path)) continue
    const underCareersPage = basePath.length > 1 && path.startsWith(`${basePath}/`)
    if (!underCareersPage && !JOB_PATH.test(path)) continue
    const key = u.toString()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(key)
  }
  return out
}

function fromJsonLd(posting, pageUrl) {
  const type = [].concat(posting.jobLocationType || [])
  return {
    rawId: posting.identifier?.value || posting.url || pageUrl,
    title: stripHtml(decodeEntities(posting.title || '')),
    location: jsonLdLocation(posting),
    remote: type.includes('TELECOMMUTE'),
    description: stripHtml(decodeEntities(String(posting.description || ''))),
    url: posting.url || pageUrl,
    postedAt: posting.datePosted || null
  }
}

function readJobPage(html, pageUrl) {
  const postings = jobPostingsFromJsonLd(html)
  if (postings.length) return postings.map((p) => fromJsonLd(p, pageUrl))
  // No structured data: use the heading and main text of the page.
  const title = pageTitle(html)
  const description = mainText(html)
  if (!title || description.length < 300) return []
  return [{ rawId: pageUrl, title, location: '', remote: false, description, url: pageUrl, postedAt: null }]
}

export async function readCareersWebsite(careersUrl, { cache = {}, now = Date.now() } = {}) {
  const cached = cache[careersUrl]
  if (cached && (now - new Date(cached.fetchedAt)) / 36e5 < CACHE_HOURS) return { jobs: cached.jobs, cached: true }

  const { text: html, url: finalUrl } = await fetchText(careersUrl)
  const allowed = await loadRobots(new URL(finalUrl).origin)

  // Some careers pages list every job as structured data on the page itself.
  const jobs = jobPostingsFromJsonLd(html).map((p) => fromJsonLd(p, finalUrl))
  const known = new Set(jobs.map((j) => j.url))
  const targets = findJobLinks(html, finalUrl)
    .filter((u) => !known.has(u) && allowed(new URL(u).pathname))
    .slice(0, MAX_JOB_PAGES)

  if (!jobs.length && !targets.length) {
    throw new Error('no job links found on that page (it may load its jobs with JavaScript)')
  }

  const pages = await mapLimit(targets, CONCURRENCY, async (u) => {
    const { text, url } = await fetchText(u)
    return readJobPage(text, url)
  })
  for (const p of pages) if (p.ok) jobs.push(...p.value)

  cache[careersUrl] = { fetchedAt: new Date(now).toISOString(), jobs }
  return { jobs, cached: false }
}
