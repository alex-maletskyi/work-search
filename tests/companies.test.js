import { describe, it, expect, beforeEach } from 'vitest'
import { gzipSync } from 'node:zlib'
import { companies } from '../src/main/sources/companies.js'
import { readCareersWebsite, linkKeywords, setPageRenderer, englishFirst, clearRobotsCache } from '../src/main/sources/webpage.js'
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

// Careers page with an embedded Greenhouse board
SITE['https://embed.example/careers'] = page('<div id="grnhse_app"></div><script src="https://boards.greenhouse.io/embed/job_board/js?for=acmebe"></script>')
SITE['https://boards-api.greenhouse.io/v1/boards/acmebe/jobs?content=true'] = JSON.stringify({ jobs: [
  { id: 1, title: 'Front-end Developer', location: { name: 'Brussels' }, content: '&lt;p&gt;React&lt;/p&gt;', absolute_url: 'https://embed.example/careers?gh_jid=1', updated_at: '2026-12-01T00:00:00Z' }] })

// Capgemini-style JavaScript search: the list comes from a JSON API on
// another host, filtered by the link's query string, 2 per page.
const CAPG = 'https://www.capg.example/be-en/careers/job-search/?page=1&size=2&location=Diegem'
SITE[CAPG] = '<!DOCTYPE html><html><head><title>Job search</title></head><body><div id="app">Loading...</div></body></html>'
SITE['https://api.capg.example/jobs?page=2&size=2&location=Diegem'] = JSON.stringify({ total: 3, data: [
  { id: '3', title: 'React Developer', location: 'Diegem', url: 'https://www.capg.example/be-en/jobs/3-en_GB+react', description: adText() }] })
SITE['https://www.capg.example/be-en/jobs/609571-en_GB+fe'] = ad('Junior Front-end Developer', 'Diegem, Belgium')
const capgFirstPage = {
  url: 'https://api.capg.example/jobs?page=1&size=2&location=Diegem',
  method: 'GET',
  headers: { Accept: 'application/json' },
  body: JSON.stringify({ total: 3, data: [
    { id: '609570', title: 'Junior Finance SAP Consultant', location: 'Diegem', url: '/be-en/jobs/609570-en_GB+sap_btp' },
    { id: '609571', title: 'Junior Front-end Developer', location: 'Diegem' }] })
}
// What the browser shows: the list, with links carrying the ad id
const capgRendered = page('<a href="/be-en/jobs/609570-en_GB+sap_btp">Junior Finance SAP Consultant Diegem</a><a href="/be-en/jobs/609571-en_GB+fe">Junior Front-end Developer Diegem</a>')

// Ad pages whose text is filled in by JavaScript: the plain page only has
// the title and site text, the browser view has the full ad.
const shell = (title) => page(`<h1>${title}</h1><p>${'Choosing us means choosing a company where you will be empowered to shape your career. '.repeat(5)}</p>`)
SITE['https://js-ads.example/careers'] = '<!DOCTYPE html><html><body><div id="app"></div></body></html>'
SITE['https://js-ads.example/jobs/101-frontend'] = shell('Junior Front-end Developer')
SITE['https://js-ads.example/jobs/102-react'] = shell('React Developer')
const jsAdsRendered = {
  'https://js-ads.example/careers': page('<a href="/jobs/101-frontend"><h3>Junior Front-end Developer</h3><span>Diegem</span><span>Permanent</span></a><a href="/jobs/102-react"><h3>React Developer</h3><span>Ghent</span></a>'),
  'https://js-ads.example/jobs/101-frontend': page(`<h1>Junior Front-end Developer</h1><p>Diegem</p><h2>Your profile</h2><p>${adText()}</p><p>Fluent in English and Dutch, knowledge of French is a plus.</p>`)
  // 102-react never finishes loading in the browser either
}

// Avature-style (Deloitte): the page's h1 is the logo link, the job title is
// an h2 / og:title, and the location is a "Primary Location" line.
const avatureAd = (title, place) => `<!DOCTYPE html><html><head><title>${title} - - 12005 - Deloitte</title><meta property="og:title" content="${title}"></head><body>
  <h1><a href="/"><span>Deloitte Home Page</span></a></h1>
  <div class="article"><h2>${title}</h2><dl><dt>Primary Location</dt><dd>${place}</dd><dt>Job Type</dt><dd>Full-time</dd></dl><p>${adText()}</p></div></body></html>`
