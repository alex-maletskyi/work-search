import { describe, it, expect } from 'vitest'
import { parseCareersUrl, feedUrls, detectPlatform } from '../src/shared/ats.js'

describe('parseCareersUrl', () => {
  it.each([
    ['https://job-boards.greenhouse.io/collibra', 'greenhouse', 'collibra'],
    ['https://boards.greenhouse.io/showpad/jobs/6570091', 'greenhouse', 'showpad'],
    ['https://job-boards.eu.greenhouse.io/acme/jobs/1', 'greenhouse', 'acme'],
    ['https://jobs.lever.co/Qover/00ba66c3-b0e5/apply', 'lever', 'Qover'],
    ['https://jobs.eu.lever.co/acme', 'lever', 'acme'],
    ['https://jobs.ashbyhq.com/aikido', 'ashby', 'aikido'],
    ['https://swordtechnologies.recruitee.com/o/full-stack-developer-47', 'recruitee', 'swordtechnologies'],
    ['https://apply.workable.com/acme/j/ABC123/', 'workable', 'acme'],
    ['https://jobs.smartrecruiters.com/AcmeBE/744000119590493-dev', 'smartrecruiters', 'AcmeBE'],
    ['https://careers.smartrecruiters.com/AcmeBE', 'smartrecruiters', 'AcmeBE'],
    ['https://acme.jobs.personio.de/job/123', 'personio', 'acme'],
    ['https://acme.teamtailor.com/jobs', 'teamtailor', 'acme'],
    ['https://acme.wd3.myworkdayjobs.com/en-US/External', 'workday', 'acme/External'],
    ['https://acme.wd103.myworkdayjobs.com/Careers/job/Brussels/Dev_R1', 'workday', 'acme/Careers'],
    ['https://www.odoo.com/jobs', 'web', 'odoo.com']
  ])('%s', (url, ats, slug) => {
    expect(parseCareersUrl(url)).toMatchObject({ ats, slug })
  })

  it('refuses job boards that forbid automated reading, and non-links', () => {
    expect(parseCareersUrl('https://www.linkedin.com/jobs/view/123')).toBeNull()
    expect(parseCareersUrl('https://be.indeed.com/jobs?q=react')).toBeNull()
    expect(parseCareersUrl('odoo jobs')).toBeNull()
  })

  it('uses .com first for Personio .com accounts', () => {
    expect(feedUrls(parseCareersUrl('https://acme.jobs.personio.com'))[0]).toBe('https://acme.jobs.personio.com/xml?language=en')
  })

  it('tries the EU host first for EU boards', () => {
    expect(feedUrls(parseCareersUrl('https://jobs.eu.lever.co/acme'))[0]).toBe('https://api.eu.lever.co/v0/postings/acme?mode=json')
  })
})

describe('Workday links', () => {
  it('keeps the filters of the link as Workday facets', () => {
    const p = parseCareersUrl('https://acme.wd3.myworkdayjobs.com/en-US/External?locationCountry=a1&locationCountry=b2&jobFamilyGroup=c3&q=react')
    expect(p).toMatchObject({ host: 'acme.wd3.myworkdayjobs.com', tenant: 'acme', site: 'External', search: 'react' })
    expect(p.facets).toEqual({ locationCountry: ['a1', 'b2'], jobFamilyGroup: ['c3'] })
  })
})

describe('detectPlatform', () => {
  it('finds a job platform behind a company careers page', () => {
    expect(detectPlatform('<script src="https://boards.greenhouse.io/embed/job_board/js?for=acmebe"></script>')).toMatchObject({ ats: 'greenhouse', slug: 'acmebe' })
    expect(detectPlatform('<iframe src="https://jobs.lever.co/acme?embed=1"></iframe>')).toMatchObject({ ats: 'lever', slug: 'acme' })
    const workday = '<a href="https://acme.wd3.myworkdayjobs.com/External/job/Brussels/Dev_R1">Apply</a><a href="https://acme.wd3.myworkdayjobs.com/External/job/Ghent/QA_R2">Apply</a>'
    expect(detectPlatform(workday)).toMatchObject({ ats: 'workday', tenant: 'acme', site: 'External' })
    // JSON-escaped links inside scripts
    expect(detectPlatform('<script>{"url":"https:\\/\\/jobs.ashbyhq.com\\/aikido"}</script>')).toMatchObject({ ats: 'ashby', slug: 'aikido' })
  })

  it('returns null for an ordinary site, and ignores blocked job boards', () => {
    expect(detectPlatform('<a href="https://www.odoo.com/jobs/dev">Dev</a><a href="https://www.linkedin.com/company/odoo">in</a>')).toBeNull()
  })
})
