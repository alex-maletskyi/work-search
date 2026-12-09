import { fetchText } from './http.js'
import { stripHtml, decodeEntities, normalize, containsTerm } from '../text.js'
import { pageTitle, mainText, jobPostingsFromJsonLd, jsonLdLocation, links, sitemapLocs } from '../markup.js'
import { parseRobots } from '../robots.js'
import { roleCore } from '../rank.js'

// Generic careers page reader for companies that aren't on a known job
// platform (e.g. Odoo). For one careers page it finds job ad links by, in order:
//   1. the site's sitemap.xml
//   2. the careers page itself, following "next page" links (max 10 pages)
//   3. the same pages opened in a hidden browser window, for sites that only
//      show their jobs with JavaScript
// Only links whose text or URL contains one of your keywords are opened.

export const MAX_LIST_PAGES = 10
export const MAX_JOB_PAGES = 60
const CACHE_HOURS = 12
const CONCURRENCY = 4

const JOB_PATH = /\/(jobs?|vacatures?|vacancies|vacancy|offres?|offres-d-emploi|emplois?|careers?|positions?|openings?|opportunities|job-offers?|werken-bij|join-us)\/[^/]+/i
const SKIP_PATH = /\/(page\/\d+|apply|application|login|signin|sign-in|register|search|category|categories|tag|tags|country|department|feed|rss|wp-content|cdn-cgi)(\/|$)|\.(pdf|jpe?g|png|gif|svg|webp|zip|docx?|xml)$/i
const LOCALE = /^\/([a-z]{2}(?:[_-][a-zA-Z]{2})?)(?=\/)/
const PAGE_QUERY = ['page', 'p', 'pg', 'paged']

// Words that make a job link worth opening, on top of your roles and skills.
const TECH_WORDS = ['developer', 'development', 'engineer', 'software', 'web', 'frontend', 'fullstack', 'backend', 'programmer', 'ontwikkelaar', 'développeur', 'developpeur', 'javascript', 'typescript', 'react', 'node', 'devops', 'qa', 'tester']

// Optional: set by the Electron main process to render JavaScript pages in a
// hidden window. Not available in tests or outside Electron.
let renderPage = null
export function setPageRenderer(fn) {
  renderPage = fn
}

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

export function linkKeywords({ roles = [], skills = [] } = {}, extra = []) {
  const words = new Set([...TECH_WORDS, ...extra.map((w) => normalize(w).trim())])
  for (const r of roles) for (const w of roleCore(r)) words.add(w)
  for (const s of skills) words.add(normalize(s).trim())
  return [...words].filter((w) => w.length > 1)
}

// "/de_DE/jobs/full-stack-developer-559" -> "full stack developer 559"
function slugText(url) {
  let path = url.pathname
  try {
    path = decodeURIComponent(path)
  } catch {
    // keep raw path
  }
  return path.replace(/[-_/+.]+/g, ' ')
}

export function matchesKeywords(text, keywords) {
  const t = normalize(text)
  return keywords.some((k) => containsTerm(t, k))
}

const stripLocale = (path) => path.replace(LOCALE, '')
const localeOf = (path) => path.match(LOCALE)?.[1] || ''

// Is this URL a candidate job ad, relative to the careers page?
function isJobUrl(u, base) {
  if (u.hostname !== base.hostname || !/^https?:$/.test(u.protocol)) return false
  const path = u.pathname.replace(/\/$/, '')
  const basePath = stripLocale(base.pathname.replace(/\/$/, ''))
  const bare = stripLocale(path)
  if (!bare || bare === basePath || SKIP_PATH.test(path)) return false
  const underCareersPage = basePath.length > 1 && bare.startsWith(`${basePath}/`)
  return underCareersPage || JOB_PATH.test(bare)
}

const isEnglishLocale = (loc) => /^en([_-]|$)/i.test(loc)