SITE['https://deloitte.example/en_US/careers/SearchJobs/?4240=6037&jobRecordsPerPage=18'] = page(
  ['12005/Frontend-Developer', '12006/React-Engineer', '12007/Web-Developer'].map((p) => `<a href="/en_US/careers/JobDetail/${p.split('/')[1]}/${p.split('/')[0]}">${p.split('/')[1].replace('-', ' ')}</a>`).join('')
)
SITE['https://deloitte.example/en_US/careers/JobDetail/Frontend-Developer/12005'] = avatureAd('Frontend Developer', 'Zaventem')
SITE['https://deloitte.example/en_US/careers/JobDetail/React-Engineer/12006'] = avatureAd('React Engineer', 'Brussels')
// This one sends automated visitors to the home page
SITE['https://deloitte.example/en_US/careers/JobDetail/Web-Developer/12007'] = { redirect: 'https://deloitte.example/' }
SITE['https://deloitte.example/'] = page(`<h1>Welcome to Deloitte</h1><p>${adText()}</p>`)

// Accenture-style: robots.txt forbids the filtered search, the plain page only
// has site links, the browser view lists ads that differ only by ?id=
const ACC = 'https://www.acc.example/be-en/careers/jobsearch'
SITE['https://www.acc.example/robots.txt'] = 'User-agent: *\nDisallow: */careers/jobsearch?\nDisallow: /*utm_source\n'
SITE[ACC] = page(
  `<a href="/be-en/careers/local/software-engineering-careers">Software engineering careers</a><a href="/be-en/careers/local/notice">Click here</a>`
) .replace('<footer>Footer</footer>', '<footer><a href="/be-en/careers/local/recruitment-privacy-statement">Recruitment and Hiring Privacy Statement</a></footer>')
SITE['https://www.acc.example/be-en/careers/local/software-engineering-careers'] = page(`<h1>Software engineering at Acc</h1><p>${'Our people shape the future of technology with clients around the world, building a better tomorrow together. '.repeat(5)}</p>`)
const accAd = (title) => page(`<h1>${title}</h1><p>Brussels</p><h2>Your profile</h2><p>${adText()}</p>`)
SITE['https://www.acc.example/be-en/careers/jobdetails?id=R001_en&title=Frontend+Developer'] = accAd('Frontend Developer')
SITE['https://www.acc.example/be-en/careers/jobdetails?id=R002_en&title=React+Developer'] = accAd('React Developer')
const accRendered = page(
  '<a href="/be-en/careers/jobdetails?id=R001_en&title=Frontend+Developer&utm_source=list">Frontend Developer</a>' +
  '<a href="/be-en/careers/jobdetails?id=R002_en&title=React+Developer">React Developer</a>' +
  '<a href="/be-en/careers/jobdetails?id=R003_en&title=Payroll+Officer">Payroll Officer</a>'
)

// PwC-style: every page ends in .html, site section links under /careers/
SITE['https://www.pw.example/be/en/careers.html'] = page(
  '<a href="/be/en/careers/events.html">Events</a><a href="/be/en/careers/get-in-touch.html">Get in touch</a>' +
  '<a href="/be/en/careers/jobs/frontend-developer-123.html">Frontend Developer</a>'
)
SITE['https://www.pw.example/be/en/careers/jobs/frontend-developer-123.html'] = ad('Frontend Developer', 'Brussels')

// EPAM-style: compressed sitemap named in robots.txt; the list data only has ids
SITE['https://careers.ep.example/robots.txt'] = 'User-agent: *\nDisallow: /api\nSitemap: https://careers.ep.example/sitemap.xml.gz\n'
SITE['https://careers.ep.example/en/vacancies'] = '<!DOCTYPE html><html><body><div id="app"></div></body></html>'
SITE['https://careers.ep.example/sitemap.xml.gz'] = gzipSync('<urlset><url><loc>https://careers.ep.example/en/vacancy/react-developer-blt1_en</loc></url><url><loc>https://careers.ep.example/en/vacancy/accountant-blt2_en</loc></url></urlset>')
SITE['https://careers.ep.example/en/vacancy/react-developer-blt1_en'] = ad('React Developer', 'Brussels')

// Server-rendered page with filters in the link, plus a sitemap listing every ad
SITE['https://filters.example/jobs?city=Brussels'] = page('<a href="/jobs/react-developer-1">React Developer</a>')
SITE['https://filters.example/jobs/react-developer-1'] = ad('React Developer', 'Brussels')
SITE['https://filters.example/sitemap.xml'] = '<urlset><url><loc>https://filters.example/jobs/web-developer-paris</loc></url></urlset>'

