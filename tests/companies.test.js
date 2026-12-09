import { describe, it, expect, beforeEach } from 'vitest'
import { companies } from '../src/main/sources/companies.js'
import { readCareersWebsite, linkKeywords, setPageRenderer } from '../src/main/sources/webpage.js'
import { parseRobots } from '../src/main/robots.js'

// --- sample pages -----------------------------------------------------------

const page = (body, head = '') => `<!DOCTYPE html><html><head><title>Careers</title>${head}</head><body><header><nav><a href="/about">About</a></nav></header><main>${body}</main><footer>Footer</footer></body></html>`
const adText = (lang = 'en') =>
  lang === 'en'
    ? 'You will join the team and work with JavaScript, Python and the Odoo framework. We are looking for a junior developer who wants to learn. The team works in English and you will have a mentor. '.repeat(3)
    : 'Wij zoeken een ontwikkelaar voor ons team. Je hebt ervaring met de tools en je bent een teamspeler in het bedrijf. '.repeat(4)
const ad = (title, place = 'Grand-Rosière, Belgium') => page(`<h1>${title}</h1><p>${place}</p><p>${adText()}</p>`)

const SITE = {
  // Odoo-style: sitemap index -> job sitemap with the same ad in several languages
  'https://www.odoo.com/robots.txt': 'User-agent: *\nDisallow: /*?*\nDisallow: /*/jobs/secret\nSitemap: https://www.odoo.com/sitemap.xml\n',
  'https://www.odoo.com/sitemap.xml': '<?xml version="1.0"?><sitemapindex><sitemap><loc>https://www.odoo.com/sitemap-pages.xml</loc></sitemap><sitemap><loc>https://www.odoo.com/sitemap-jobs.xml</loc></sitemap></sitemapindex>',
  'https://www.odoo.com/sitemap-pages.xml': '<urlset><url><loc>https://www.odoo.com/pricing</loc></url></urlset>',
  'https://www.odoo.com/sitemap-jobs.xml': `<urlset>
    <url><loc>https://www.odoo.com/jobs/full-stack-developer-559</loc></url>
    <url><loc>https://www.odoo.com/de_DE/jobs/full-stack-developer-559</loc></url>
    <url><loc>https://www.odoo.com/fr_BE/jobs/full-stack-developer-559</loc></url>
    <url><loc>https://www.odoo.com/de_DE/jobs/back-end-developer-2001</loc></url>
    <url><loc>https://www.odoo.com/de_DE/jobs/account-executive-123</loc></url>
    <url><loc>https://www.odoo.com/de_DE/jobs/secret-developer-1</loc></url>
    <url><loc>https://www.odoo.com/de_DE/jobs/page/2</loc></url></urlset>`,
  'https://www.odoo.com/jobs/full-stack-developer-559': ad('Full Stack Developer'),
  'https://www.odoo.com/de_DE/jobs/full-stack-developer-559': page(`<h1>Full-Stack-Entwickler</h1><p>${'Wir suchen einen Entwickler für unser Team. Sie haben Erfahrung mit der Arbeit und die Kenntnisse für die Stelle. '.repeat(4)}</p>`),
  'https://www.odoo.com/de_DE/jobs/back-end-developer-2001': ad('Back-end Developer', 'Brussels office'),

  // No sitemap: numbered pages /careers, /careers/page/2, /careers/page/3
  'https://paged.example/careers': page('<a href="/careers/frontend-developer">Frontend Developer</a><a href="/careers/hr-manager">HR Manager</a><a href="/careers/page/2">2</a><a href="/careers/page/3">3</a>'),
  'https://paged.example/careers/page/2': page('<a href="/careers/r-and-d-42">React Developer</a><a href="/careers/page/3">3</a>'),
  'https://paged.example/careers/page/3': page('<a href="/careers/sales-lead">Sales lead</a>'),
  'https://paged.example/careers/frontend-developer': ad('Frontend Developer', 'Brussels'),
  'https://paged.example/careers/r-and-d-42': ad('React Developer', 'Ghent'),

  // Structured data on the ad page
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

  // Jobs only appear after JavaScript runs
  'https://spa.example/careers': '<!DOCTYPE html><html><head><title>Careers</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
  'https://spa.example/careers/web-developer-7': ad('Web Developer', 'Leuven'),

  // Only non-tech jobs
  'https://sales.example/jobs': page('<a href="/jobs/account-manager">Account Manager</a>'),

  // robots.txt blocks the careers page
  'https://private.example/robots.txt': 'User-agent: *\nDisallow: /careers\n',
  'https://private.example/careers': page('<a href="/careers/developer">Developer</a>'),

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

describe('robots.txt', () => {
  it('handles wildcards, Allow rules and the longest match', () => {
    const r = parseRobots('User-agent: *\nDisallow: /*?*\nDisallow: /jobs/\nAllow: /jobs/open/\nDisallow: /*.pdf$\nSitemap: https://x.example/s.xml')
    expect(r.allowed('/careers/developer')).toBe(true) // the old bug blocked everything here
    expect(r.allowed('/careers?page=2')).toBe(false)
    expect(r.allowed('/jobs/closed/1')).toBe(false)
    expect(r.allowed('/jobs/open/1')).toBe(true)
    expect(r.allowed('/files/a.pdf')).toBe(false)
    expect(r.allowed('/files/a.pdf.html')).toBe(true)
    expect(r.sitemaps).toEqual(['https://x.example/s.xml'])
  })
})

describe('generic careers page reader', () => {
  const keywords = linkKeywords({ roles: ['Front-end Developer'], skills: ['React'] })

  it('reads job links from the sitemap, one language per ad, matching keywords only', async () => {
    const { jobs, method } = await readCareersWebsite('https://www.odoo.com/de_DE/jobs', { keywords })
    expect(method).toBe('sitemap')
    // English version preferred even though the link was the German page;
    // back-end only exists in German-prefixed form, so that URL is used.
    expect(jobs.map((j) => j.url).sort()).toEqual([
      'https://www.odoo.com/de_DE/jobs/back-end-developer-2001',
      'https://www.odoo.com/jobs/full-stack-developer-559'
    ])
    expect(calls).not.toContain('https://www.odoo.com/de_DE/jobs/full-stack-developer-559')
    expect(calls).not.toContain('https://www.odoo.com/de_DE/jobs/account-executive-123') // no keyword
    expect(calls).not.toContain('https://www.odoo.com/de_DE/jobs/secret-developer-1') // robots.txt
    expect(calls.filter((c) => c.includes('full-stack-developer-559'))).toHaveLength(1) // one language
    expect(jobs.find((j) => j.title === 'Full Stack Developer')).toBeTruthy()
    expect(jobs.find((j) => j.title === 'Full Stack Developer').description).not.toContain('Footer')
  })

  it('follows page 2, 3... when there is no sitemap', async () => {
    const { jobs, method } = await readCareersWebsite('https://paged.example/careers', { keywords })
    expect(method).toBe('pages')
    expect(jobs.map((j) => j.title).sort()).toEqual(['Frontend Developer', 'React Developer'])
    expect(calls).toContain('https://paged.example/careers/page/3')
    expect(calls).not.toContain('https://paged.example/careers/hr-manager')
  })

  it('starts from the English careers page when given a language-prefixed link', async () => {
    SITE['https://paged.example/de/careers'] = page('<a href="/de/careers/frontend-entwickler">Frontend Entwickler</a>')
    const { jobs } = await readCareersWebsite('https://paged.example/de/careers', { keywords })
    expect(calls).toContain('https://paged.example/careers')
    expect(calls).not.toContain('https://paged.example/de/careers')
    expect(jobs.map((j) => j.title).sort()).toEqual(['Frontend Developer', 'React Developer'])
  })

  it('stops after 10 list pages', async () => {
    for (let i = 1; i <= 14; i++) {
      const path = i === 1 ? '/careers' : `/careers/page/${i}`
      SITE[`https://many.example${path}`] = page(`<a href="/careers/developer-${i}">Developer ${i}</a><a href="/careers/page/${i + 1}">next</a>`)
    }
    const { linksFound } = await readCareersWebsite('https://many.example/careers', { keywords })
    expect(linksFound).toBe(10)
    expect(calls).not.toContain('https://many.example/careers/page/11')
  })

  it('prefers structured JobPosting data when the page has it', async () => {
    const { jobs } = await readCareersWebsite('https://acme.example/careers', { keywords })
    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({ title: 'Junior Frontend Developer', location: 'Brussels, BE', postedAt: '2026-12-01' })
    expect(jobs[0].description).toBe('React and TypeScript in an English-speaking team.')
  })

  it('opens JavaScript sites in the hidden browser window', async () => {
    const rendered = []
    setPageRenderer(async (url) => {
      rendered.push(url)
      if (url === 'https://spa.example/careers') return { text: page('<a href="/careers/web-developer-7">Web Developer</a>'), url }
      return { text: SITE[url], url }
    })
    try {
      const { jobs, method } = await readCareersWebsite('https://spa.example/careers', { keywords })
      expect(method).toBe('browser')
      expect(jobs.map((j) => j.title)).toEqual(['Web Developer'])
      expect(rendered).toEqual(['https://spa.example/careers', 'https://spa.example/careers/web-developer-7'])
    } finally {
      setPageRenderer(null)
    }
  })

  it('explains what went wrong', async () => {
    await expect(readCareersWebsite('https://spa.example/careers', { keywords })).rejects.toThrow(/no job links found .*JavaScript/)
    await expect(readCareersWebsite('https://private.example/careers', { keywords })).rejects.toThrow(/robots\.txt/)
  })

  it('returns nothing, without an error, when no job matches your keywords', async () => {
    const r = await readCareersWebsite('https://sales.example/jobs', { keywords })
    expect(r.jobs).toEqual([])
    expect(r.linksFound).toBe(1)
  })

  it('caches website results for 12 hours', async () => {
    const cache = {}
    await run([{ name: 'Odoo', url: 'https://www.odoo.com/de_DE/jobs' }], cache)
    const before = calls.length
    const again = await run([{ name: 'Odoo', url: 'https://www.odoo.com/de_DE/jobs' }], cache)
    expect(calls.length).toBe(before)
    expect(again.jobs.length).toBe(2)
    expect(again.jobs.every((j) => j.url && j.title)).toBe(true)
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
