import { normalize, containsTerm } from './text.js'

const JUNIOR = /\b(junior|jr\.?|graduate|entry[\s-]?level|trainee|starter|starting|young graduate|no experience|internship|intern|apprentice)\b/i
const SENIOR_TITLE = /\b(senior|sr\.?|lead|principal|staff|head of|architect|manager|director|expert)\b/i
const MANY_YEARS = /\b([5-9]|1[0-9])\s*\+?\s*(years|yrs|jaar|ans)\b|\bminimum (of )?([5-9]|1[0-9]) years\b/i
const SOME_YEARS = /\b([3-4])\s*\+?\s*(years|yrs|jaar|ans)\b/i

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
  if (MANY_YEARS.test(job.description || '')) { score -= 25; reasons.push('Asks for 5+ years') }
  else if (SOME_YEARS.test(job.description || '') && !junior && profile.experience !== '3+') { score -= 10; reasons.push('Asks for 3-4 years') }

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
    excludedBy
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
