import { fetchJson, fetchText } from './http.js'
import { stripHtml, decodeEntities } from '../text.js'
import { xmlBlocks, xmlText } from '../markup.js'
import { parseCareersUrl, feedUrls, ATS_NAMES } from '../../shared/ats.js'
import { readCareersWebsite, mapLimit, linkKeywords, matchesKeywords, robotsFor } from './webpage.js'

// Pulls jobs straight from company career pages. Known job platforms are read
// through their public feeds (fast, full text); any other site goes through
// the generic page reader in webpage.js.

const toIso = (d) => {
  if (!d) return null
  const date = new Date(typeof d === 'string' ? d.replace(' UTC', 'Z').replace(/^(\d{4}-\d\d-\d\d) /, '$1T') : d)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}
const joinUnique = (parts) => [...new Set(parts.filter(Boolean))].join(', ')

// Each platform: (data, parsed) -> [{ rawId, title, location, remote, description, url, postedAt }]
const MAPPERS = {
  greenhouse: (data) =>
    (data.jobs || []).map((j) => ({
      rawId: j.id,
      title: j.title,
      location: j.location?.name || '',
      description: stripHtml(decodeEntities(j.content || '')),
      url: j.absolute_url,
      postedAt: j.updated_at
    })),

  lever: (data) =>
    (Array.isArray(data) ? data : []).map((j) => ({
      rawId: j.id,
      title: j.text,
      location: joinUnique([j.categories?.location, ...(j.categories?.allLocations || [])]),
      remote: j.workplaceType === 'remote',
      description: [j.descriptionPlain, ...(j.lists || []).map((l) => `${l.text}\n${stripHtml(l.content)}`), j.additionalPlain]
        .filter(Boolean)
        .join('\n\n'),
      url: j.hostedUrl,
      postedAt: toIso(j.createdAt)
    })),

  ashby: (data) =>
    (data.jobs || [])
      .filter((j) => j.isListed !== false)
      .map((j) => ({
        rawId: j.id || j.jobUrl,
        title: j.title,
        location: j.location || '',
        remote: j.workplaceType === 'Remote',
        description: j.descriptionPlain || stripHtml(j.descriptionHtml),
        url: j.jobUrl,
        postedAt: j.publishedAt
      })),

  recruitee: (data) =>
    (data.offers || []).map((j) => ({
      rawId: j.id,
      title: j.title,
      location: j.location || joinUnique([j.city, j.country]),
      remote: Boolean(j.remote),
      description: stripHtml(`${j.description || ''}\n${j.requirements || ''}`),
      url: j.careers_url,
      postedAt: toIso(j.published_at)
    })),

  workable: (data) =>
    (data.jobs || []).map((j) => {
      const loc = j.location || {}
      const remote =
        Boolean(j.telecommuting || loc.telecommuting) ||
        [loc.workplace_type, ...(j.locations || []).map((l) => l.workplace_type)].includes('remote')
      return {
        rawId: j.shortcode || j.id || j.url,
        title: j.title,
        location: loc.location_str || joinUnique([j.city, j.state, j.country]) || joinUnique((j.locations || []).map((l) => joinUnique([l.city, l.country_name || l.country]))),
        remote,
        description: stripHtml(decodeEntities(j.full_description || j.description || '')),
        url: j.url || j.shortlink || j.application_url,
        postedAt: toIso(j.published_on || j.created_at)
      }
    }),

  personio: (xml, { slug, tld }) =>
    xmlBlocks(xml, 'position').map((p) => {
      const id = xmlText(p, 'id')
      const sections = xmlBlocks(p, 'jobDescription').map((d) => `${xmlText(d, 'name')}\n${stripHtml(xmlText(d, 'value'))}`)
      return {
        rawId: id,
        title: xmlText(p, 'name'),
        location: joinUnique([xmlText(p, 'office'), ...xmlBlocks(p, 'additionalOffices').flatMap((a) => xmlBlocks(a, 'office').map((o) => decodeEntities(o).trim()))]),
        remote: /remote/i.test(xmlText(p, 'office')),
        description: sections.join('\n\n'),
        url: `https://${slug}.jobs.personio.${tld || 'de'}/job/${id}`,
        postedAt: toIso(xmlText(p, 'createdAt'))
      }
    }),

  teamtailor: (xml) =>
    xmlBlocks(xml, 'item').map((item) => {
      const locations = xmlBlocks(item, 'tt:location').map((l) => joinUnique([xmlText(l, 'tt:city'), xmlText(l, 'tt:country')]))
      return {
        rawId: xmlText(item, 'guid') || xmlText(item, 'link'),
        title: xmlText(item, 'title'),
        location: locations.join(' / '),
        remote: /fully|remote/i.test(xmlText(item, 'remoteStatus')),
        description: stripHtml(xmlText(item, 'description')),
        url: xmlText(item, 'link'),
        postedAt: toIso(xmlText(item, 'pubDate'))
      }
    })
}