// Collapse the same ad in several languages (/de_DE/jobs/x, /fr_BE/jobs/x).
// The app is English-only, so prefer: English locale > no locale (usually the
// site's default) > the careers link's own locale > anything else.
function dedupeByLocale(urls, base) {
  const own = localeOf(base.pathname)
  const score = (x) => {
    const loc = localeOf(x.pathname)
    if (isEnglishLocale(loc)) return 3
    if (!loc) return 2
    return loc === own ? 1 : 0
  }
  const best = new Map()
  for (const u of urls) {
    const key = stripLocale(u.pathname.replace(/\/$/, ''))
    const prev = best.get(key)
    if (!prev || score(u) > score(prev)) best.set(key, u)
  }
  return [...best.values()]
}

// "/de_DE/jobs/x" -> try "/jobs/x" first (most sites serve their default,
// often English, version without a language prefix), then the original.
export function englishFirst(url) {
  const u = new URL(url)
  const loc = localeOf(u.pathname)
  if (!loc || isEnglishLocale(loc)) return [u.toString()]
  const plain = new URL(u)
  plain.pathname = stripLocale(u.pathname) || '/'
  return [plain.toString(), u.toString()]
}

async function getFirst(urls, getHtml) {
  let lastErr
  for (const u of urls) {
    try {
      return await getHtml(u)
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr
}

export function findJobLinks(html, pageUrl, keywords = null) {
  const base = new URL(pageUrl)
  const found = []
  for (const { url, text } of links(html, pageUrl)) {
    url.hash = ''
    url.search = ''
    if (!isJobUrl(url, base)) continue
    found.push({ url, text })
  }
  const unique = new Map(found.map((f) => [f.url.toString(), f]))
  return [...unique.values()].filter((f) => !keywords || matchesKeywords(`${f.text} ${slugText(f.url)}`, keywords))
}

// Links to page 2, 3... of the same careers listing.
export function findPageLinks(html, pageUrl) {
  const base = new URL(pageUrl)
  const basePath = stripLocale(base.pathname.replace(/\/(page\/\d+)?\/?$/, ''))
  const out = []
  for (const { url, rel } of links(html, pageUrl)) {
    if (url.hostname !== base.hostname) continue
    url.hash = ''
    const path = stripLocale(url.pathname.replace(/\/$/, ''))
    const pathPage = path.match(/^(.*)\/page\/(\d+)$/)
    const queryPage = PAGE_QUERY.some((k) => /^\d+$/.test(url.searchParams.get(k) || '')) && path === basePath
    if (rel.split(/\s+/).includes('next') || (pathPage && pathPage[1] === basePath) || queryPage) out.push(url.toString())
  }
  return [...new Set(out)]
}

async function loadRobots(origin) {
  try {
    return parseRobots((await fetchText(`${origin}/robots.txt`)).text)
  } catch {
    return parseRobots('')
  }
}

// Job ad URLs listed in the site's sitemap(s) that sit under the careers page.
async function linksFromSitemap(base, robots, keywords) {
  const queue = robots.sitemaps.length ? [...robots.sitemaps] : [`${base.origin}/sitemap.xml`]
  const seen = new Set()
  const urls = []
  while (queue.length && seen.size < 8) {
    const sm = queue.shift()
    if (seen.has(sm)) continue
    seen.add(sm)
    let xml
    try {
      xml = (await fetchText(sm)).text
    } catch {
      continue
    }
    const { isIndex, locs } = sitemapLocs(xml)
    if (isIndex) {
      // Prefer child sitemaps that look job related, then the rest.
      const sorted = [...locs].sort((a, b) => /job|career|vacan|recruit/i.test(b) - /job|career|vacan|recruit/i.test(a))
      queue.push(...sorted)
      continue
    }
    for (const loc of locs) {
      try {
        const u = new URL(loc)
        u.hash = ''
        if (isJobUrl(u, base)) urls.push(u)
      } catch {
        // skip
      }
    }
  }
  const all = dedupeByLocale(urls, base)
  return { total: all.length, matching: all.filter((u) => matchesKeywords(slugText(u), keywords)).map(String) }
}

// The careers page plus up to MAX_LIST_PAGES - 1 "next" pages.
async function linksFromPages(startUrl, keywords, getHtml) {
  const queue = [startUrl]
  const visited = new Set()
  const jobLinks = new Map()
  const embedded = []
  let total = 0
  while (queue.length && visited.size < MAX_LIST_PAGES) {
    const pageUrl = queue.shift()
    if (visited.has(pageUrl)) continue
    visited.add(pageUrl)
    let page
    try {
      page = visited.size === 1 ? await getFirst(englishFirst(pageUrl), getHtml) : await getHtml(pageUrl)
    } catch (err) {
      if (visited.size === 1) throw err
      continue
    }
    embedded.push(...jobPostingsFromJsonLd(page.text).map((p) => fromJsonLd(p, page.url)))
    const all = findJobLinks(page.text, page.url)
    total += all.length
    for (const f of all) {
      if (matchesKeywords(`${f.text} ${slugText(f.url)}`, keywords)) jobLinks.set(f.url.toString(), f.url)
    }
    for (const next of findPageLinks(page.text, page.url)) if (!visited.has(next)) queue.push(next)
  }
  const base = new URL(startUrl)
  return { total, matching: dedupeByLocale([...jobLinks.values()], base).map(String), embedded, pages: visited.size }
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

export async function readCareersWebsite(careersUrl, { cache = {}, now = Date.now(), keywords = linkKeywords() } = {}) {
  const cacheKey = `${careersUrl}|${[...keywords].sort().join(',')}`
  const cached = cache[cacheKey]
  if (cached && (now - new Date(cached.fetchedAt)) / 36e5 < CACHE_HOURS) return { jobs: cached.jobs, cached: true }

  const base = new URL(careersUrl)
  const robots = await loadRobots(base.origin)
  if (!robots.allowed(base.pathname)) throw new Error("this site's robots.txt doesn't allow reading its careers page")

  // 1. sitemap
  let method = 'sitemap'
  let found = await linksFromSitemap(base, robots, keywords)
  let embedded = []
  let rendered = false

  // 2. careers page + next pages
  if (!found.total) {
    method = 'pages'
    found = await linksFromPages(careersUrl, keywords, fetchText)
    embedded = found.embedded
  }

  // 3. same, in a hidden browser window (JavaScript sites)
  if (!found.total && !embedded.length && renderPage) {
    method = 'browser'
    rendered = true
    found = await linksFromPages(careersUrl, keywords, renderPage)
    embedded = found.embedded
  }

  const targets = found.matching.filter((u) => robots.allowed(new URL(u).pathname)).slice(0, MAX_JOB_PAGES)
  if (!found.total && !embedded.length) {
    throw new Error(
      renderPage
        ? 'no job links found on that page, its sitemap or in a browser view'
        : 'no job links found on that page or its sitemap (it may load its jobs with JavaScript)'
    )
  }
  if (found.total && !found.matching.length && !embedded.length) {
    // Not an error: the site has jobs, just none matching your keywords.
    cache[cacheKey] = { fetchedAt: new Date(now).toISOString(), jobs: [] }
    return { jobs: [], cached: false, method, linksFound: found.total }
  }

  const jobs = [...embedded.filter((j) => matchesKeywords(`${j.title} ${j.description.slice(0, 500)}`, keywords))]
  const known = new Set(jobs.map((j) => j.url))
  const getHtml = rendered ? renderPage : fetchText
  const pages = await mapLimit(
    targets.filter((u) => !known.has(u)),
    rendered ? 2 : CONCURRENCY,
    async (u) => {
      const { text, url } = await getFirst(englishFirst(u), getHtml)
      const read = readJobPage(text, url)
      // An ad page can be empty in plain HTML and filled in by JavaScript.
      if (!read.length && !rendered && renderPage) {
        const page = await getFirst(englishFirst(u), renderPage)
        return readJobPage(page.text, page.url)
      }
      return read
    }
  )
  for (const p of pages) if (p.ok) jobs.push(...p.value)

  cache[cacheKey] = { fetchedAt: new Date(now).toISOString(), jobs }
  return { jobs, cached: false, method, linksFound: found.total }
}
