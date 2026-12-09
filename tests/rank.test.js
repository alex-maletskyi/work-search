import { describe, it, expect } from 'vitest'
import { scoreJob, locationTier, matchesRole, compareJobs } from '../src/main/rank.js'

const profile = {
  skills: ['JavaScript', 'React', 'HTML', 'CSS', 'Node.js'],
  roles: ['Front-end Developer', 'Full-stack Developer'],
  experience: 'none',
  excludeKeywords: ['PHP']
}

describe('locationTier', () => {
  it('orders Brussels > Belgium > remote', () => {
    expect(locationTier({ location: 'Ixelles, Brussels' })).toBe('brussels')
    expect(locationTier({ location: 'Gent, Oost-Vlaanderen' })).toBe('belgium')
    expect(locationTier({ location: 'Berlin', remote: true })).toBe('remote')
    expect(locationTier({ location: 'Paris' })).toBe('other')
  })
})

describe('locationTier in other languages', () => {
  it.each([
    ['1367 Grand-Rosière, Belgien', 'belgium'],
    ['Rue des Bourlottes 9, 1367 Grand-Rosière (Farm 2)', 'belgium'],
    ['Brüssel, Belgien', 'brussels'],
    ['Bruselas, Bélgica', 'brussels'],
    ['Lüttich', 'belgium'],
    ['Louvain-la-Neuve, BE', 'belgium'],
    ['Grand-Rosière, BE', 'belgium'],
    ['Antwerpen (BEL)', 'belgium'],
    ['Berlin, DE', 'other'],
    ['Hong Kong', 'other']
  ])('%s -> %s', (location, tier) => {
    expect(locationTier({ location })).toBe(tier)
  })

  it('does not read "BE" in ad text as Belgium', () => {
    expect(locationTier({ location: '', description: 'BE PART OF OUR TEAM in Paris' })).toBe('other')
  })
})

describe('matchesRole', () => {
  it('handles spelling variants', () => {
    expect(matchesRole({ title: 'Junior Frontend Engineer' }, profile.roles)).toBe(true)
    expect(matchesRole({ title: 'Full Stack Developer (m/f/x)' }, profile.roles)).toBe(true)
    expect(matchesRole({ title: 'Sales Manager' }, profile.roles)).toBe(false)
  })
})

describe('scoreJob', () => {
  it('rewards junior roles with matching skills', () => {
    const r = scoreJob(
      { title: 'Junior Front-end Developer', description: 'React, JavaScript, HTML and CSS. Great for graduates.', location: 'Brussels' },
      profile
    )
    expect(r.matchedSkills).toEqual(['JavaScript', 'React', 'HTML', 'CSS'])
    expect(r.score).toBeGreaterThanOrEqual(80)
  })

  it('penalises senior roles and 5+ years', () => {
    const r = scoreJob(
      { title: 'Senior Front-end Developer', description: 'React and JavaScript. 5+ years of experience required.', location: 'Brussels' },
      profile
    )
    expect(r.score).toBeLessThan(30)
  })

  it('matches React.js and Node as the same skill', () => {
    const r = scoreJob({ title: 'Dev', description: 'We use ReactJS and NodeJS', location: '' }, profile)
    expect(r.matchedSkills).toContain('React')
    expect(r.matchedSkills).toContain('Node.js')
  })

  it('does not match Java inside JavaScript', () => {
    const r = scoreJob({ title: 'Dev', description: 'JavaScript only', location: '' }, { ...profile, skills: ['Java'] })
    expect(r.matchedSkills).toEqual([])
  })

  it('excludes a job when an exclude word is in the title', () => {
    const r = scoreJob({ title: 'Senior React Developer', description: 'React', location: 'Brussels' }, { ...profile, excludeKeywords: ['senior'] })
    expect(r.excludedBy).toBe('senior')
  })

  it('only lowers the score when an exclude word is just in the ad text', () => {
    const base = scoreJob({ title: 'Junior Web Developer', description: 'JavaScript and React. Learn from our senior team.', location: 'Brussels' }, { ...profile, excludeKeywords: [] })
    const r = scoreJob({ title: 'Junior Web Developer', description: 'JavaScript and React. Learn from our senior team.', location: 'Brussels' }, { ...profile, excludeKeywords: ['Senior'] })
    expect(r.excludedBy).toBeNull()
    expect(r.score).toBe(base.score - 40)
    expect(r.reasons).toContain('Mentions "Senior"')
  })
})

describe('compareJobs', () => {
  it('sorts by location tier before score', () => {
    const jobs = [
      { tier: 'remote', score: 95 },
      { tier: 'brussels', score: 40 },
      { tier: 'belgium', score: 90 },
      { tier: 'brussels', score: 80 }
    ].sort(compareJobs)
    expect(jobs.map((j) => `${j.tier}:${j.score}`)).toEqual(['brussels:80', 'brussels:40', 'belgium:90', 'remote:95'])
  })
})