// Ads on a company subdomain
SITE['https://www.sub.example/careers'] = page('<a href="https://careers.sub.example/jobs/frontend-developer-9">Frontend Developer</a><a href="https://www.other.example/jobs/web-developer">Elsewhere</a>')
SITE['https://careers.sub.example/jobs/frontend-developer-9'] = ad('Frontend Developer', 'Brussels')

let calls
beforeEach(() => {
  calls = []
  clearRobotsCache()
  globalThis.fetch = async (url) => {
    const u = String(url)
    calls.push(u)
    let body = SITE[u]
    let finalUrl = u
    if (body?.redirect) {
      finalUrl = body.redirect
      body = SITE[finalUrl]
    }
    if (body == null) return new Response('not found', { status: 404, statusText: 'Not Found' })
    const res = new Response(body, { status: 200 })
    Object.defineProperty(res, 'url', { value: finalUrl })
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

  it('uses the job platform a careers page is built on', async () => {
    const { jobs } = await run([{ name: 'Embed', url: 'https://embed.example/careers' }])
    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({ title: 'Front-end Developer', location: 'Brussels', company: 'Embed' })
    expect(calls).toContain('https://boards-api.greenhouse.io/v1/boards/acmebe/jobs?content=true')
  })

  it('reads the JSON job list of a JavaScript search page, keeping the link filters', async () => {
    const rendered = []
    setPageRenderer(async (url, opts = {}) => {
      rendered.push(url)
      if (url === CAPG) return { text: capgRendered, url, json: opts.captureJson ? [capgFirstPage, { url: 'https://www.capg.example/menu.json', method: 'GET', body: '{"items":[{"title":"Home","url":"/"}]}' }] : undefined }
      return { text: SITE[url], url }
    })
    try {
      const { jobs, method, linksFound } = await readCareersWebsite(CAPG, { keywords })
      expect(method).toBe('browser-json')
      expect(linksFound).toBe(3)
      // Page 2 asked with the same filters; the SAP ad has no keyword so is never opened
      expect(calls).toContain('https://api.capg.example/jobs?page=2&size=2&location=Diegem')
      expect(calls).not.toContain('https://www.capg.example/be-en/jobs/609570-en_GB+sap_btp')
      expect(jobs.map((j) => j.title).sort()).toEqual(['Junior Front-end Developer', 'React Developer'])
      const fe = jobs.find((j) => j.title === 'Junior Front-end Developer')
      // Item without a link: matched to the page link by its id, then read from its ad page
      expect(fe.url).toBe('https://www.capg.example/be-en/jobs/609571-en_GB+fe')
      expect(fe.description).toContain('junior developer')
      // Item with enough text is used as is, without opening its page
      expect(calls).not.toContain('https://www.capg.example/be-en/jobs/3-en_GB+react')
      // The list came from the browser, so the ad without structured data is opened there too
      expect(rendered).toEqual([CAPG, 'https://www.capg.example/be-en/jobs/609571-en_GB+fe'])
    } finally {
      setPageRenderer(null)
    }
  })

  it('opens ads in the browser when their text loads by JavaScript, and keeps unreadable ads as title + link', async () => {
    setPageRenderer(async (url) => {
      if (!jsAdsRendered[url]) throw new Error('page took too long to load')
      return { text: jsAdsRendered[url], url, json: [] }
    })
    try {
      const { jobs, method } = await readCareersWebsite('https://js-ads.example/careers', { keywords })
      expect(method).toBe('browser')
      const fe = jobs.find((j) => j.url.endsWith('101-frontend'))
      expect(fe.description).toContain('Fluent in English and Dutch')
      expect(fe.unread).toBeFalsy()
      const react = jobs.find((j) => j.url.endsWith('102-react'))
      // The plain page is only a shell without the ad: kept as title (the link's heading) + link
      expect(react).toMatchObject({ title: 'React Developer', url: 'https://js-ads.example/jobs/102-react', description: '', unread: true })
    } finally {
      setPageRenderer(null)
    }
  })

  it('falls back to the page links when the JSON list has nothing usable', async () => {
    setPageRenderer(async (url, opts = {}) => {
      if (!jsAdsRendered[url]) throw new Error('page took too long to load')
      const json = opts.captureJson ? [{ url: 'https://js-ads.example/api/featured', method: 'GET', body: JSON.stringify({ jobs: [{ id: 1, title: 'Office Manager', location: 'Brussels', date: '2026-12-01' }, { id: 2, title: 'Payroll Officer', location: 'Ghent', date: '2026-12-01' }] }) }] : []
      return { text: jsAdsRendered[url], url, json }
    })
    try {
      const { jobs, method } = await readCareersWebsite('https://js-ads.example/careers', { keywords })
      expect(method).toBe('browser')
      expect(jobs.map((j) => j.title).sort()).toEqual(['Junior Front-end Developer', 'React Developer'])
    } finally {
      setPageRenderer(null)
    }
  })

  it('reports how each company page was read', async () => {
    const { report } = await run([
      { name: 'Odoo', url: 'https://www.odoo.com/de_DE/jobs' },
      { name: 'Private', url: 'https://private.example/careers' },
      { name: 'W', url: 'https://apply.workable.com/acme/' }
    ])
    expect(report[0]).toMatchObject({ name: 'Odoo', ok: true, via: 'Website (sitemap)', found: 4, read: 2, unread: 0 })
    expect(report[1]).toMatchObject({ name: 'Private', ok: false })
    expect(report[1].error).toMatch(/robots\.txt/)
    expect(report[2]).toMatchObject({ name: 'W', ok: true, via: 'Workable', found: 1, read: 1 })
  })

  it('skips logo headings, reads "Primary Location" lines and ignores redirects to the home page', async () => {
    const { jobs } = await readCareersWebsite('https://deloitte.example/en_US/careers/SearchJobs/?4240=6037&jobRecordsPerPage=18', { keywords })
    const by = Object.fromEntries(jobs.map((j) => [j.url.split('/').pop(), j]))
    expect(by['12005']).toMatchObject({ title: 'Frontend Developer', location: 'Zaventem' })
    expect(by['12006']).toMatchObject({ title: 'React Engineer', location: 'Brussels' })
    // Redirected to the home page: kept as list title + link, not as "Welcome to Deloitte"
    expect(by['12007']).toMatchObject({ title: 'Web Developer', description: '', unread: true })
  })

  it('uses the job list titles when every ad page shows the same title', async () => {
    const same = (n) => page(`<h2>Careers at Acme</h2><p>${adText()}</p><p>Job ${n}</p>`, '<meta property="og:title" content="Careers at Acme">')
    SITE['https://same.example/jobs'] = page('<a href="/jobs/1">Frontend Developer</a><a href="/jobs/2">React Developer</a><a href="/jobs/3">Web Developer</a>')
    for (const n of [1, 2, 3]) SITE[`https://same.example/jobs/${n}`] = same(n)
    const { jobs } = await readCareersWebsite('https://same.example/jobs', { keywords })
    expect(jobs.map((j) => j.title).sort()).toEqual(['Frontend Developer', 'React Developer', 'Web Developer'])
  })

  it('checks robots.txt against the whole link, including its ?… part', async () => {
    await expect(readCareersWebsite(`${ACC}?ct=Brussels`, { keywords })).rejects.toThrow(/with its filters/)
  })

  it('skips site links that only look like ads, then reads the browser view; ads keep their ?id=', async () => {
    const rendered = []
    setPageRenderer(async (url) => {
      rendered.push(url)
      if (url === ACC) return { text: accRendered, url, json: [] }
      return { text: SITE[url], url }
    })
    try {
      const { jobs, method } = await readCareersWebsite(ACC, { keywords })
      expect(method).toBe('browser')
      expect(jobs.map((j) => j.title).sort()).toEqual(['Frontend Developer', 'React Developer'])
      // the tracking part is dropped, the id and title are kept
      expect(jobs.map((j) => j.url).sort()).toEqual([
        'https://www.acc.example/be-en/careers/jobdetails?id=R001_en&title=Frontend+Developer',
        'https://www.acc.example/be-en/careers/jobdetails?id=R002_en&title=React+Developer'
      ])
      expect(calls).not.toContain('https://www.acc.example/be-en/careers/local/notice') // "Click here"
      expect(calls).not.toContain('https://www.acc.example/be-en/careers/local/recruitment-privacy-statement') // footer
      expect(calls.some((c) => c.includes('Payroll'))).toBe(false) // no keyword
    } finally {
      setPageRenderer(null)
    }
  })

  it('does not match the HTML skill against .html page endings', async () => {
    const htmlKeywords = linkKeywords({ roles: ['Front-end Developer'], skills: ['HTML'] })
    const { jobs } = await readCareersWebsite('https://www.pw.example/be/en/careers.html', { keywords: htmlKeywords })
    expect(jobs.map((j) => j.title)).toEqual(['Frontend Developer'])
    expect(calls).not.toContain('https://www.pw.example/be/en/careers/events.html')
    expect(calls).not.toContain('https://www.pw.example/be/en/careers/get-in-touch.html')
  })

  it('reads compressed sitemaps, and prefers them over list data without ad links', async () => {
    setPageRenderer(async (url, opts = {}) => ({
      text: '<html><body><div>React Developer</div></body></html>',
      url,
      json: opts.captureJson ? [{ url: 'https://careers.ep.example/api/jobs?page=1', method: 'GET', body: JSON.stringify({ total: 1, jobs: [{ uid: 'x1', name: 'React Developer', city: 'Brussels', country: 'Belgium' }] }) }] : []
    }))
    try {
      const { jobs, method } = await readCareersWebsite('https://careers.ep.example/en/vacancies', { keywords })
      expect(method).toBe('sitemap')
      expect(jobs).toHaveLength(1)
      expect(jobs[0]).toMatchObject({ title: 'React Developer', url: 'https://careers.ep.example/en/vacancy/react-developer-blt1_en' })
      expect(jobs[0].unread).toBeFalsy()
    } finally {
      setPageRenderer(null)
    }
  })

  it('reads the page in your link before the sitemap, so its filters count', async () => {
    const { jobs, method } = await readCareersWebsite('https://filters.example/jobs?city=Brussels', { keywords })
    expect(method).toBe('pages')
    expect(jobs.map((j) => j.title)).toEqual(['React Developer'])
    expect(calls).not.toContain('https://filters.example/sitemap.xml')
  })

  it('follows ads on the same company subdomains, not other sites', async () => {
    const { jobs } = await readCareersWebsite('https://www.sub.example/careers', { keywords })
    expect(jobs.map((j) => j.url)).toEqual(['https://careers.sub.example/jobs/frontend-developer-9'])
  })

  it('treats region-first paths like /be-en/ as English', () => {
    expect(englishFirst('https://www.capg.example/be-en/jobs/1')).toEqual(['https://www.capg.example/be-en/jobs/1'])
    expect(englishFirst('https://www.capg.example/be-nl/jobs/1')).toEqual(['https://www.capg.example/jobs/1', 'https://www.capg.example/be-nl/jobs/1'])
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

describe('Workday', () => {
  it('searches each role with the link filters, then reads matching ads only', async () => {
    const posts = []
    const listing = [
      { title: 'Junior Frontend Developer', externalPath: '/job/Brussels/Junior-Frontend-Developer_R1', locationsText: 'Brussels' },
      { title: 'Payroll Specialist', externalPath: '/job/Brussels/Payroll_R2', locationsText: 'Brussels' }
    ]
    globalThis.fetch = async (url, options = {}) => {
      const u = String(url)
      calls.push(u)
      const json = (body) => new Response(JSON.stringify(body), { status: 200 })
      if (u.endsWith('/robots.txt')) return new Response('', { status: 404 })
      if (u === 'https://acme.wd3.myworkdayjobs.com/wday/cxs/acme/External/jobs') {
        const body = JSON.parse(options.body)
        posts.push(body)
        return json({ total: 2, jobPostings: body.offset ? [] : listing })
      }
      if (u === 'https://acme.wd3.myworkdayjobs.com/wday/cxs/acme/External/job/Brussels/Junior-Frontend-Developer_R1') {
        return json({ jobPostingInfo: { title: 'Junior Frontend Developer', jobDescription: '<p>React and CSS.</p>', location: 'Brussels', startDate: '2026-12-01', externalUrl: 'https://acme.wd3.myworkdayjobs.com/External/job/Brussels/Junior-Frontend-Developer_R1', jobReqId: 'R1', remoteType: 'Hybrid' } })
      }
      return new Response('not found', { status: 404 })
    }
    const { jobs, warnings } = await companies.search({
      profile: { roles: ['Junior Front-end Developer'], skills: ['React'], companies: [{ name: 'Acme', url: 'https://acme.wd3.myworkdayjobs.com/en-US/External?locationCountry=be1' }] },
      cache: {},
      now: Date.now()
    })
    expect(warnings).toEqual([])
    expect(posts[0]).toEqual({ appliedFacets: { locationCountry: ['be1'] }, limit: 20, offset: 0, searchText: 'Front-end Developer' })
    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({ title: 'Junior Frontend Developer', location: 'Brussels', description: 'React and CSS.', remote: false })
    expect(calls.some((c) => c.includes('Payroll'))).toBe(false)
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
