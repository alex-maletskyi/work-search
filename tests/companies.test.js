import { describe, it, expect, beforeEach } from 'vitest'
import { companies } from '../src/main/sources/companies.js'
import { findJobLinks } from '../src/main/sources/webpage.js'

// --- sample pages -----------------------------------------------------------

const page = (body, head = '') => `<!DOCTYPE html><html><head><title>Odoo</title>${head}</head><body><header><nav><a href="/jobs/menu-link">x</a></nav></header><main>${body}</main><footer>Footer</footer></body></html>`
const longText = (lang = 'en') =>
  lang === 'en'
    ? 'You will join the team and work with JavaScript, Python and the Odoo framework. We are looking for a junior developer who wants to learn. The team works in English and you will have a mentor. '.repeat(3)
    : 'Wij zoeken een ontwikkelaar voor ons team. Je hebt ervaring met de tools en je bent een teamspeler in het bedrijf. '.repeat(4)

const SITE = {
  'https://www.odoo.com/jobs': page(`
    <h1>Jobs</h1>
    <a href="/jobs/full-stack-developer-559">Full Stack Developer</a>
    <a href="https://www.odoo.com/jobs/back-end-developer-2001#top">Back-end Developer</a>
    <a href="/jobs/ontwikkelaar-77">Ontwikkelaar</a>
    <a href="/jobs?country_id=20">Belgium</a>
    <a href="/jobs/page/2">Next</a>
    <a href="/jobs/secret-1">hidden by robots</a>
    <a href="/contactus">Contact</a>
    <a href="https://other.example/jobs/x">elsewhere</a>
    <a href="mailto:jobs@odoo.com">mail</a>`),
  'https://www.odoo.com/robots.txt': 'User-agent: *\nDisallow: /jobs/secret\n',
  'https://www.odoo.com/jobs/full-stack-developer-559': page(`<h1>Full Stack Developer</h1><p>Rue des Bourlottes 9, 1367 Grand-Rosière, Belgium</p><p>${longText()}</p>`),
  'https://www.odoo.com/jobs/back-end-developer-2001': page(`<h1>Back-end Developer</h1><p>Brussels office</p><p>${longText()}</p>`),
  'https://www.odoo.com/jobs/ontwikkelaar-77': page(`<h1>Ontwikkelaar</h1><p>${longText('nl')}</p>`),

  'https://acme.example/careers': page('<a href="/careers/frontend-developer">Frontend</a>'),
  'https://acme.example/careers/frontend-developer': page(
    '<h1>ignored when structured data exists</h1>',
    `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [{ '@type': 'Organization', name: 'Acme' }, {
        '@type': 'JobPosting', title: 'Junior Frontend Developer', datePosted: '2026-12-01',
        description: '&lt;p&gt;React and &lt;b&gt;TypeScript&lt;/b&gt; in an English-speaking team.&lt;/p&gt;',
        jobLocation: { '@type': 'Place', address: { addressLocality: 'Brussels', addressCountry: 'BE' } }
      }]
    })}</script>`
  ),

  'https://spa.example/careers': '<!DOCTYPE html><html><head><title>Careers</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>',

  'https://www.workable.com/api/accounts/acme?details=true': JSON.stringify({ name: 'Acme', jobs: [
    { title: 'Junior React Developer', shortcode: 'AB12', url: 'https://apply.workable.com/acme/j/AB12/', city: 'Brussels', country: 'Belgium', telecommuting: false, published_on: '2026-12-02', description: '<p>React and JavaScript.</p>' }] }),
  'https://api.smartrecruiters.com/v1/companies/AcmeBE/postings?limit=100': JSON.stringify({ content: [
    { id: '7440001', name: 'Front-end Developer', releasedDate: '2026-12-03T10:00:00Z', location: { city: 'Brussels', country: 'be', remote: false } }] }),
  'https://api.smartrecruiters.com/v1/companies/AcmeBE/postings/7440001': JSON.stringify({
    postingUrl: 'https://jobs.smartrecruiters.com/AcmeBE/7440001-front-end-developer',
    jobAd: { sections: { jobDescription: { title: 'Job Description', text: '<p>Build UIs with React.</p>' }, qualifications: { title: 'Qualifications', text: '<ul><li>HTML, CSS</li></ul>' } } } }),
  'https://acme.jobs.personio.de/xml?language=en': `<?xml version="1.0" encoding="UTF-8"?><workzag-jobs><position><id>123</id><office>Brussels</office><name>Junior Web Developer &amp; Designer</name><createdAt>2026-12-01T09:00:00+00:00</createdAt><jobDescriptions><jobDescription><name>Your tasks</name><value><![CDATA[<p>Build pages with <b>CSS</b>.</p>]]></value></jobDescription></jobDescriptions></position></workzag-jobs>`,
  'https://acme.teamtailor.com/jobs.rss?per_page=200': `<?xml version="1.0"?><rss xmlns:tt="https://teamtailor.com/locations"><channel><item><title>Frontend Engineer</title><description><![CDATA[<p>Vue and JavaScript.</p>]]></description><pubDate>Tue, 01 Dec 2026 10:00:00 +0000</pubDate><link>https://acme.teamtailor.com/jobs/1-frontend</link><guid>tt-1</guid><remoteStatus>hybrid</remoteStatus><tt:locations><tt:location><tt:city>Ghent</tt:city><tt:country>Belgium</tt:country></tt:location></tt:locations></item></channel></rss>`
}

