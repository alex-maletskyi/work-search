export const TIER_LABEL = { brussels: 'Brussels', belgium: 'Belgium', remote: 'Remote', other: 'Elsewhere' }

export function timeAgo(date) {
  if (!date) return ''
  const days = Math.floor((Date.now() - new Date(date)) / 864e5)
  if (Number.isNaN(days)) return ''
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  return new Date(date).toLocaleDateString('en-GB')
}

export function scoreClass(score) {
  if (score >= 70) return 'score high'
  if (score >= 40) return 'score mid'
  return 'score low'
}
