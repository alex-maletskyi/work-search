import { describe, it, expect, beforeEach } from 'vitest'
import { englishjobs, parseList, resultCount, listDate, searchUrl, setPause, resetRateLimit, RateLimited } from '../src/main/sources/englishjobs.js'
import { retryAfterSeconds } from '../src/main/sources/http.js'
import { clearRobotsCache } from '../src/main/sources/webpage.js'
import { englishjobsHtml, englishjobsPage } from './fixtures.js'

const NOW = Date.parse('2026-12-16T12:00:00Z')

describe('englishjobs.be', () => {
  beforeEach(() => {
    clearRobotsCache()
    setPause(0)
    resetRateLimit()
  })

  it('builds one search URL per role', () => {
    expect(searchUrl('Front-end Developer')).toBe('https://englishjobs.be/jobs/front-end-developer')
    expect(searchUrl('Node.js', 2)).toBe('https://englishjobs.be/jobs/node.js?page=2')
    expect(searchUrl('C#')).toBe('https://englishjobs.be/jobs/c%23')
  })

  it('reads title, company, location, date, tags and preview from the list', () => {
    const [first, second] = parseList(englishjobsHtml, NOW)
    expect(first).toMatchObject({
      id: 'englishjobs:aa11bb22cc33dd44',
      source: 'englishjobs',
      title: 'Junior Front-end Developer',
      company: 'Byte & Co',
      location: 'Brussels',
      remote: false,
      postedAt: '2026-12-10T00:00:00.000Z',
      url: 'https://englishjobs.be/clickout/aa11bb22cc33dd44?ql=q&sig=abc&e=tok&p=1&pg=1'
    })
    expect(first.description).toBe('Build React interfaces with JavaScript, HTML and CSS in an English-speaking team.\n\nTags: no experience')
    expect(second).toMatchObject({ company: 'Remote Labs', location: 'Belgium', remote: true })
  })

  it('reads the number of matches, or null when the site shows other jobs instead', () => {
    expect(resultCount(englishjobsHtml)).toBe(3)
    expect(resultCount(englishjobsPage(null, []))).toBe(null)
    expect(resultCount(englishjobsPage('1.159', []))).toBe(1159)
  })

  it('gives dates without a year the latest past year', () => {
    expect(listDate('December 10', NOW)).toBe('2026-12-10T00:00:00.000Z')
    expect(listDate('December 28', NOW)).toBe('2025-12-28T00:00:00.000Z')
    expect(listDate('yesterday', NOW)).toBe(null)
  })

  it('reads up to 3 pages and ignores pages with no match', async () => {
    const urls = []
    globalThis.fetch = async (url) => {
      const u = String(url)
      urls.push(u)
      if (u.endsWith('/robots.txt')) return new Response('User-agent: *\nDisallow: /clickout/*')
      if (u.includes('/jobs/odoo')) return new Response(englishjobsPage(null, []))
      return new Response(englishjobsPage(95, []).replace('</div></body>', '') + englishjobsHtml.split('<div id="results"')[1])
    }
    expect(await englishjobs.search({ role: 'Odoo' })).toEqual([])
    const jobs = await englishjobs.search({ role: 'Developer' })
    expect(jobs).toHaveLength(3) // same 3 ads on every page, kept once
    expect(urls.filter((u) => u.includes('/jobs/developer'))).toEqual([
      'https://englishjobs.be/jobs/developer',
      'https://englishjobs.be/jobs/developer?page=2',
      'https://englishjobs.be/jobs/developer?page=3'
    ])
  })

  it('stops when robots.txt blocks the search pages', async () => {
    globalThis.fetch = async (url) =>
      String(url).endsWith('/robots.txt') ? new Response('User-agent: *\nDisallow: /jobs/') : new Response(englishjobsHtml)
    await expect(englishjobs.search({ role: 'Developer' })).rejects.toThrow(/robots\.txt/)
  })

  it('sends one request at a time', async () => {
    let open = 0
    let most = 0
    globalThis.fetch = async (url) => {
      if (String(url).endsWith('/robots.txt')) return new Response('')
      most = Math.max(most, ++open)
      await new Promise((r) => setTimeout(r, 5))
      open--
      return new Response(englishjobsPage(95, []).replace('</div></body>', '') + englishjobsHtml.split('<div id="results"')[1])
    }
    await Promise.all(['Developer', 'Tester', 'Designer'].map((role) => englishjobs.search({ role })))
    expect(most).toBe(1)
  })

  it('stops asking after a 429 until the time the site gives', async () => {
    const urls = []
    globalThis.fetch = async (url) => {
      const u = String(url)
      if (u.endsWith('/robots.txt')) return new Response('')
      urls.push(u)
      return new Response('Too many requests', { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '120' } })
    }
    const err = await englishjobs.search({ role: 'Developer' }).catch((e) => e)
    expect(err).toBeInstanceOf(RateLimited)
    expect(err.until - Date.now()).toBeGreaterThan(110e3)
    await expect(englishjobs.search({ role: 'Tester' })).rejects.toBeInstanceOf(RateLimited)
    expect(urls).toHaveLength(1) // the second search didn't reach the site
  })

  it('marks a role partial when page 2 or 3 is refused', async () => {
    globalThis.fetch = async (url) => {
      const u = String(url)
      if (u.endsWith('/robots.txt')) return new Response('')
      if (u.includes('page=3')) return new Response('busy', { status: 503 })
      return new Response(englishjobsPage(95, []).replace('</div></body>', '') + englishjobsHtml.split('<div id="results"')[1])
    }
    const result = await englishjobs.search({ role: 'Developer' })
    expect(result.partial).toBe(true)
    expect(result.jobs).toHaveLength(3)
  })

  it('reads Retry-After as seconds or a date', () => {
    const now = Date.parse('2026-12-23T14:00:00Z')
    expect(retryAfterSeconds('120', now)).toBe(120)
    expect(retryAfterSeconds('Wed, 23 Dec 2026 14:05:00 GMT', now)).toBe(300)
    expect(retryAfterSeconds('', now)).toBe(null)
  })
})
