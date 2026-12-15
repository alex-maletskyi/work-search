import { gunzipSync } from 'node:zlib'
import { fetchText, fetchJson, fetchBytes } from './http.js'
import { stripHtml, decodeEntities, normalize, containsTerm } from '../text.js'
import { pageTitle, mainText, textLocation, jobPostingsFromJsonLd, jsonLdLocation, links, sitemapLocs } from '../markup.js'
import { parseRobots } from '../robots.js'
import { roleCore } from '../rank.js'
import { detectPlatform } from '../../shared/ats.js'
import { findJobList, mapJobItem, linkForItem, linkTemplate, pagingPlan, replayHeaders } from '../jobjson.js'

// Generic careers page reader for companies that aren't set up as a known job
// platform (e.g. Odoo, Capgemini). For one careers link it tries, in order:
//   1. a known job platform used by the page (embedded Greenhouse board,
//      Workday "Apply" links...): read through that platform's feed
//   2. job links on the page itself, following "next page" links (max 10)
//   3. the page opened in a hidden browser window, for JavaScript sites:
//      a. the JSON job list the page loads in the background, plus its next
//         pages (this keeps the filters in your link, e.g. ?location=Diegem)
//      b. otherwise the job links shown on the finished page
//   4. the site's sitemap.xml, as a last resort
// Only ads whose title, link text or URL contains one of your keywords are
// opened. Each ad is read from its schema.org JobPosting data (what Google
// for Jobs uses) when present, otherwise from its heading and main text.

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

// Query parameters that identify an ad (Accenture: jobdetails?id=R00362834_en&title=…).
// Everything else (filters, utm_… tracking) is dropped from ad links.
const AD_PARAM = /^(id|jobid|job_id|job|jid|gh_jid|jobreqid|reqid|req|requisitionid|requisition_id|vacancy|vacancyid|vacancy_id|posting|postingid|position|positionid|ref|jobref|reference|code|title|jobtitle)$/i
function keepAdParams(url) {
  for (const key of [...url.searchParams.keys()]) if (!AD_PARAM.test(key)) url.searchParams.delete(key)
  url.searchParams.sort()
  return url
}

// "/de_DE/jobs/full-stack-developer-559" -> "full stack developer 559"
function slugText(url) {
  let path = url.pathname
  try {
    path = decodeURIComponent(path)
  } catch {
    // keep raw path
  }
  // File endings are not words: ".html" must not match the skill "HTML".
  path = path.replace(/\.(html?|php|aspx?|jsp|cfm)$/i, '')
  return `${path} ${[...url.searchParams.values()].join(' ')}`.replace(/[-_/+.]+/g, ' ')
}

export function matchesKeywords(text, keywords) {
  const t = normalize(text)
  return keywords.some((k) => containsTerm(t, k))
}

const stripLocale = (path) => path.replace(LOCALE, '')
const localeOf = (path) => path.match(LOCALE)?.[1] || ''

// "careers.acme.com" and "www.acme.com" -> "acme.com" (same company site).
function siteDomain(host) {
  const parts = host.toLowerCase().split('.')
  const twoPart = parts.length > 2 && /^(co|com|org|net|ac|gov)$/.test(parts.at(-2)) && parts.at(-1).length === 2
  return parts.slice(twoPart ? -3 : -2).join('.')
}
const sameSite = (a, b) => siteDomain(a.hostname) === siteDomain(b.hostname)

// Is this URL a candidate job ad, relative to the careers page?
function isJobUrl(u, base) {
  if (!sameSite(u, base) || !/^https?:$/.test(u.protocol)) return false
  const path = u.pathname.replace(/\/$/, '')
  const basePath = stripLocale(base.pathname.replace(/\/$/, ''))
  const bare = stripLocale(path)
  if (!bare || bare === basePath || SKIP_PATH.test(path)) return false
  const underCareersPage = u.hostname === base.hostname && basePath.length > 1 && bare.startsWith(`${basePath}/`)
  return underCareersPage || JOB_PATH.test(bare)
}

// "en", "en_GB", "en-US", and region-first paths such as Capgemini's "be-en".
const isEnglishLocale = (loc) => /^en([_-]|$)|[_-]en$/i.test(loc)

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
    const key = stripLocale(u.pathname.replace(/\/$/, '')) + u.search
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

