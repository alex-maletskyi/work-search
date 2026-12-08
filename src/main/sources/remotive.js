import { fetchJson } from './http.js'
import { stripHtml } from '../text.js'

// No key needed. Remotive asks for max ~4 requests/day, so the scan caches
// this source for 6 hours (see scan.js). Listings are delayed 24h by Remotive.
const ALLOWED_REGIONS = /(worldwide|anywhere|europe|\beu\b|emea|belgium|benelux|cet|cest|gmt\+?1|utc\+?1|global)/i

export const remotive = {
  id: 'remotive',
  name: 'Remotive',
  needsKey: false,
  perRole: false,
  cacheHours: 6,
  isConfigured: () => true,

  async search() {
    const data = await fetchJson('https://remotive.com/api/remote-jobs?category=software-dev')
    return (data.jobs || [])
      .filter((r) => !r.candidate_required_location || ALLOWED_REGIONS.test(r.candidate_required_location))
      .map((r) => ({
        id: `remotive:${r.id}`,
        source: 'remotive',
        sourceName: 'Remotive',
        title: r.title,
        company: r.company_name || '',
        location: `Remote (${r.candidate_required_location || 'Worldwide'})`,
        remote: true,
        description: stripHtml(r.description),
        url: r.url,
        postedAt: r.publication_date,
        salary: r.salary || ''
      }))
  }
}
