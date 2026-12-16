import { fetchJson } from './http.js'

// Jooble keys only work on the country site that issued them. Try the Belgian
// site first, then the main one (keys requested on jooble.org itself).
const HOSTS = ['https://be.jooble.org', 'https://jooble.org']
import { stripHtml } from '../text.js'

// Free key (100 requests/day): request a Belgian key at https://be.jooble.org/api/about
export const jooble = {
  id: 'jooble',
  name: 'Jooble',
  needsKey: true,
  cacheHours: 12, // saved per role, see searchPerRole in scan.js
  isConfigured: (keys) => Boolean(keys.joobleKey),

  async search({ role, keys }) {
    const request = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords: role, location: 'Belgium', page: 1, ResultOnPage: 50 })
    }
    let data
    let lastErr
    for (const host of HOSTS) {
      try {
        data = await fetchJson(`${host}/api/${encodeURIComponent(keys.joobleKey.trim())}`, request)
        break
      } catch (err) {
        lastErr = err
        if (![401, 403, 404].includes(err.status)) throw err
      }
    }
    if (!data) {
      throw new Error(`${lastErr.message}. Key rejected: check it is a Belgian key (be.jooble.org) and that you activated it from Jooble's email.`)
    }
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
