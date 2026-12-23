import { describe, it, expect, beforeEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createStore, DEFAULT_PROFILE } from '../src/main/store.js'
import { createHandlers } from '../src/main/ipc.js'
import { queryForRole, processJobs, runScan, cacheForVersion } from '../src/main/scan.js'
import { installFetchMock, testCompanies, englishjobsHtml } from './fixtures.js'
import { setPause, resetRateLimit } from '../src/main/sources/englishjobs.js'

let store, api, calls

beforeEach(() => {
  setPause(0)
  resetRateLimit()
  calls = installFetchMock()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'work-hunt-'))
  store = createStore(dir)
  api = createHandlers(store)
  api['profile:save']({
    ...DEFAULT_PROFILE,
    skills: ['JavaScript', 'React', 'HTML', 'CSS', 'Node.js'],
    companies: testCompanies,
    keys: { joobleKey: 'jk' }
  })
})

describe('scan', () => {
  it('fetches all sources, filters and ranks Brussels first', async () => {
    const { jobs, lastScan } = await api['jobs:scan']()
    const titles = jobs.map((j) => `${j.tier}|${j.title}`)

    // Not English / requires Dutch+French / off-topic / US-only / on-site Munich are gone.
    expect(titles.some((t) => t.includes('ontwikkelaar'))).toBe(false)
    expect(jobs.some((j) => j.company === 'GovTech')).toBe(false)
    expect(jobs.some((j) => j.title === 'Accountant')).toBe(false)
    expect(jobs.some((j) => j.company === 'US Corp')).toBe(false)
    expect(jobs.some((j) => j.company === 'Auto')).toBe(false)

    // Brussels block first, junior ad on top, senior at the bottom of Brussels.
    expect(jobs[0].tier).toBe('brussels')
    const brussels = jobs.filter((j) => j.tier === 'brussels')
    expect(brussels.at(-1).title).toBe('Senior Front-end Engineer')
    const tiers = jobs.map((j) => j.tier)
    expect(tiers).toEqual([...tiers].sort((a, b) => ['brussels', 'belgium', 'remote'].indexOf(a) - ['brussels', 'belgium', 'remote'].indexOf(b)))

    expect(lastScan.perSource).toMatchObject({ companies: { status: 'ok' }, jooble: { status: 'ok' }, arbeitnow: { status: 'ok' }, remotive: { status: 'ok' } })
    expect(lastScan.stats.language).toBe(2)
    // Jooble is called once per role; company pages once per company.
    expect(calls.filter((c) => c.url.includes('jooble')).length).toBe(2)
    expect(calls.filter((c) => /greenhouse|lever/.test(c.url)).length).toBe(6)
    // Greenhouse's entity-encoded HTML is turned into clean text.
    const pixel = jobs.find((j) => j.company === 'Pixel Forge')
    expect(pixel.description).toContain('• You will build user interfaces')
    expect(pixel.description).not.toMatch(/&lt;|<li>/)
    expect(pixel.languageNote).toBeTruthy()
    // Non-dev roles on company pages are dropped.
    expect(jobs.some((j) => j.title === 'Account Executive')).toBe(false)
  })

  it('removes jobs with an exclude word in the title, also right after saving the profile', async () => {
    const before = await api['jobs:scan']()
    expect(before.jobs.some((j) => /senior/i.test(j.title))).toBe(true)

    api['profile:save']({ ...store.get().profile, excludeKeywords: ['Senior'] })
    // No new scan needed: the current results update immediately.
    const now = api['jobs:results']()
    expect(now.jobs.some((j) => /senior/i.test(j.title))).toBe(false)
    // "Graduate Web Developer" mentions a senior team in its text but stays.
    expect(now.jobs.some((j) => j.title === 'Graduate Web Developer')).toBe(true)

    const after = await api['jobs:scan']()
    expect(after.jobs.some((j) => /senior/i.test(j.title))).toBe(false)
    expect(after.lastScan.stats.excluded).toBe(1)
  })

  it('keeps two ads with the same title from the same company site, merges the same ad from two sources', () => {
    const base = { company: 'Odoo', description: 'You will build our apps with JavaScript and React in the team.', postedAt: null }
    const raw = [
      { ...base, id: 'web:odoo:559', source: 'companies', sourceName: 'Odoo', title: 'Full Stack Developer', location: 'Grand-Rosière, Belgium', url: 'https://www.odoo.com/jobs/full-stack-developer-559' },
      { ...base, id: 'web:odoo:698', source: 'companies', sourceName: 'Odoo', title: 'Fullstack Developer', location: 'Hong Kong', url: 'https://www.odoo.com/jobs/fullstack-developer-698', description: base.description + ' Longer text for the Hong Kong one.' },
      { ...base, id: 'jooble:1', source: 'jooble', sourceName: 'Jooble (indeed)', title: 'Full Stack Developer', location: 'Belgium', url: 'https://jooble.org/desc/1', description: 'short' }
    ]
    const { jobs, stats, removed } = processJobs(raw, { ...DEFAULT_PROFILE, skills: ['JavaScript', 'React'] })
    expect(jobs.map((j) => j.id)).toEqual(['web:odoo:559'])
    expect(stats.duplicates).toBe(1)
    expect(removed).toContainEqual(expect.objectContaining({ id: 'jooble:1', reason: 'Duplicate of the Odoo ad' }))
    expect(removed).toContainEqual(expect.objectContaining({ id: 'web:odoo:698', reason: 'Outside Belgium' }))
  })

  it('records why each job was filtered out', async () => {
    const { lastScan } = await api['jobs:scan']()
    const reasons = Object.fromEntries(lastScan.removed.map((r) => [r.title, r.reason]))
    expect(reasons['Frontend ontwikkelaar']).toBe('Not in English')
    expect(reasons['Front-end Developer']).toBe('Needs Dutch, French or German')
    expect(reasons['Accountant']).toMatch(/^Off-topic/)
    // Everything fetched is either shown or explained, except exact repeats
    // (Jooble and englishjobs.be each return the same 3 ads for both role searches).
    expect(lastScan.removed.length + lastScan.stats.kept + 6).toBe(lastScan.stats.fetched)
    expect(lastScan.removed.every((r) => r.reason && r.title && r.url)).toBe(true)
  })

  it('never shows hidden jobs again, even from another source', async () => {
    const { jobs } = await api['jobs:scan']()
    const pixel = jobs.find((j) => j.company === 'Pixel Forge')
    api['status:set']({ id: pixel.id, status: 'hidden', job: pixel })
    const again = await api['jobs:scan']()
    expect(again.jobs.some((j) => j.company === 'Pixel Forge' && /front-end/i.test(j.title))).toBe(false)
    expect(again.lastScan.stats.hidden).toBeGreaterThan(0)
  })

  it('caches Remotive for 6 hours to respect its rate limit', async () => {
    await api['jobs:scan']()
    const second = await api['jobs:scan']()
    expect(calls.filter((c) => c.url.includes('remotive')).length).toBe(1)
    expect(second.lastScan.perSource.remotive.status).toBe('cached')
  })

  it('saves Jooble per role for 12 hours, so only new roles call it', async () => {
    const joobleCalls = () => calls.filter((c) => c.url.includes('jooble.org/api')).length
    const t0 = Date.parse('2026-12-16T10:00:00Z')
    await runScan(store, { now: t0, codeVersion: 'v1' })
    expect(joobleCalls()).toBe(2) // 2 roles

    const again = await runScan(store, { now: t0 + 36e5, codeVersion: 'v1' })
    expect(joobleCalls()).toBe(2)
    expect(again.lastScan.perSource.jooble).toMatchObject({ status: 'cached', count: 6 })

    api['profile:save']({ ...store.get().profile, roles: [...store.get().profile.roles, 'QA Tester'] })
    const added = await runScan(store, { now: t0 + 2 * 36e5, codeVersion: 'v1' })
    expect(joobleCalls()).toBe(3) // only the new role
    expect(added.lastScan.perSource.jooble.status).toBe('ok')

    await runScan(store, { now: t0 + 15 * 36e5, codeVersion: 'v1' })
    expect(joobleCalls()).toBe(6) // all 3 expired
  })

  it('does not save a Jooble role that failed', async () => {
    const base = globalThis.fetch
    globalThis.fetch = async (url, opts) =>
      String(url).includes('jooble') ? new Response('down', { status: 500 }) : base(url, opts)
    const failed = await api['jobs:scan']()
    expect(failed.lastScan.perSource.jooble.status).toBe('error')
    globalThis.fetch = base
    const next = await api['jobs:scan']()
    expect(next.lastScan.perSource.jooble.status).toBe('ok')
  })

  it('keeps the englishjobs.be roles it could read when the site rate-limits', async () => {
    const base = globalThis.fetch
    let limited = true
    globalThis.fetch = async (url, opts) => {
      const u = String(url)
      if (limited && u.includes('englishjobs.be/jobs/full-stack-developer')) {
        return new Response('Too many requests', { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '0' } })
      }
      return base(url, opts)
    }
    const first = await api['jobs:scan']()
    expect(first.lastScan.perSource.englishjobs.status).toBe('ok')
    expect(first.lastScan.perSource.englishjobs.count).toBeGreaterThan(0)
    expect(first.lastScan.errors).toContainEqual(expect.stringMatching(/englishjobs\.be: 1 of 2 roles read \(the site asked the app to slow down\)/))
    expect(Object.keys(store.get().sourceCache.englishjobs)).toEqual(['Front-end Developer'])

    limited = false
    resetRateLimit()
    const before = calls.length
    await api['jobs:scan']()
    const asked = calls.slice(before).filter((c) => c.url.includes('englishjobs.be/jobs/')).map((c) => c.url)
    expect(asked).toEqual(['https://englishjobs.be/jobs/full-stack-developer']) // only the missing role
  })

  it('drops saved results when the app code changes', async () => {
    await runScan(store, { codeVersion: 'v1' })
    const same = await runScan(store, { codeVersion: 'v1' })
    expect(same.lastScan.perSource.remotive.status).toBe('cached')
    const updated = await runScan(store, { codeVersion: 'v2' })
    expect(updated.lastScan.perSource.remotive.status).toBe('ok')
    expect(calls.filter((c) => c.url.includes('remotive')).length).toBe(2)
    expect(store.get().sourceCache.codeVersion).toBe('v2')
  })

  it('marks jobs new only on first sighting and keeps tracker entries', async () => {
    const first = await api['jobs:scan']()
    expect(first.jobs.every((j) => j.isNew)).toBe(true)
    const job = first.jobs[0]
    api['status:set']({ id: job.id, status: 'applied', job })
    const second = await api['jobs:scan']()
    expect(second.jobs.some((j) => j.isNew)).toBe(false)
    expect(second.jobs.find((j) => j.id === job.id).status).toBe('applied')
    expect(api['tracker:list']()[0]).toMatchObject({ status: 'applied', job: { title: job.title } })
  })

  it('skips Jooble without a key and reports API errors', async () => {
    api['profile:save']({ ...store.get().profile, keys: { joobleKey: '' } })
    const { lastScan } = await api['jobs:scan']()
    expect(lastScan.perSource.jooble.status).toBe('missing-key')

    api['profile:save']({ ...store.get().profile, keys: { joobleKey: 'jk' } })
    globalThis.fetch = async (url) =>
      String(url).includes('jooble') ? new Response('bad key', { status: 403 }) : new Response('{"data":[],"jobs":[]}')
    const second = await api['jobs:scan']()
    expect(second.lastScan.perSource.jooble.status).toBe('error')
    expect(second.lastScan.errors).toContainEqual(expect.stringMatching(/Jooble: HTTP 403/))
  })

  it('tries be.jooble.org first, then jooble.org', async () => {
    const base = globalThis.fetch
    const hosts = []
    globalThis.fetch = async (url, opts) => {
      const u = String(url)
      if (u.includes('jooble')) {
        hosts.push(new URL(u).host)
        if (u.startsWith('https://be.jooble.org')) return new Response('<!DOCTYPE html><html><head><title>Error 403</title></head></html>', { status: 403, statusText: 'Forbidden' })
      }
      return base(url, opts)
    }
    const { lastScan } = await api['jobs:scan']()
    // One search per role (2 roles): each tries the Belgian host, then falls back.
    expect(hosts.sort()).toEqual(['be.jooble.org', 'be.jooble.org', 'jooble.org', 'jooble.org'])
    expect(lastScan.perSource.jooble.status).toBe('ok')
  })

  it('shows a short error, not an HTML page, when the key is rejected everywhere', async () => {
    globalThis.fetch = async (url) =>
      String(url).includes('jooble')
        ? new Response('<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Error 403</title><meta name="robots"></head><body>…</body></html>', { status: 403, statusText: 'Forbidden' })
        : new Response('{"data":[],"jobs":[]}')
    const { lastScan } = await api['jobs:scan']()
    const msg = lastScan.errors.find((e) => e.startsWith('Jooble'))
    expect(msg).toMatch(/^Jooble: HTTP 403 Forbidden\. Key rejected/)
    expect(msg).not.toMatch(/DOCTYPE|<html/)
  })

  it('keeps scanning when one company page is broken', async () => {
    api['profile:save']({ ...store.get().profile, companies: [...testCompanies, { name: 'Gone', url: 'https://jobs.lever.co/gone-co' }] })
    const { jobs, lastScan } = await api['jobs:scan']()
    expect(lastScan.perSource.companies.status).toBe('ok')
    expect(lastScan.errors).toContainEqual(expect.stringMatching(/^Gone: HTTP 404/))
    expect(jobs.some((j) => j.company === 'Pixel Forge')).toBe(true)
    // The EU Lever host was tried after the US one failed.
    expect(calls.some((c) => c.url.startsWith('https://api.eu.lever.co/v0/postings/gone-co'))).toBe(true)
  })
})

describe('cacheForVersion', () => {
  it('keeps the cache only for the same code', () => {
    const saved = { codeVersion: 'a', remotive: { jobs: [] }, webpages: { x: {} } }
    expect(cacheForVersion(saved, 'a')).toEqual(saved)
    expect(cacheForVersion(saved, 'b')).toEqual({ codeVersion: 'b' })
    expect(cacheForVersion(undefined, 'b')).toEqual({ codeVersion: 'b' })
  })
})

describe('queryForRole', () => {
  it('drops seniority words', () => {
    expect(queryForRole('Junior Front-end Developer')).toBe('Front-end Developer')
  })
})
