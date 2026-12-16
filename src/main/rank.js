import { normalize, containsTerm } from './text.js'

const JUNIOR = /\b(junior|jr\.?|graduate|entry[\s-]?level|trainee|starter|starting|young graduate|no experience|internship|intern|apprentice)\b/i
const SENIOR_TITLE = /\b(senior|sr\.?|lead|principal|staff|head of|architect|manager|director|expert)\b/i

// Years of experience an ad asks for: "3+ years of experience", "2-4 yrs
// experience", "at least two years in software development", "no experience
// needed". The number only counts when experience words are close by, so
// "20 years of history" or "a 2-year contract" are ignored.
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const NUM = `(\\d{1,2}|${Object.keys(NUMBER_WORDS).join('|')})`
const YEARS = new RegExp(`${NUM}(?:\\s*(?:-|–|to)\\s*${NUM})?\\s*\\+?\\s*(?:years?|yrs?|jaar|ans|années)\\b`, 'gi')
const EXPERIENCE_NEAR = /experience|experienced|ervaring|expérience|professional|working|hands-on|track record|in (a )?(similar|software|web|it|the field|development|front|back|full)/i
const NOT_EXPERIENCE = /\b(history|founded|ago|old|anniversary|contract|duration|warranty|guarantee|in business|existence)\b/i
const NICE_TO_HAVE = /\b(is a plus|a plus|nice to have|bonus|an asset|advantage|preferred)\b/i
// The company talking about itself: "we bring 10 years of experience".
const ABOUT_US = /\b(we (have|bring|offer)|our (consultants|team|experts|company|people))\b/i
const NO_EXPERIENCE = /\bno (prior |previous |professional |relevant )?experience (is )?(required|needed|necessary)\b|\b(0|zero)\s*(?:-|–|to)\s*[12]\s*years?\b|\bno experience\b/gi
// Inside brackets it is usually about one tool: "(training provided, no experience required)".
const insideBrackets = (text, index) => text.lastIndexOf('(', index) > text.lastIndexOf(')', index)
const saysNoExperience = (text) => [...text.matchAll(NO_EXPERIENCE)].some((m) => !insideBrackets(text, m.index))
const toNumber = (n) => (n ? NUMBER_WORDS[n.toLowerCase()] ?? Number(n) : null)

export function experienceAsked(text = '') {
  const t = String(text)
  let best = null
  for (const m of t.matchAll(YEARS)) {
    const min = toNumber(m[1])
    const max = toNumber(m[2])
    if (!(min >= 0 && min <= 20) || (max != null && !(max > min && max <= 25))) continue
    const around = t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60)
    // Rest of the sentence, and its first 40 characters.
    const sentence = t.slice(m.index + m[0].length, m.index + m[0].length + 70).split(/[.;!?\n]/)[0]
    const after = sentence.slice(0, 40)
    const before = t.slice(Math.max(0, m.index - 25), m.index)
    if (!EXPERIENCE_NEAR.test(around) || NOT_EXPERIENCE.test(after) || NICE_TO_HAVE.test(after)) continue
    if (ABOUT_US.test(before) || ABOUT_US.test(sentence)) continue
    if (!best || min > best.min) best = { min, max }
  }
  if (best && best.min > 0) {
    return { ...best, label: best.max ? `${best.min}-${best.max} yrs` : `${best.min}+ yrs` }
  }
  if (best || saysNoExperience(t)) return { min: 0, max: best?.max ?? null, label: best?.max ? `0-${best.max} yrs` : 'No exp.' }
  return null
}

// Place names in English, French, Dutch, German, Spanish, Italian, Polish...
// Matched as whole words; Unicode-aware so "Brüssel" or "Liège" work too.
const placeRegex = (names) => new RegExp(`(?<![\\p{L}\\d])(${names.join('|')})(?![\\p{L}\\d])`, 'iu')