const XML_PLATFORMS = new Set(['personio', 'teamtailor'])

// SmartRecruiters lists postings without their text, so each ad is fetched.
async function fetchSmartRecruiters(parsed) {
  const list = await fetchJson(feedUrls(parsed)[0])
  const postings = (list.content || []).slice(0, 60)
  const details = await mapLimit(postings, 4, (p) =>
    fetchJson(`https://api.smartrecruiters.com/v1/companies/${parsed.slug}/postings/${p.id}`)
  )
  return postings.map((p, i) => {
    const d = details[i].ok ? details[i].value : {}
    const sections = d.jobAd?.sections || {}
    const loc = p.location || {}
    return {
      rawId: p.id,
      title: p.name,
      location: loc.fullLocation || joinUnique([loc.city, loc.region, loc.country]),
      remote: Boolean(loc.remote),
      description: ['jobDescription', 'qualifications', 'additionalInformation', 'companyDescription']
        .map((k) => sections[k] && `${sections[k].title || ''}\n${stripHtml(sections[k].text || '')}`)
        .filter(Boolean)
        .join('\n\n'),
      url: d.postingUrl || `https://jobs.smartrecruiters.com/${parsed.slug}/${p.id}`,
      postedAt: p.releasedDate
    }
  })
}

// Workday has no full job list: its career site asks a JSON search endpoint
// 20 ads at a time, then one more request per ad for the text. We search for
// each of your roles, keep the titles that match your keywords, and only then
// fetch those ads.
const WORKDAY_PAGE = 20
const WORKDAY_MAX_PAGES = 5
const MAX_ADS = 60

async function fetchWorkday(parsed, { keywords = linkKeywords(), searchTerms = [] } = {}) {
  const api = `https://${parsed.host}/wday/cxs/${parsed.tenant}/${parsed.site}`
  const robots = await robotsFor(`https://${parsed.host}`)
  if (!robots.allowed(`/wday/cxs/${parsed.tenant}/${parsed.site}/jobs`)) throw new Error("this site's robots.txt doesn't allow reading its jobs")
  const terms = parsed.search ? [parsed.search] : searchTerms.length ? searchTerms : ['']
  const post = (body) =>
    fetchJson(`${api}/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  const found = new Map()
  for (const searchText of terms) {
    for (let page = 0; page < WORKDAY_MAX_PAGES; page++) {
      const body = { appliedFacets: parsed.facets || {}, limit: WORKDAY_PAGE, offset: page * WORKDAY_PAGE, searchText }
      let data
      try {
        data = await post(body)
      } catch (err) {
        // Filters copied from a link can be stale: retry once without them.
        if (page || !Object.keys(body.appliedFacets).length) throw err
        data = await post({ ...body, appliedFacets: {} })
      }
      const list = data.jobPostings || []
      for (const j of list) if (j.externalPath && !found.has(j.externalPath)) found.set(j.externalPath, j)
      if (list.length < WORKDAY_PAGE || (page + 1) * WORKDAY_PAGE >= (data.total || 0)) break
    }
  }

  const wanted = [...found.values()].filter((j) => matchesKeywords(j.title || '', keywords)).slice(0, MAX_ADS)
  const details = await mapLimit(wanted, 4, (j) => fetchJson(`${api}${j.externalPath}`))
  return wanted.map((j, i) => {
    const info = (details[i].ok && details[i].value.jobPostingInfo) || {}
    return {
      rawId: info.jobReqId || j.externalPath,
      title: info.title || j.title,
      location: joinUnique([info.location || j.locationsText, ...(info.additionalLocations || [])]),
      remote: /remote/i.test(`${info.remoteType || ''} ${j.remoteType || ''}`),
      description: stripHtml(decodeEntities(info.jobDescription || '')),
      url: info.externalUrl || `https://${parsed.host}/${parsed.site}${j.externalPath}`,
      postedAt: toIso(info.startDate)
    }
  })
}

