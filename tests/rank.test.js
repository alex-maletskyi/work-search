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

  it('applies exclude keywords', () => {
    const r = scoreJob({ title: 'Junior Web Developer', description: 'PHP and Laravel', location: 'Brussels' }, profile)
    expect(r.reasons).toContain('Contains "PHP"')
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
