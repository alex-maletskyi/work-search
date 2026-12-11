// English-only filter without AI: a stopword vote decides the ad's language,
// and regexes catch ads written in English that still require Dutch or French.

const STOPWORDS = {
  en: ['the', 'and', 'you', 'with', 'for', 'our', 'will', 'are', 'your', 'this', 'that', 'have', 'we', 'of', 'to', 'in', 'is', 'as', 'be', 'experience', 'team', 'work'],
  nl: ['de', 'het', 'een', 'en', 'van', 'je', 'jij', 'wij', 'voor', 'met', 'zijn', 'ons', 'onze', 'bent', 'heb', 'hebt', 'naar', 'wat', 'bij', 'ervaring', 'functie', 'kennis'],
  fr: ['le', 'la', 'les', 'des', 'une', 'et', 'vous', 'nous', 'pour', 'avec', 'est', 'dans', 'sur', 'votre', 'notre', 'du', 'au', 'expérience', 'équipe', 'poste', 'connaissance'],
  de: ['der', 'die', 'das', 'und', 'sie', 'wir', 'mit', 'für', 'ist', 'ein', 'eine', 'unser', 'unsere', 'bei', 'auf', 'erfahrung', 'kenntnisse']
}

const SETS = Object.fromEntries(Object.entries(STOPWORDS).map(([k, v]) => [k, new Set(v)]))

export function detectLanguage(text = '') {
  const words = String(text).toLowerCase().match(/[a-zà-ÿ]+/g) || []
  if (words.length < 5) return { lang: 'unknown', confidence: 0 }
  const counts = { en: 0, nl: 0, fr: 0, de: 0 }
  for (const w of words) {
    for (const lang of Object.keys(SETS)) if (SETS[lang].has(w)) counts[lang]++
  }
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1])
  const [best, bestCount] = sorted[0]
  const total = sorted.reduce((s, [, c]) => s + c, 0)
  if (bestCount === 0) return { lang: 'unknown', confidence: 0 }
  return { lang: best, confidence: bestCount / total }
}

const LANG_WORDS = '(dutch|nederlands|flemish|vlaams|french|fran[cç]ais|frans|german|deutsch|n[ée]erlandais)'
const BILINGUAL = /\b(bilingual|bilingue|tweetalig|trilingual|multilingual)\b|\b(fr\s*\/\s*nl|nl\s*\/\s*fr|fr\s*-\s*nl|nl\s*-\s*fr|nl\s*&\s*fr|fr\s*&\s*nl)\b/i
const REQUIRED_NEAR = new RegExp(
  `(fluent|fluency|native|mother tongue|proficien\\w*|excellent|strong|good|perfect|required|mandatory|must|essential|courant|vlot|vloeiend)[^.\\n]{0,60}\\b${LANG_WORDS}\\b` +
  `|\\b${LANG_WORDS}\\b[^.\\n]{0,40}(is |are )?(required|mandatory|a must|essential|needed|necessary|fluent|native)`,
  'i'
)
const OPTIONAL_NEAR = new RegExp(
  `\\b${LANG_WORDS}\\b[^.\\n]{0,40}(is |would be )?(a plus|an asset|an advantage|a bonus|nice to have|beneficial|preferred)` +
  `|(plus|asset|advantage|bonus|nice to have)[^.\\n]{0,30}\\b${LANG_WORDS}\\b`,
  'i'
)

// Returns { english, requiresOtherLanguage, otherLanguageOptional, lang }.
export function checkLanguage(title = '', description = '') {
  const text = `${title}\n${description}`
  const { lang } = detectLanguage(text)
  // Short snippets (some APIs only return ~500 chars) can be "unknown": keep them.
  const english = lang === 'en' || lang === 'unknown'

  // Sentences that mention another language but say it is optional should not count.
  const sentences = text.split(/[.\n;•]/)
  let required = false
  let optional = false
  for (const s of sentences) {
    if (OPTIONAL_NEAR.test(s)) {
      optional = true
      // "Fluent in English and Dutch, French is a plus": the "plus" part only
      // covers its own clause, so check the other clauses on their own.
      if (s.split(/,|\bwhile\b|\bbut\b/).some((c) => !OPTIONAL_NEAR.test(c) && (REQUIRED_NEAR.test(c) || BILINGUAL.test(c)))) required = true
      continue
    }
    if (REQUIRED_NEAR.test(s) || BILINGUAL.test(s)) required = true
  }
  return { english, requiresOtherLanguage: required, otherLanguageOptional: optional, lang }
}
