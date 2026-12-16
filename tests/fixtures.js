// Realistic API payloads (shapes taken from each provider's docs) used by the
// tests and by the UI preview script, since the APIs need keys / network.
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString()

// Greenhouse sends HTML entity-encoded, like the real API.
const gh = (id, title, location, html, days) => ({
  id, title, location: { name: location }, absolute_url: `https://job-boards.greenhouse.io/x/jobs/${id}`,
  updated_at: daysAgo(days), content: html.replace(/</g, '&lt;').replace(/>/g, '&gt;')
})

export const greenhouseBoards = {
  pixelforge: { jobs: [gh(101, 'Junior Front-End Developer', 'Brussels, Belgium', '<p>Join our product team in Brussels as a junior developer.</p><ul><li>You will build user interfaces with React, JavaScript, HTML and CSS.</li><li>Our team works in English. Knowledge of Dutch is a plus.</li></ul>', 1),
    gh(107, 'Account Executive', 'Brussels, Belgium', '<p>Sell our product to the enterprise market with the team.</p>', 1)] },
  bigbank: { jobs: [gh(103, 'Senior Front-end Engineer', 'Brussels', '<p>You have 7+ years of experience with React and TypeScript and you will lead the team.</p>', 2)] },
  govtech: { jobs: [gh(104, 'Front-end Developer', 'Leuven', '<p>You will work with Angular and the team. Fluent in Dutch and French is required for this role.</p>', 4)] },
  webbureau: { jobs: [gh(105, 'Frontend ontwikkelaar', 'Gent', '<p>Wij zoeken een frontend ontwikkelaar voor ons team. Je hebt ervaring met React en je bent een teamspeler.</p>', 1)] },
  studionorth: { jobs: [gh(106, 'Graduate Web Developer', 'Antwerpen, Belgium', '<p>Graduate programme for web developers. You will learn JavaScript, React and CSS with our senior team. English speaking office.</p>', 5)] }
}

export const leverBoards = {
  datalane: [{ id: 'abc-102', text: 'Full Stack Developer (React / Node.js)', hostedUrl: 'https://jobs.lever.co/datalane/abc-102', createdAt: Date.now() - 3 * 864e5, workplaceType: 'hybrid',
    categories: { location: 'Etterbeek, Brussels', commitment: 'Full-time' },
    descriptionPlain: 'We are a scale-up looking for a full-stack developer.',
    lists: [{ text: 'What you bring', content: '<li>React, Node.js and SQL</li><li>1-2 years of experience or a strong portfolio</li>' }],
    additionalPlain: 'English is our working language.' }]
}

export const testCompanies = [
  ...Object.keys(greenhouseBoards).map((slug) => ({
    name: { pixelforge: 'Pixel Forge', bigbank: 'BigBank', govtech: 'GovTech', webbureau: 'Webbureau', studionorth: 'Studio North' }[slug],
    url: `https://job-boards.greenhouse.io/${slug}`
  })),
  { name: 'Datalane', url: 'https://jobs.lever.co/datalane' }
]

export const jooblePayload = {
  totalCount: 3,
  jobs: [
    { id: 9001, title: 'Junior Full-Stack Developer', location: 'Brussels', snippet: 'Start your career with our team. You will work with JavaScript, React, Node.js and Git in an English-speaking environment.', salary: '', source: 'jobat.be', type: 'Full-time', link: 'https://jooble.org/desc/9001', company: 'CloudNest', updated: daysAgo(2) },
    { id: 9002, title: 'Pixel Forge - Junior Front-End Developer', location: 'Brussels', snippet: 'duplicate in another source', source: 'indeed', type: '', link: 'https://jooble.org/desc/9002', company: 'Pixel Forge', updated: daysAgo(1) },
    { id: 9003, title: 'Accountant', location: 'Brussels', snippet: 'You will manage the books for our team.', source: 'x', type: '', link: 'https://jooble.org/desc/9003', company: 'Numbers', updated: daysAgo(1) }
  ]
}

export const arbeitnowPayload = {
  data: [
    { slug: 'react-dev-berlin', company_name: 'Hausbau', title: 'React Developer', description: '<p>We are looking for a <b>React</b> developer with JavaScript and CSS skills to work with our team.</p>', remote: true, url: 'https://www.arbeitnow.com/jobs/react-dev-berlin', tags: [], job_types: [], location: 'Berlin', created_at: Math.floor(Date.now() / 1000) - 86400 * 2 },
    { slug: 'onsite-munich', company_name: 'Auto', title: 'Frontend Developer', description: '<p>On-site role in Munich with the team.</p>', remote: false, url: 'https://www.arbeitnow.com/jobs/onsite-munich', tags: [], job_types: [], location: 'Munich', created_at: Math.floor(Date.now() / 1000) }
  ]
}