const BRUSSELS = placeRegex([
  'brussels', 'bruxelles', 'brussel', 'brüssel', 'bruselas', 'bruxelas', 'bruksela', 'bruxelles-capitale',
  'ixelles', 'elsene', 'etterbeek', 'schaerbeek', 'schaarbeek', 'anderlecht', 'uccle', 'ukkel', 'woluwe', 'saint-gilles',
  'sint-gillis', 'evere', 'forest', 'vorst', 'jette', 'laeken', 'laken', 'auderghem', 'oudergem', 'molenbeek',
  'koekelberg', 'ganshoren', 'berchem-sainte-agathe', 'watermael-boitsfort', 'watermaal-bosvoorde', 'saint-josse',
  'sint-joost', 'neder-over-heembeek', 'haren', 'zaventem', 'diegem', 'machelen', 'vilvoorde'
])
const BELGIUM = placeRegex([
  'belgium', 'belgique', 'belgi[eë]', 'belgien', 'belgio', 'b[ée]lgica', 'belgia',
  'antwerp', 'antwerpen', 'anvers', 'anversa', 'amberes', 'ghent', 'gent', 'gand', 'gante', 'leuven', 'louvain',
  'lovaina', 'li[eè]ge', 'luik', 'lüttich', 'namur', 'namen', 'mechelen', 'malines', 'bruges', 'brugge', 'brujas',
  'charleroi', 'hasselt', 'kortrijk', 'courtrai', 'mons', 'wavre', 'waver', 'nivelles', 'ottignies',
  'louvain-la-neuve', 'grand-rosi[eè]re', 'ramillies', 'mont-saint-guibert', 'waterloo', "braine-l['’]alleud",
  'braine-le-comte', 'la hulpe', 'rixensart', 'gembloux', 'tournai', 'mouscron', 'la louvi[eè]re', 'verviers',
  'arlon', 'seraing', 'aalst', 'genk', 'ostend', 'oostende', 'ostende', 'roeselare', 'sint-niklaas', 'turnhout',
  'lier', 'beveren', 'dendermonde', 'zellik', 'groot-bijgaarden', 'dilbeek', 'wemmel', 'overijse', 'tervuren'
])
// Country written as a code in a location field: "Grand-Rosière, BE" or "(BEL)".
const BE_CODE = /(?:^|[,(/|·-]\s*)(BE|BEL)\s*(?:$|[,)/|·])/

const REMOTE = /\b(remote|work from home|wfh|anywhere|home[\s-]?based|fully distributed|telework)\b/i

export const TIERS = { brussels: 3, belgium: 2, remote: 1, other: 0 }

export function locationTier(job) {
  // Pages without a location field (generic careers sites): look for a city
  // near the top of the ad text instead.
  const loc = job.location ? `${job.location}` : `${job.title || ''}\n${(job.description || '').slice(0, 1500)}`
  if (BRUSSELS.test(loc)) return 'brussels'
  if (BELGIUM.test(loc) || (job.location && BE_CODE.test(job.location))) return 'belgium'
  if (job.remote || REMOTE.test(loc) || REMOTE.test(job.title || '')) return 'remote'
  return 'other'
}

// Strip seniority/generic words so "Junior Front-End Developer" -> ["frontend"].
export function roleCore(role) {
  return normalize(role)
    .replace(/\b(junior|jr|senior|medior|mid|entry|level|graduate|developer|engineer|dev|programmer|m\/f\/x|m\/f|h\/f)\b/g, ' ')
    .split(/[^a-z0-9+#]+/)
    .filter((w) => w.length > 1)
}

export function matchesRole(job, roles = []) {
  const title = normalize(job.title)
  if (!/(develop|engineer|programm|dev\b|coder|software|web)/.test(title)) return false
  if (!roles.length) return true
  return roles.some((role) => {
    const core = roleCore(role)
    if (!core.length) return true
    return core.every((w) => title.includes(w))
  })
}

export function scoreJob(job, profile) {
  const skills = profile.skills || []
  const text = normalize(`${job.title}\n${job.description}`)

  const matchedSkills = skills.filter((s) => containsTerm(text, s))
  const missingSkills = skills.filter((s) => !matchedSkills.includes(s))

  // Skill overlap: up to 60 points. Capped at 6 matches so a long skills list
  // doesn't make every job look weak.
  const skillTarget = Math.min(skills.length || 1, 6)
  let score = Math.min(matchedSkills.length / skillTarget, 1) * 60

  const reasons = []
  if (matchesRole(job, profile.roles)) { score += 20; reasons.push('Matches a role you want') }

  const junior = JUNIOR.test(job.title) || JUNIOR.test(job.description || '')
  if (junior) { score += 20; reasons.push('Junior / entry level') }

  if (SENIOR_TITLE.test(job.title) && !JUNIOR.test(job.title)) { score -= 30; reasons.push('Senior title') }
  const experience = experienceAsked(job.description || '')
  if (experience?.min >= 5) { score -= 25; reasons.push('Asks for 5+ years') }
  else if (experience?.min >= 3 && !junior && profile.experience !== '3+') { score -= 10; reasons.push('Asks for 3-4 years') }

  // Exclude words: in the title the job is removed (see scan.js); only in the
  // ad text it is kept but pushed down, since junior ads often say things like
  // "learn from our senior team".
  const title = normalize(job.title)
  let excludedBy = null
  for (const word of profile.excludeKeywords || []) {
    if (!word) continue
    if (containsTerm(title, word)) { excludedBy = word; break }
    if (containsTerm(text, word)) { score -= 40; reasons.push(`Mentions "${word}"`) }
  }

  const tier = locationTier(job)
  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    matchedSkills,
    missingSkills,
    tier,
    reasons,
    excludedBy,
    experience
  }
}

// Brussels first, then Belgium, then remote; inside each group best score first.
export function compareJobs(a, b) {
  return (
    TIERS[b.tier] - TIERS[a.tier] ||
    b.score - a.score ||
    new Date(b.postedAt || 0) - new Date(a.postedAt || 0)
  )
}
