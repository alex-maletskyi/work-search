import { fetchJson } from './http.js'
import { stripHtml } from '../text.js'

// Free key: https://developer.adzuna.com/signup
// Note: Adzuna only returns a ~500 character snippet, not the full ad.
export const adzuna = {
  id: 'adzuna',
  name: 'Adzuna',
  needsKey: true,
  isConfigured: (keys) => Boolean(keys.adzunaAppId && keys.adzunaAppKey),

  async search({ role, keys }) {
    const params = new URLSearchParams({
      app_id: keys.adzunaAppId,
      app_key: keys.adzunaAppKey,
      what: role,
      results_per_page: '50',
      max_days_old: '30',
      sort_by: 'date'
    })
    const country = keys.adzunaCountry || 'be'
    const data = await fetchJson(`https://api.adzuna.com/v1/api/jobs/${country}/search/1?${params}`)
    return (data.results || []).map((r) => ({
      id: `adzuna:${r.id}`,
      source: 'adzuna',
      sourceName: 'Adzuna',
      title: stripHtml(r.title),
      company: r.company?.display_name || '',
      location: [...new Set([r.location?.display_name, ...(r.location?.area || []).slice(1).reverse()].filter(Boolean))].join(', '),
      remote: false,
      description: stripHtml(r.description),
      url: r.redirect_url,
      postedAt: r.created,
      salary: r.salary_min ? `€${Math.round(r.salary_min)}${r.salary_max ? `–${Math.round(r.salary_max)}` : ''}${r.salary_is_predicted === '1' ? ' (estimated)' : ''}` : ''
    }))
  }
}