let calls
beforeEach(() => {
  calls = []
  globalThis.fetch = async (url) => {
    const u = String(url)
    calls.push(u)
    const body = SITE[u]
    if (body == null) return new Response('not found', { status: 404, statusText: 'Not Found' })
    const res = new Response(body, { status: 200 })
    Object.defineProperty(res, 'url', { value: u })
    return res
  }
})

const run = (list, cache = {}) => companies.search({ profile: { companies: list }, cache, now: Date.now() })

describe('generic careers page reader', () => {
  it('finds job links on the same site only, skipping filters, paging and menus', () => {
    const found = findJobLinks(SITE['https://www.odoo.com/jobs'], 'https://www.odoo.com/jobs')
    expect(found).toEqual([
      'https://www.odoo.com/jobs/menu-link',
      'https://www.odoo.com/jobs/full-stack-developer-559',
      'https://www.odoo.com/jobs/back-end-developer-2001',
      'https://www.odoo.com/jobs/ontwikkelaar-77',
      'https://www.odoo.com/jobs/secret-1'
    ])
  })

  it('reads an Odoo-style site without structured data', async () => {
    const { jobs, warnings } = await run([{ name: 'Odoo', url: 'https://www.odoo.com/jobs' }])
    expect(warnings).toEqual([])
    const fs = jobs.find((j) => j.title === 'Full Stack Developer')
    expect(fs).toMatchObject({ company: 'Odoo', url: 'https://www.odoo.com/jobs/full-stack-developer-559' })
    expect(fs.description).toContain('Grand-Rosière, Belgium')
    expect(fs.description).not.toContain('Footer')
    // robots.txt is respected
    expect(calls).not.toContain('https://www.odoo.com/jobs/secret-1')
    // the "menu-link" page 404s and is simply skipped
    expect(jobs.map((j) => j.title).sort()).toEqual(['Back-end Developer', 'Full Stack Developer', 'Ontwikkelaar'])
  })

  it('prefers structured JobPosting data when the page has it', async () => {
    const { jobs } = await run([{ name: 'Acme', url: 'https://acme.example/careers' }])
    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({ title: 'Junior Frontend Developer', location: 'Brussels, BE', postedAt: '2026-12-01' })
    expect(jobs[0].description).toBe('React and TypeScript in an English-speaking team.')
  })

  it('explains when a page loads its jobs with JavaScript', async () => {
    const { warnings } = await run([{ name: 'Acme', url: 'https://acme.example/careers' }, { name: 'SPA', url: 'https://spa.example/careers' }])
    expect(warnings[0]).toMatch(/^SPA: no job links found .*JavaScript/)
  })

  it('caches website results for 12 hours', async () => {
    const cache = {}
    await run([{ name: 'Odoo', url: 'https://www.odoo.com/jobs' }], cache)
    const before = calls.length
    const again = await run([{ name: 'Odoo', url: 'https://www.odoo.com/jobs' }], cache)
    expect(calls.length).toBe(before)
    expect(again.jobs.length).toBe(3)
  })
})

describe('more job platforms', () => {
  it('reads Workable, SmartRecruiters, Personio and Teamtailor', async () => {
    const { jobs, warnings } = await run([
      { name: 'W', url: 'https://apply.workable.com/acme/' },
      { name: 'S', url: 'https://careers.smartrecruiters.com/AcmeBE' },
      { name: 'P', url: 'https://acme.jobs.personio.de' },
      { name: 'T', url: 'https://acme.teamtailor.com/jobs' }
    ])
    expect(warnings).toEqual([])
    const by = Object.fromEntries(jobs.map((j) => [j.company, j]))
    expect(by.W).toMatchObject({ title: 'Junior React Developer', location: 'Brussels, Belgium', url: 'https://apply.workable.com/acme/j/AB12/' })
    expect(by.S).toMatchObject({ title: 'Front-end Developer', url: 'https://jobs.smartrecruiters.com/AcmeBE/7440001-front-end-developer' })
    expect(by.S.description).toContain('Build UIs with React.')
    expect(by.S.description).toContain('HTML, CSS')
    expect(by.P).toMatchObject({ title: 'Junior Web Developer & Designer', location: 'Brussels', url: 'https://acme.jobs.personio.de/job/123' })
    expect(by.P.description).toContain('Build pages with CSS.')
    expect(by.T).toMatchObject({ title: 'Frontend Engineer', location: 'Ghent, Belgium', url: 'https://acme.teamtailor.com/jobs/1-frontend' })
  })
})
