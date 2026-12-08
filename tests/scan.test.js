import { describe, it, expect, beforeEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createStore, DEFAULT_PROFILE } from '../src/main/store.js'
import { createHandlers } from '../src/main/ipc.js'
import { queryForRole } from '../src/main/scan.js'
import { installFetchMock } from './fixtures.js'

let store, api, calls

beforeEach(() => {
  calls = installFetchMock()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'work-hunt-'))
  store = createStore(dir)
  api = createHandlers(store)
  api['profile:save']({
    ...DEFAULT_PROFILE,
    skills: ['JavaScript', 'React', 'HTML', 'CSS', 'Node.js'],
    keys: { adzunaAppId: 'id', adzunaAppKey: 'key', adzunaCountry: 'be', joobleKey: 'jk' }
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

    expect(lastScan.perSource).toMatchObject({ adzuna: { status: 'ok' }, jooble: { status: 'ok' }, arbeitnow: { status: 'ok' }, remotive: { status: 'ok' } })
    expect(lastScan.stats.language).toBe(2)
    // Adzuna was called once per role, without "junior" in the query.
    expect(calls.filter((c) => c.url.includes('adzuna')).length).toBe(2)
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

  it('skips keyed sources without keys and reports API errors', async () => {
    api['profile:save']({ ...store.get().profile, keys: { adzunaAppId: '', adzunaAppKey: '', joobleKey: 'jk' } })
    globalThis.fetch = async (url) =>
      String(url).includes('jooble') ? new Response('bad key', { status: 403 }) : new Response('{"data":[],"jobs":[]}')
    const { lastScan } = await api['jobs:scan']()
    expect(lastScan.perSource.adzuna.status).toBe('missing-key')
    expect(lastScan.perSource.jooble.status).toBe('error')
    expect(lastScan.errors[0]).toMatch(/Jooble: HTTP 403/)
  })
})

describe('queryForRole', () => {
  it('drops seniority words', () => {
    expect(queryForRole('Junior Front-end Developer')).toBe('Front-end Developer')
  })
})