export const remotivePayload = {
  'job-count': 2,
  jobs: [
    { id: 555, url: 'https://remotive.com/remote-jobs/software-dev/junior-frontend-555', title: 'Junior Frontend Developer', company_name: 'Remote First Co', category: 'Software Development', job_type: 'full_time', publication_date: daysAgo(6), candidate_required_location: 'Europe', salary: '€35k - €42k', description: '<p>Entry level role for a frontend developer. You will use <strong>React</strong>, TypeScript, HTML and CSS with the team.</p>' },
    { id: 556, url: 'https://remotive.com/remote-jobs/software-dev/us-only-556', title: 'Frontend Developer', company_name: 'US Corp', category: 'Software Development', job_type: 'full_time', publication_date: daysAgo(1), candidate_required_location: 'USA Only', salary: '', description: '<p>React role for the team.</p>' }
  ]
}

// englishjobs.be search page, trimmed from the real markup.
const ejJob = (id, title, items, preview) =>
  `<!-- result --><div id="${id}" class="job js-job min-h-40 w-full bg-white" itemprop="itemListElement"><div class="p-3">` +
  `<a href="/clickout/${id}?ql=q&amp;sig=abc&amp;e=tok&amp;p=1&amp;pg=1" class="js-joblink flex text-2xl" rel="nofollow" itemprop="url" source="talent" target="_blank">` +
  `<svg viewBox="0 0 24 22"><path d="M1 1"></path></svg><h3 class="h-full pl-1" itemprop="title">${title}</h3></a>` +
  `<div class="flex flex-col sm:flex-row"><div class="flex-1"><ul class="space-y-1 px-0.5 py-3">` +
  items.map((t, i) => `<li class="flex text-sm${i ? '' : ' break-words'}"><svg><path d="M2 2"></path></svg> ${t}</li>`).join('') +
  `</ul></div><div class="mr-4 flex-1 pt-0 text-sm leading-5 text-gray-400 sm:pt-3"><img src="https://cdn-logos.talent.com/x.png" alt="Logo" class="float-right">${preview}</div></div></div></div><!-- end result -->`

export const englishjobsPage = (count, jobs) =>
  `<!DOCTYPE html><html><head><title>developer English-speaking jobs in Belgium</title></head><body>` +
  `<h1 class="text-3xl leading-normal">${count == null ? '' : `<span class="bg-serp-count-background px-3 text-serp-count-text">${count}</span> `}<span class="text-serp-h1-text">developer English-speaking jobs in Belgium</span></h1>` +
  `<div id="results" itemscope itemtype="http://schema.org/ItemList">${jobs.join('')}</div></body></html>`

export const englishjobsHtml = englishjobsPage(3, [
  ejJob('aa11bb22cc33dd44', 'Junior Front-end Developer', ['Byte &amp; Co', 'Brussels', 'December 10', 'no experience'], 'Build <em>React</em> interfaces with JavaScript, HTML and CSS in an English-speaking team.'),
  ejJob('ee55ff66aa77bb88', 'Full Stack Developer', ['Remote Labs', 'Belgium', 'November 30', 'remote work'], 'Node.js and React work for clients across Europe.'),
  ejJob('cc99dd00ee11ff22', 'Store Manager', ['Shop', 'Ghent', 'December 1'], 'Run the shop floor.')
])

// Replaces global fetch with one that serves the fixtures above.
export function installFetchMock() {
  const calls = []
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options })
    const u = String(url)
    let body
    const gh = u.match(/boards-api\.greenhouse\.io\/v1\/boards\/([\w-]+)/)
    const lv = u.match(/api\.lever\.co\/v0\/postings\/([\w.-]+)/)
    if (gh) body = greenhouseBoards[gh[1]]
    else if (lv) body = leverBoards[lv[1]]
    else if (u.includes('jooble.org/api')) body = jooblePayload
    else if (u.includes('arbeitnow.com')) body = u.includes('page=1') ? arbeitnowPayload : { data: [] }
    else if (u.includes('remotive.com')) body = remotivePayload
    if (u.startsWith('https://englishjobs.be/jobs/')) return new Response(englishjobsHtml, { status: 200, headers: { 'Content-Type': 'text/html' } })
    if (!body) return new Response('not found', { status: 404 })
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  return calls
}
