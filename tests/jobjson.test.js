import { describe, it, expect } from 'vitest'
import { findJobList, mapJobItem, linkForItem, linkTemplate, pagingPlan, replayHeaders } from '../src/main/jobjson.js'

describe('findJobList', () => {
  it('finds the job array in a typical search response, with its total', () => {
    const data = {
      menu: [{ title: 'Home', url: '/' }, { title: 'About', url: '/about' }],
      results: {
        total: 31,
        data: [
          { id: '609570', title: 'Junior Finance SAP Consultant', location: 'Diegem', url: '/be-en/jobs/609570-en_GB+sap_btp', experience_level: 'Students/Graduates' },
          { id: '609571', title: 'Junior Front-end Developer', location: 'Diegem', url: '/be-en/jobs/609571-en_GB+frontend' }
        ]
      }
    }
    const list = findJobList(data)
    expect(list.items).toHaveLength(2)
    expect(list.total).toBe(31)
  })

  it('reads Elasticsearch-style hits', () => {
    const data = { hits: { total: { value: 2 }, hits: [{ _source: { jobTitle: 'React Developer', city: 'Brussels', postedDate: '2026-12-01' } }, { _source: { jobTitle: 'QA Engineer', city: 'Ghent', postedDate: '2026-12-02' } }] } }
    const list = findJobList(data)
    expect(list.items.map((i) => i.jobTitle)).toEqual(['React Developer', 'QA Engineer'])
    expect(list.total).toBe(2)
  })

  it('ignores lists that are not job ads (menus, countries, filters)', () => {
    expect(findJobList({ items: [{ title: 'Home', url: '/' }, { title: 'Contact', url: '/contact' }] })).toBeNull()
    expect(findJobList({ countries: [{ name: 'Belgium' }, { name: 'France' }] })).toBeNull()
  })
})

describe('mapJobItem', () => {
  it('maps common field names and nested locations', () => {
    const job = mapJobItem(
      { jobId: 7, jobTitle: 'Web Developer', locations: [{ city: 'Brussels', country: 'Belgium' }, { name: 'Remote' }], jobUrl: '/jobs/7', datePosted: '2026-12-01', description: '<p>Build with <b>React</b>.</p>' },
      'https://www.acme.example/careers?x=1'
    )
    expect(job).toMatchObject({ title: 'Web Developer', location: 'Brussels, Belgium / Remote', url: 'https://www.acme.example/jobs/7', description: 'Build with React.', postedAt: '2026-12-01T00:00:00.000Z' })
  })

  it('finds a link tucked inside another field, and page links by their heading', () => {
    const job = mapJobItem({ uid: 'x1', name: 'React Developer', city: 'Brussels', seo: { url: '/en/vacancy/react-developer-blt1_en' } }, 'https://careers.ep.example/en/vacancies')
    expect(job.url).toBe('https://careers.ep.example/en/vacancy/react-developer-blt1_en')
    const bare = mapJobItem({ uid: 'x2', name: 'Senior Data Engineer', city: 'Ghent', date: '2026-12-01' }, 'https://careers.ep.example/')
    const pageLinks = [{ url: new URL('https://careers.ep.example/en/vacancy/senior-data-engineer-blt2_en'), text: 'Senior Data Engineer Ghent Hybrid', heading: 'Senior Data Engineer' }]
    expect(linkForItem(bare, pageLinks)).toBe('https://careers.ep.example/en/vacancy/senior-data-engineer-blt2_en')
  })

  it('finds the ad link on the page when the item only has an id', () => {
    const job = mapJobItem({ id: '609570', title: 'Junior Front-end Developer', city: 'Diegem' }, 'https://www.acme.example/')
    expect(job.url).toBe('')
    const pageLinks = [
      { url: new URL('https://www.acme.example/be-en/jobs/609570-en_GB+frontend'), text: 'Junior Front-end Developer Diegem' },
      { url: new URL('https://www.acme.example/about'), text: 'About' }
    ]
    expect(linkForItem(job, pageLinks)).toBe('https://www.acme.example/be-en/jobs/609570-en_GB+frontend')
  })
})

describe('linkTemplate', () => {
  const links = (...paths) => paths.map((p) => ({ url: new URL(p, 'https://www.acme.example'), text: '' }))
  it('learns how ad links are built from the id, for ads on later pages', () => {
    const jobs = [{ id: '609570', title: 'Junior Finance SAP Consultant' }, { id: '609571', title: 'Junior Front-end Developer' }]
    expect(linkTemplate(jobs, links('/be-en/jobs/609570-en_GB', '/be-en/jobs/609571-en_GB'))).toBe('https://www.acme.example/be-en/jobs/{id}-en_GB')
  })
  it('gives up when the link also holds the title', () => {
    const jobs = [{ id: '609570', title: 'Junior Finance SAP Consultant' }]
    expect(linkTemplate(jobs, links('/jobs/609570-junior-finance-sap-consultant'))).toBeNull()
  })
})

describe('pagingPlan', () => {
  it('pages through the query string, keeping the other filters', () => {
    const next = pagingPlan({ url: 'https://api.acme.example/jobs?page=1&size=11&location=Diegem', method: 'GET' }, 11)
    expect(next(1).url).toBe('https://api.acme.example/jobs?page=2&size=11&location=Diegem')
    expect(next(2).url).toBe('https://api.acme.example/jobs?page=3&size=11&location=Diegem')
  })

  it('pages through an offset in a JSON body', () => {
    const req = { url: 'https://acme.example/search', method: 'POST', headers: { 'Content-Type': 'application/json' }, postData: JSON.stringify({ limit: 20, offset: 0, searchText: 'react', appliedFacets: {} }) }
    const next = pagingPlan(req, 20)
    expect(JSON.parse(next(2).postData)).toEqual({ limit: 20, offset: 40, searchText: 'react', appliedFacets: {} })
  })

  it('pages through GraphQL variables and form bodies', () => {
    const gql = pagingPlan({ url: 'https://acme.example/graphql', method: 'POST', postData: JSON.stringify({ query: 'q', variables: { page: '0', country: 'BE' } }) }, 10)
    expect(JSON.parse(gql(1).postData).variables).toEqual({ page: '1', country: 'BE' })
    const form = pagingPlan({ url: 'https://acme.example/ajax', method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, postData: 'action=jobs&paged=1' }, 10)
    expect(form(1).postData).toBe('action=jobs&paged=2')
  })

  it('returns null when the request has no paging field', () => {
    expect(pagingPlan({ url: 'https://acme.example/jobs.json', method: 'GET' }, 50)).toBeNull()
  })
})

describe('replayHeaders', () => {
  it('keeps the body type and public API key headers, never cookies or logins', () => {
    expect(replayHeaders({ 'Content-Type': 'application/json', Cookie: 'a=1', Authorization: 'Bearer x', 'x-api-key': 'public', 'X-CSRF-Token': 't' })).toEqual({ 'Content-Type': 'application/json', 'x-api-key': 'public' })
  })
})
