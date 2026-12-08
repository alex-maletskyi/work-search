import { describe, it, expect } from 'vitest'
import { parseCareersUrl, feedUrls } from '../src/shared/ats.js'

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