// Site links that are never job ads, whatever their address.
const NOT_AN_AD_TEXT = /^(click here|here)$|privacy|cookie|terms (of|and)|disclaimer|accessibility|statement|policy|sitemap/i
// Footers and menus hold site links (privacy, careers sections), not ads.
const withoutMenus = (html) => String(html).replace(/<(footer|nav)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')

export function findJobLinks(html, pageUrl, keywords = null) {
  const base = new URL(pageUrl)
  const found = []
  for (const { url, text, heading } of links(withoutMenus(html), pageUrl)) {
    url.hash = ''
    keepAdParams(url)
    if (NOT_AN_AD_TEXT.test(text)) continue
    if (!isJobUrl(url, base)) continue
    found.push({ url, text, heading })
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

// robots.txt per site, kept for one scan's worth of requests.
const robotsCache = new Map()
export const clearRobotsCache = () => robotsCache.clear()
export function robotsFor(origin) {
  const hit = robotsCache.get(origin)
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.robots
  const robots = loadRobots(origin)
  robotsCache.set(origin, { at: Date.now(), robots })
  return robots
}
const allowedByRobots = async (url) => {
  const u = new URL(url)
  return (await robotsFor(u.origin)).allowed(u.pathname + u.search)
}

// A sitemap, plain or compressed (sitemap.xml.gz, e.g. EPAM's).
async function readSitemap(url) {
  if (!/\.gz($|\?)/i.test(url)) return (await fetchText(url)).text
  const bytes = await fetchBytes(url)
  // Some servers already unpack it on the way (Content-Encoding: gzip).
  const packed = bytes[0] === 0x1f && bytes[1] === 0x8b
  return (packed ? gunzipSync(bytes) : bytes).toString('utf8')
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
      xml = await readSitemap(sm)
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
        const u = keepAdParams(new URL(loc))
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
async function linksFromPages(startUrl, keywords, getHtml, firstPage = null) {
  const queue = [startUrl]
  const visited = new Set()
  const jobLinks = new Map()
  const titles = {} // url -> link text, used as the title if the ad can't be read
  const embedded = []
  let total = 0
  while (queue.length && visited.size < MAX_LIST_PAGES) {
    const pageUrl = queue.shift()
    if (visited.has(pageUrl)) continue
    visited.add(pageUrl)
    let page
    try {
      if (visited.size === 1) page = firstPage || (await getFirst(englishFirst(pageUrl), getHtml))
      else if (await allowedByRobots(pageUrl)) page = await getHtml(pageUrl)
      else continue
    } catch (err) {
      if (visited.size === 1) throw err
      continue
    }
    embedded.push(...jobPostingsFromJsonLd(page.text).map((p) => fromJsonLd(p, page.url)))
    const all = findJobLinks(page.text, page.url)
    total += all.length
    for (const f of all) {
      if (!matchesKeywords(`${f.text} ${slugText(f.url)}`, keywords)) continue
      jobLinks.set(f.url.toString(), f.url)
      const label = (f.heading || f.text).slice(0, 120)
      if (label) titles[f.url.toString()] = label
    }
    for (const next of findPageLinks(page.text, page.url)) if (!visited.has(next)) queue.push(next)
  }
  const base = new URL(startUrl)
  return { total, matching: dedupeByLocale([...jobLinks.values()], base).map(String), titles, embedded, pages: visited.size }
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

// Did asking for an ad end on a shorter path, e.g. the home page or the
// careers page? Then the site didn't give us the ad (expired, or it sends
// automated visitors elsewhere).
function redirectedAway(requested, final) {
  if (!requested || !final) return false
  const path = (u) => stripLocale(new URL(u).pathname.replace(/\/$/, ''))
  const a = path(requested)
  const b = path(final)
  return a !== b && b.length < a.length
}

// Words found in nearly every job ad (English, Dutch, French). A page read
// from its text must have at least two of them, so site pages (a privacy
// statement, a "value report") aren't taken for ads.
const AD_WORDS = [
  /responsibilit/i, /requirement/i, /qualification/i, /your profile|the profile|profile:/i, /your role|the role|about the (job|role)/i,
  /what you('|’)ll do|you will|you('|’)ll be/i, /we offer|what we offer|our offer|benefits/i, /experience/i, /skills/i,
  /\bapply\b|application/i, /full[- ]time|part[- ]time|permanent|contract/i, /looking for|we are hiring|join (our|the) team/i,
  /functie|profiel|vereisten|ervaring|solliciteer|aanbod/i, /profil recherché|exigences|expérience|postuler|nous offrons|vos missions/i
]
const readsLikeAd = (text) => AD_WORDS.filter((re) => re.test(text)).length >= 2

// A page that was read fine but is not a job ad.
const NOT_AD = Object.freeze([])

// One ad page -> jobs. `hint` is the title shown in the job list, used to
// pick the right heading. Ads read from page text (no structured data) are
// marked `fromText`.
function readJobPage(html, pageUrl, { hint = '', requested = '' } = {}) {
  if (redirectedAway(requested, pageUrl)) return []
  const postings = jobPostingsFromJsonLd(html)
  if (postings.length) {
    return postings.map((p) => {
      const job = fromJsonLd(p, pageUrl)
      return job.location ? job : { ...job, location: textLocation(html) }
    })
  }
  // No structured data: use the heading and main text of the page.
  const title = pageTitle(html, hint)
  const description = mainText(html)
  if (!title || description.length < 300) return []
  if (!readsLikeAd(description)) return NOT_AD
  return [{ rawId: pageUrl, title, location: textLocation(html), remote: false, description, url: pageUrl, postedAt: null, fromText: true }]
}

// --- JSON job lists (step 3a) ----------------------------------------------

// The best job list among the JSON responses a rendered page loaded.
function bestJsonList(responses = []) {
  let best = null
  for (const r of responses) {
    let data
    try {
      data = typeof r.body === 'string' ? JSON.parse(r.body) : r.body
    } catch {
      continue
    }
    const list = findJobList(data)
    if (list && (!best || list.score > best.list.score || (list.score === best.list.score && list.items.length > best.list.items.length))) {
      best = { list, request: r }
    }
  }
  return best
}

// Ask the site's job JSON for page 2, 3... the same way the page asked for
// page 1. Stops at MAX_LIST_PAGES, at the total, or when a page adds nothing.
async function moreJsonPages(found) {
  const { list, request } = found
  const items = [...list.items]
  const plan = pagingPlan(request, list.items.length)
  if (!plan || (list.total != null && items.length >= list.total)) return items
  if (!(await allowedByRobots(request.url))) return items
  const seen = new Set(items.map((i) => JSON.stringify(i)))
  for (let n = 1; n < MAX_LIST_PAGES; n++) {
    const next = plan(n)
    let data
    try {
      data = await fetchJson(next.url, {
        method: next.method,
        body: next.method === 'GET' ? undefined : next.postData,
        headers: replayHeaders(next.headers)
      })
    } catch {
      break
    }
    const page = findJobList(data)
    const fresh = (page?.items || []).filter((i) => !seen.has(JSON.stringify(i)))
    if (!fresh.length) break
    fresh.forEach((i) => seen.add(JSON.stringify(i)))
    items.push(...fresh)
    if (list.total != null && items.length >= list.total) break
  }
  return items
}

// --- main -------------------------------------------------------------------

const tryGet = (urls, getHtml) => getFirst(urls, getHtml).catch(() => null)

// Read the ad pages of `targets` ([{ url, title, location }]). Returns one
// array of jobs per target. A page with schema.org JobPosting data is used as
// is. Otherwise, when the list came from the browser (JavaScript sites, whose
// ads are usually filled in by JavaScript too) or the plain page is empty,
// the ad is opened in the hidden browser. An ad that still can't be read is
// kept with its title and link only, marked `unread`.
async function readAdPages(targets, { preferBrowser = false } = {}) {
  const pages = await mapLimit(targets, preferBrowser && renderPage ? 2 : CONCURRENCY, async ({ url, title: hint = '' }) => {
    if (!(await allowedByRobots(url))) return []
    const opts = { hint, requested: url }
    const plain = await tryGet(englishFirst(url), fetchText)
    if (plain && !redirectedAway(url, plain.url)) {
      const structured = jobPostingsFromJsonLd(plain.text)
      if (structured.length) return readJobPage(plain.text, plain.url, opts)
    }
    const plainRead = plain ? readJobPage(plain.text, plain.url, opts) : []
    if (renderPage && (preferBrowser || !plainRead.length)) {
      const shown = await tryGet(englishFirst(url), renderPage)
      const read = shown ? readJobPage(shown.text, shown.url, opts) : []
      if (read.length) return read
      if (read === NOT_AD) return { notAd: true }
      // On a JavaScript site the plain page is only a shell (title + site
      // text), not the ad: keep just its title rather than the wrong text.
      if (preferBrowser) return { titleOnly: plainRead[0]?.title || '' }
    }
    if (plainRead === NOT_AD) return { notAd: true }
    return plainRead
  })
  const results = pages.map((p, i) => {
    const read = p.ok && Array.isArray(p.value) ? p.value : []
    if (read.length) return read
    if (p.ok && p.value?.notAd) return [] // read fine, but it isn't a job ad
    const { url, location = '' } = targets[i]
    const title = targets[i].title || (p.ok && p.value.titleOnly) || ''
    return title ? [{ rawId: url, title, location, remote: false, description: '', url, postedAt: null, unread: true }] : []
  })
  return fixRepeatedTitles(results, targets)
}

// Safety check: when many ads of one company come back with the same title
// from their page text (a site name, a logo...), that title is the page's,
// not the ad's. Use the job list's title for those.
function fixRepeatedTitles(results, targets) {
  const counts = new Map()
  const fromText = results.flat().filter((j) => j.fromText)
  for (const j of fromText) counts.set(j.title, (counts.get(j.title) || 0) + 1)
  const repeated = new Set([...counts].filter(([, n]) => n >= 3 && n >= fromText.length / 2).map(([t]) => t))
  if (!repeated.size) return results
  return results.map((jobs, i) =>
    jobs.map((j) => (j.fromText && repeated.has(j.title) && targets[i].title ? { ...j, title: targets[i].title } : j))
  )
}

// Jobs from a JSON list: use the item's own text when it has enough of it,
// otherwise open its ad page (and keep the list's location if the page has
// none). Items whose ad link can't be found link to the list page.
async function jobsFromJson(items, pageUrl, pageLinks, keywords) {
  const all = items.map((item) => mapJobItem(item, pageUrl))
  const template = linkTemplate(all.filter((j) => !j.url), pageLinks)
  const mapped = all
    .map((j) => ({ ...j, url: j.url || linkForItem(j, pageLinks) || (template && j.id ? template.replace('{id}', encodeURIComponent(j.id)) : '') }))
    .filter((j) => j.title && matchesKeywords(`${j.title} ${j.description.slice(0, 500)}`, keywords))
  const unique = [...new Map(mapped.map((j) => [j.url || `${j.rawId}|${j.title}`, j])).values()].slice(0, MAX_JOB_PAGES)
  const clean = ({ id, slug, ...job }) => job
  const complete = unique.filter((j) => j.url && j.description.length >= 300)
  const noLink = unique.filter((j) => !j.url)
  const thin = unique.filter((j) => j.url && j.description.length < 300)
  const read = await readAdPages(thin, { preferBrowser: true })
  const filled = thin.map((j, i) => {
    const page = read[i][0]
    if (!page || page.unread) return clean({ ...j, unread: !j.description })
    return clean({ ...j, ...page, title: j.title || page.title, location: page.location || j.location, url: j.url, postedAt: page.postedAt || j.postedAt })
  })
  const listed = noLink.map((j) => clean({ ...j, url: pageUrl, unread: true }))
  return [...complete.map(clean), ...filled, ...listed]
}

export async function readCareersWebsite(careersUrl, ctx = {}) {
  const { cache = {}, now = Date.now(), keywords = linkKeywords(), readPlatform = null } = ctx
  const cacheKey = `${careersUrl}|${[...keywords].sort().join(',')}`
  const cached = cache[cacheKey]
  if (cached && (now - new Date(cached.fetchedAt)) / 36e5 < CACHE_HOURS) {
    return { jobs: cached.jobs, cached: true, method: cached.method, linksFound: cached.linksFound }
  }

  const base = new URL(careersUrl)
  const robots = await robotsFor(base.origin)
  // robots.txt rules can cover the "?…" part of a link (e.g. Accenture's
  // "Disallow: */careers/jobsearch?"), so the whole link is checked.
  if (!robots.allowed(base.pathname + base.search)) {
    throw new Error(
      base.search && robots.allowed(base.pathname)
        ? "this site's robots.txt doesn't allow reading that link with its filters (the ?… part). Try the same page without them"
        : "this site's robots.txt doesn't allow reading its careers page"
    )
  }

  const done = (jobs, method, linksFound) => {
    cache[cacheKey] = { fetchedAt: new Date(now).toISOString(), jobs, method, linksFound }
    return { jobs, cached: false, method, linksFound }
  }
  // Embedded ads with structured data, plus ads read from their own pages.
  const readFound = async (found, rendered) => {
    const jobs = found.embedded.filter((j) => matchesKeywords(`${j.title} ${j.description.slice(0, 500)}`, keywords))
    const known = new Set(jobs.map((j) => j.url))
    const targets = found.matching
      .filter((u) => !known.has(u))
      .slice(0, MAX_JOB_PAGES)
      .map((url) => ({ url, title: found.titles?.[url] || '' }))
    jobs.push(...(await readAdPages(targets, { preferBrowser: rendered })).flat())
    return jobs
  }
  const finish = async (found, method, rendered) => done(await readFound(found, rendered), method, found.total)
  // A page that runs on a known platform is read through its feed. If that
  // fails (e.g. a wrong guess), the other steps still run.
  let platformError = null
  const usePlatform = async (html) => {
    const platform = readPlatform && !platformError && detectPlatform(html)
    if (!platform) return null
    try {
      return done(await readPlatform(platform), `platform:${platform.ats}`, null)
    } catch (err) {
      platformError = err
      return null
    }
  }
  const hasMatches = (found) => found.matching.length > 0 || found.embedded.length > 0

  // 1 + 2. plain page: known platform, then job links and next pages
  const first = await tryGet(englishFirst(careersUrl), fetchText)
  let fromPages = null
  if (first) {
    const viaPlatform = await usePlatform(first.text)
    if (viaPlatform) return viaPlatform
    fromPages = await linksFromPages(careersUrl, keywords, fetchText, first)
    if (hasMatches(fromPages)) {
      const jobs = await readFound(fromPages, false)
      // Links that only looked like ads (site pages): try the browser view too.
      if (jobs.length || !renderPage) return done(jobs, 'pages', fromPages.total)
    }
  }

  // 3. hidden browser window (JavaScript sites)
  let fromBrowser = null
  let linklessJson = null // JSON jobs whose own ad links weren't found
  if (renderPage) {
    const shown = await tryGet(englishFirst(careersUrl), (u) => renderPage(u, { captureJson: true }))
    if (shown) {
      const viaPlatform = await usePlatform(shown.text)
      if (viaPlatform) return viaPlatform
      const json = bestJsonList(shown.json)
      let fromJson = null
      if (json) {
        const items = await moreJsonPages(json)
        const jobs = await jobsFromJson(items, shown.url, links(shown.text, shown.url), keywords)
        // Jobs that only link back to the list page are a last resort: the
        // page links or the sitemap may still give each ad its own link.
        if (jobs.some((j) => j.url !== shown.url)) return done(jobs, 'browser-json', items.length)
        if (jobs.length) linklessJson = { jobs, total: items.length }
        else fromJson = items.length
      }
      // No usable JSON list: read the job links on the finished page instead.
      fromBrowser = await linksFromPages(careersUrl, keywords, renderPage, shown)
      if (hasMatches(fromBrowser)) return finish(fromBrowser, 'browser', true)
      if (fromJson && !linklessJson) return done([], 'browser-json', fromJson) // jobs, none matching your keywords
    }
  }

  // 4. sitemap, as a last resort (it can't know the filters in your link)
  const fromSitemap = await linksFromSitemap(base, robots, keywords)
  if (fromSitemap.matching.length) return finish({ ...fromSitemap, embedded: [] }, 'sitemap', false)
  if (linklessJson) return done(linklessJson.jobs, 'browser-json', linklessJson.total)

  const total = Math.max(fromPages?.total || 0, fromBrowser?.total || 0, fromSitemap.total)
  if (total) return done([], fromBrowser ? 'browser' : fromPages ? 'pages' : 'sitemap', total) // jobs, none matching your keywords
  if (platformError) throw new Error(`its job platform couldn't be read (${platformError.message})`)
  if (!first && !fromBrowser) throw new Error("couldn't open that page")
  throw new Error(
    renderPage
      ? 'no job links found on that page, its sitemap or in a browser view'
      : 'no job links found on that page or its sitemap (it may load its jobs with JavaScript)'
  )
}
