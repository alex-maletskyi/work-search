import { fetchJson } from './http.js'
import { stripHtml, decodeEntities } from '../text.js'
import { parseCareersUrl, feedUrls } from '../../shared/ats.js'

// Pulls jobs straight from company career pages via their job platform's
// public feed. No key, no rate limit worth worrying about, full ad text.

const toIso = (d) => (d ? new Date(d).toISOString() : null)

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
      location: [j.categories?.location, ...(j.categories?.allLocations || [])].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', '),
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
      location: j.location || [j.city, j.country].filter(Boolean).join(', '),
      remote: Boolean(j.remote),
      description: stripHtml(`${j.description || ''}\n${j.requirements || ''}`),
      url: j.careers_url,
      postedAt: j.published_at ? toIso(j.published_at.replace(' UTC', 'Z').replace(' ', 'T')) : null
    }))
}

async function fetchCompany(company) {
  const parsed = parseCareersUrl(company.url)
  if (!parsed) throw new Error('unrecognised careers URL')
  let lastErr
  for (const url of feedUrls(parsed)) {
    try {
      const data = await fetchJson(url)
      return MAPPERS[parsed.ats](data).map((j) => ({
        id: `${parsed.ats}:${parsed.slug}:${j.rawId}`,
        source: 'companies',
        sourceName: company.name,
        title: j.title,
        company: company.name,
        location: j.location,
        remote: Boolean(j.remote),
        description: j.description || '',
        url: j.url,
        postedAt: j.postedAt,
        salary: ''
      }))
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr
}

export const companies = {
  id: 'companies',
  name: 'Company pages',
  needsKey: false,
  perRole: false,
  isConfigured: () => true,

  async search({ profile }) {
    const list = profile.companies || []
    const results = await Promise.allSettled(list.map(fetchCompany))
    const warnings = []
    const jobs = []
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') jobs.push(...r.value)
      else warnings.push(`${list[i].name}: ${r.reason?.message || 'failed'}`)
    })
    if (list.length && warnings.length === list.length) throw new Error(`all company pages failed (${warnings[0]})`)
    return { jobs, warnings }
  }
}
