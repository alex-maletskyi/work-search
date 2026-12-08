// Realistic API payloads (shapes taken from each provider's docs) used by the
// tests and by the UI preview script, since the APIs need keys / network.
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString()

export const adzunaPayload = {
  results: [
    { id: '101', title: 'Junior Front-End Developer', company: { display_name: 'Pixel Forge' }, location: { display_name: 'Brussels', area: ['Belgium', 'Brussels'] }, description: 'Join our product team in Brussels as a junior developer. You will build user interfaces with React, JavaScript, HTML and CSS. Our team works in English. Knowledge of Dutch is a plus.', redirect_url: 'https://www.adzuna.be/details/101', created: daysAgo(1), salary_min: 38000, salary_max: 45000, salary_is_predicted: '0' },
    { id: '102', title: 'Full Stack Developer (React / Node.js)', company: { display_name: 'Datalane' }, location: { display_name: 'Etterbeek, Brussels', area: ['Belgium'] }, description: 'We are a scale-up looking for a full-stack developer with React, Node.js and SQL. 1-2 years of experience or a strong portfolio. English is our working language.', redirect_url: 'https://www.adzuna.be/details/102', created: daysAgo(3) },
    { id: '103', title: 'Senior Front-end Engineer', company: { display_name: 'BigBank' }, location: { display_name: 'Brussels', area: ['Belgium'] }, description: 'You have 7+ years of experience with React and TypeScript and you will lead the team.', redirect_url: 'https://www.adzuna.be/details/103', created: daysAgo(2) },
    { id: '104', title: 'Front-end Developer', company: { display_name: 'GovTech' }, location: { display_name: 'Leuven', area: ['Belgium'] }, description: 'You will work with Angular and the team. Fluent in Dutch and French is required for this role.', redirect_url: 'https://www.adzuna.be/details/104', created: daysAgo(4) },
    { id: '105', title: 'Frontend ontwikkelaar', company: { display_name: 'Webbureau' }, location: { display_name: 'Gent', area: ['Belgium'] }, description: 'Wij zoeken een frontend ontwikkelaar voor ons team. Je hebt ervaring met React en je bent een teamspeler.', redirect_url: 'https://www.adzuna.be/details/105', created: daysAgo(1) },
    { id: '106', title: 'Graduate Web Developer', company: { display_name: 'Studio North' }, location: { display_name: 'Antwerpen', area: ['Belgium'] }, description: 'Graduate programme for web developers. You will learn JavaScript, React and CSS with our senior team. English speaking office.', redirect_url: 'https://www.adzuna.be/details/106', created: daysAgo(5) }
  ]
}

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

// Replaces global fetch with one that serves the fixtures above.
export function installFetchMock() {
  const calls = []
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options })
    const u = String(url)
    let body
    if (u.includes('api.adzuna.com')) body = adzunaPayload
    else if (u.includes('jooble.org/api')) body = jooblePayload
    else if (u.includes('arbeitnow.com')) body = u.includes('page=1') ? arbeitnowPayload : { data: [] }
    else if (u.includes('remotive.com')) body = remotivePayload
    else return new Response('not found', { status: 404 })
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  return calls
}
