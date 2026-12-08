import { fetchJson } from './http.js'
import { stripHtml } from '../text.js'

// Free key (100 requests/day): request a Belgian key at https://be.jooble.org/api/about
export const jooble = {
  id: 'jooble',
  name: 'Jooble',
  needsKey: true,
  isConfigured: (keys) => Boolean(keys.joobleKey),

  async search({ role, keys }) {
    const data = await fetchJson(`https://jooble.org/api/${encodeURIComponent(keys.joobleKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords: role, location: 'Belgium', page: 1, ResultOnPage: 50 })
    })
    return (data.jobs || []).map((r) => ({
      id: `jooble:${r.id}`,
      source: 'jooble',
      sourceName: r.source ? `Jooble (${r.source})` : 'Jooble',
      title: stripHtml(r.title),
      company: r.company || '',
      location: r.location || '',
      remote: /remote/i.test(r.type || ''),
      description: stripHtml(r.snippet),
      url: r.link,
      postedAt: r.updated,
      salary: r.salary || ''
    }))
  }
}
