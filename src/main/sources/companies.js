import { fetchJson, fetchText } from './http.js'
import { stripHtml, decodeEntities } from '../text.js'
import { xmlBlocks, xmlText } from '../markup.js'
import { parseCareersUrl, feedUrls } from '../../shared/ats.js'
import { readCareersWebsite, mapLimit, linkKeywords } from './webpage.js'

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

async function fetchPlatform(parsed) {
  if (parsed.ats === 'smartrecruiters') return fetchSmartRecruiters(parsed)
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

async function fetchCompany(company, ctx) {
  const parsed = parseCareersUrl(company.url)
  if (!parsed) throw new Error('not a valid link')
  const raw = parsed.ats === 'web' ? (await readCareersWebsite(parsed.url, ctx)).jobs : await fetchPlatform(parsed)
  return raw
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
      salary: ''
    }))
}

export const companies = {
  id: 'companies',
  name: 'Company pages',
  needsKey: false,
  perRole: false,
  isConfigured: () => true,

  async search({ profile, cache = {}, now }) {
    const list = profile.companies || []
    const ctx = { cache: (cache.webpages ||= {}), now, keywords: linkKeywords(profile) }
    const results = await mapLimit(list, 6, (c) => fetchCompany(c, ctx))
    const warnings = []
    const jobs = []
    results.forEach((r, i) => {
      if (r.ok) jobs.push(...r.value)
      else warnings.push(`${list[i].name}: ${r.error?.message || 'failed'}`)
    })
    if (list.length && warnings.length === list.length) throw new Error(`all company pages failed (${warnings[0]})`)
    return { jobs, warnings }
  }
}