export async function fetchPlatform(parsed, ctx = {}) {
  if (parsed.ats === 'smartrecruiters') return fetchSmartRecruiters(parsed)
  if (parsed.ats === 'workday') return fetchWorkday(parsed, ctx)
  let lastErr
  for (const url of feedUrls(parsed)) {
    try {
      const data = XML_PLATFORMS.has(parsed.ats) ? (await fetchText(url)).text : await fetchJson(url)
      return MAPPERS[parsed.ats](data, parsed)
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr
}

// How a website was read, in words for the scan summary.
const METHOD_LABEL = {
  pages: 'page links',
  browser: 'browser view',
  'browser-json': 'browser, job list data',
  sitemap: 'sitemap'
}
const methodLabel = (m = '') => (m.startsWith('platform:') ? `${ATS_NAMES[m.slice(9)] || m.slice(9)} found on the page` : METHOD_LABEL[m] || m)

async function fetchCompany(company, ctx) {
  const parsed = parseCareersUrl(company.url)
  if (!parsed) throw new Error('not a valid link')
  let raw
  let status
  if (parsed.ats === 'web') {
    const r = await readCareersWebsite(parsed.url, ctx)
    raw = r.jobs
    status = { via: `Website (${methodLabel(r.method)})`, found: r.linksFound ?? null, cached: Boolean(r.cached) }
  } else {
    raw = await fetchPlatform(parsed, ctx)
    status = { via: ATS_NAMES[parsed.ats], found: raw.length, cached: false }
  }
  const jobs = raw
    .filter((j) => j.title && j.url)
    .map((j) => ({
      id: `${parsed.ats}:${parsed.slug}:${j.rawId}`,
      source: 'companies',
      sourceName: company.name,
      title: j.title,
      company: company.name,
      location: j.location || '',
      remote: Boolean(j.remote),
      description: j.description || '',
      url: j.url,
      postedAt: j.postedAt || null,
      salary: '',
      // The ad page couldn't be read: only its title and link are known.
      unread: Boolean(j.unread)
    }))
  return { jobs, status: { ...status, read: jobs.length, unread: jobs.filter((j) => j.unread).length } }
}

// "Junior Front-end Developer" -> "Front-end Developer" (platform search boxes
// work best with the plain job title).
function searchTerms(roles = []) {
  const terms = roles.map((r) => r.replace(/\b(junior|jr\.?|entry[\s-]?level|graduate|medior)\b/gi, '').replace(/\s+/g, ' ').trim())
  return [...new Set(terms.filter(Boolean))]
}

export const companies = {
  id: 'companies',
  name: 'Company pages',
  needsKey: false,
  perRole: false,
  isConfigured: () => true,

  async search({ profile, cache = {}, now }) {
    const list = profile.companies || []
    const ctx = {
      cache: (cache.webpages ||= {}),
      now,
      keywords: linkKeywords(profile),
      searchTerms: searchTerms(profile.roles),
      // A careers page that turns out to run on a known platform is read
      // through that platform's feed instead.
      readPlatform: (parsed) => fetchPlatform(parsed, ctx)
    }
    const results = await mapLimit(list, 6, (c) => fetchCompany(c, ctx))
    const warnings = []
    const jobs = []
    // One line per company for the scan summary: how it was read, how many
    // ads were found and read, or why it failed.
    const report = results.map((r, i) => {
      if (r.ok) {
        jobs.push(...r.value.jobs)
        return { name: list[i].name, ok: true, ...r.value.status }
      }
      const error = r.error?.message || 'failed'
      warnings.push(`${list[i].name}: ${error}`)
      return { name: list[i].name, ok: false, error }
    })
    return { jobs, warnings, report }
  }
}
