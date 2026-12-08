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
    ['https://swordtechnologies.recruitee.com/o/full-stack-developer-47', 'recruitee', 'swordtechnologies']
  ])('%s', (url, ats, slug) => {
    expect(parseCareersUrl(url)).toMatchObject({ ats, slug })
  })

  it('rejects other sites', () => {
    expect(parseCareersUrl('https://www.linkedin.com/jobs/view/123')).toBeNull()
  })

  it('tries the EU host first for EU boards', () => {
    expect(feedUrls(parseCareersUrl('https://jobs.eu.lever.co/acme'))[0]).toBe('https://api.eu.lever.co/v0/postings/acme?mode=json')
  })
})
