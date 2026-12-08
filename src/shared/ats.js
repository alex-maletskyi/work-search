// Recognises a company's careers page URL and turns it into the public JSON
// feed of the job platform (ATS) behind it. Shared by the UI (to validate
// what you paste) and the main process (to fetch).

const RULES = [
  { ats: 'greenhouse', re: /(?:job-)?boards(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board\?for=)?([\w-]+)/i },
  { ats: 'greenhouse', re: /boards-api(?:\.eu)?\.greenhouse\.io\/v1\/boards\/([\w-]+)/i },
  { ats: 'lever', re: /jobs(?:\.eu)?\.lever\.co\/([\w.-]+)/i },
  { ats: 'lever', re: /api(?:\.eu)?\.lever\.co\/v0\/postings\/([\w.-]+)/i },
  { ats: 'ashby', re: /jobs\.ashbyhq\.com\/([\w.%-]+)/i },
  { ats: 'ashby', re: /api\.ashbyhq\.com\/posting-api\/job-board\/([\w.%-]+)/i },
  { ats: 'recruitee', re: /([\w-]+)\.recruitee\.com/i },
  { ats: 'workable', re: /apply\.workable\.com\/(?:api\/v1\/widget\/accounts\/)?([\w-]+)/i },
  { ats: 'workable', re: /workable\.com\/api\/accounts\/([\w-]+)/i },
  { ats: 'smartrecruiters', re: /(?:careers|jobs)\.smartrecruiters\.com\/([\w-]+)/i },
  { ats: 'smartrecruiters', re: /api\.smartrecruiters\.com\/v1\/companies\/([\w-]+)/i },
  { ats: 'personio', re: /([\w-]+)\.jobs\.personio\.(de|com)/i },
  { ats: 'teamtailor', re: /([\w-]+)\.teamtailor\.com/i }
]

export const ATS_NAMES = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  recruitee: 'Recruitee',
  workable: 'Workable',
  smartrecruiters: 'SmartRecruiters',
  personio: 'Personio',
  teamtailor: 'Teamtailor',
  web: 'Website'
}

// Any other http(s) link is read as a normal website ('web'): the app opens
// the page and follows its job links (see sources/webpage.js).
// Big job boards forbid automated reading in their terms (see LinkedIn), so
// they are refused here; their jobs reach us through Jooble instead.
export const BLOCKED_SITES = /(^|\.)(linkedin\.com|indeed\.(com|be)|glassdoor\.[a-z.]+|stepstone\.be|jobat\.be)$/i

export function isBlockedSite(url = '') {
  try {
    return BLOCKED_SITES.test(new URL(String(url).trim()).hostname)
  } catch {
    return false
  }
}

export function parseCareersUrl(url = '') {
  const clean = String(url).trim()
  if (isBlockedSite(clean)) return null
  for (const { ats, re } of RULES) {
    const m = clean.match(re)
    if (m) return { ats, slug: m[1], eu: /\.eu\./i.test(clean), tld: m[2] }
  }
  try {
    const u = new URL(clean)
    if ((u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.')) {
      u.hash = ''
      return { ats: 'web', slug: u.hostname.replace(/^www\./, ''), url: u.toString() }
    }
  } catch {
    // not a URL
  }
  return null
}

// Feed URLs to try in order (EU-hosted boards live on a different domain).
export function feedUrls({ ats, slug, eu, tld }) {
  switch (ats) {
    case 'greenhouse': {
      const urls = ['https://boards-api.greenhouse.io', 'https://boards-api.eu.greenhouse.io'].map(
        (h) => `${h}/v1/boards/${slug}/jobs?content=true`
      )
      return eu ? urls.reverse() : urls
    }
    case 'lever': {
      const urls = ['https://api.lever.co', 'https://api.eu.lever.co'].map((h) => `${h}/v0/postings/${slug}?mode=json`)
      return eu ? urls.reverse() : urls
    }
    case 'ashby':
      return [`https://api.ashbyhq.com/posting-api/job-board/${slug}`]
    case 'recruitee':
      return [`https://${slug}.recruitee.com/api/offers/`]
    case 'workable':
      return [`https://www.workable.com/api/accounts/${slug}?details=true`]
    case 'smartrecruiters':
      return [`https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=100`]
    case 'personio': {
      const urls = ['de', 'com'].map((t) => `https://${slug}.jobs.personio.${t}/xml?language=en`)
      return tld === 'com' ? urls.reverse() : urls
    }
    case 'teamtailor':
      return [`https://${slug}.teamtailor.com/jobs.rss?per_page=200`]
    default:
      return []
  }
}

// Verified Belgian tech companies with public job boards (Dec 2026).
export const DEFAULT_COMPANIES = [
  { name: 'Collibra', url: 'https://job-boards.greenhouse.io/collibra' },
  { name: 'Qover', url: 'https://jobs.lever.co/Qover' },
  { name: 'In The Pocket', url: 'https://job-boards.greenhouse.io/inthepocket' },
  { name: 'Showpad', url: 'https://job-boards.greenhouse.io/showpad' },
  { name: 'Guardsquare', url: 'https://job-boards.greenhouse.io/guardsquare' },
  { name: 'Deliverect', url: 'https://jobs.lever.co/deliverect' }
]
