import { fetchJson } from './http.js'
import { stripHtml } from '../text.js'

// No key needed. Mostly Germany/EU; we keep Belgian and remote roles only.
// Not role-specific, so results are shared across all roles in one scan.
export const arbeitnow = {
  id: 'arbeitnow',
  name: 'Arbeitnow',
  needsKey: false,
  perRole: false,
  isConfigured: () => true,

  async search() {
    const pages = await Promise.all(
      [1, 2, 3].map((p) =>
        fetchJson(`https://www.arbeitnow.com/api/job-board-api?page=${p}`).catch(() => ({ data: [] }))
      )
    )
    return pages
      .flatMap((d) => d.data || [])
      .filter((r) => r.remote || /belgi|brussel|bruxelles/i.test(r.location || ''))
      .map((r) => ({
        id: `arbeitnow:${r.slug}`,
        source: 'arbeitnow',
        sourceName: 'Arbeitnow',
        title: r.title,
        company: r.company_name || '',
        location: r.location || '',
        remote: Boolean(r.remote),
        description: stripHtml(r.description),
        url: r.url,
        postedAt: r.created_at ? new Date(r.created_at * 1000).toISOString() : null,
        salary: ''
      }))
  }
}
