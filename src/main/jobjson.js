// Reads job lists out of the JSON a careers page loads in the background.
// A JavaScript job search (e.g. Capgemini's) has to fetch its ads from
// somewhere, almost always as JSON. We don't know the site's format, so we
// look for the array that looks most like a list of job ads, map its items
// with common field names, and work out how to ask for the next page.
import { stripHtml, decodeEntities, normalize } from './text.js'

const TITLE_KEYS = ['title', 'jobTitle', 'job_title', 'jobtitle', 'positionTitle', 'position_title', 'postingTitle', 'name', 'text', 'label', 'displayName', 'heading']
const URL_KEYS = ['url', 'jobUrl', 'job_url', 'absolute_url', 'absoluteUrl', 'applyUrl', 'apply_url', 'hostedUrl', 'canonicalUrl', 'canonical_url', 'permalink', 'link', 'href', 'detailUrl', 'detail_url', 'jobDetailUrl', 'externalUrl', 'externalPath', 'path', 'slug', 'uri']
const ID_KEYS = ['id', 'jobId', 'job_id', 'jobID', 'reqId', 'requisitionId', 'requisition_id', 'postingId', 'ref', 'reference', 'code', 'uuid', 'externalId']
const LOCATION_KEYS = ['location', 'locations', 'locationsText', 'location_name', 'locationName', 'jobLocation', 'job_location', 'city', 'cities', 'place', 'office', 'offices', 'workplace', 'address', 'region', 'country', 'country_name', 'countryName']
const DESCRIPTION_KEYS = ['description', 'jobDescription', 'job_description', 'descriptionHtml', 'descriptionPlain', 'content', 'body', 'details', 'summary', 'shortDescription', 'short_description', 'teaser', 'snippet', 'excerpt', 'intro']
const DATE_KEYS = ['datePosted', 'date_posted', 'postedOn', 'postedDate', 'posted_date', 'postingDate', 'publishedAt', 'published_at', 'publishDate', 'publicationDate', 'createdAt', 'created_at', 'created', 'updatedAt', 'updated_at', 'startDate', 'date']
const REMOTE_KEYS = ['remote', 'isRemote', 'remoteType', 'workplaceType', 'workplace_type', 'telecommuting', 'jobLocationType']
const JOB_WORDS = /job|posting|vacanc|position|requisition|opening|offer|career|role/i

const PAGE_KEYS = ['page', 'pageNumber', 'page_number', 'pageNo', 'pageIndex', 'currentPage', 'current_page', 'p', 'pg', 'paged']
const OFFSET_KEYS = ['offset', 'start', 'from', 'skip', 'startIndex', 'start_index', 'startrow']
const SIZE_KEYS = ['size', 'limit', 'pageSize', 'page_size', 'perPage', 'per_page', 'rows', 'count', 'hitsPerPage', 'num', 'take', 'max']
const TOTAL_KEYS = ['total', 'totalCount', 'total_count', 'totalHits', 'totalResults', 'total_results', 'totalJobs', 'totalItems', 'numFound', 'nbHits', 'hitsCount', 'resultCount', 'count']

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)

// Case-insensitive key lookup: first key from `keys` that the object has.
function pick(obj, keys) {
  if (!isObj(obj)) return undefined
  const lower = new Map(Object.keys(obj).map((k) => [k.toLowerCase(), k]))
  for (const k of keys) {
    const real = lower.get(k.toLowerCase())
    if (real != null && obj[real] != null && obj[real] !== '') return obj[real]
  }
  return undefined
}

// Any value (string, object, array of them) -> readable text.
function asText(v, depth = 0) {
  if (v == null || depth > 3) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) return [...new Set(v.map((x) => asText(x, depth + 1)).filter(Boolean))].join(' / ')
  if (isObj(v)) {
    const named = pick(v, ['name', 'label', 'title', 'text', 'value', 'displayName', 'fullLocation', 'location'])
    if (named != null && typeof named !== 'object') return String(named)
    const parts = pick(v, ['city', 'addressLocality']) || ''
    const region = pick(v, ['region', 'state', 'addressRegion']) || ''
    const country = pick(v, ['country', 'countryName', 'country_name', 'addressCountry']) || ''
    return [parts, region, asText(country, depth + 1)].filter(Boolean).join(', ')
  }
  return ''
}

const titleOf = (item) => {
  const t = pick(item, TITLE_KEYS)
  return typeof t === 'string' ? stripHtml(decodeEntities(t)).replace(/\s+/g, ' ').trim() : ''
}

// How much does this array look like a list of job ads? 0 = not at all.
function scoreList(arr, keyPath) {
  const items = arr.filter(isObj)
  if (!items.length || items.length < arr.length * 0.8) return 0
  const share = (fn) => items.filter(fn).length / items.length
  const titled = share((i) => {
    const t = titleOf(i)
    return t.length > 2 && t.length < 200
  })
  if (titled < 0.7) return 0
  const keys = new Set(items.slice(0, 5).flatMap((i) => Object.keys(i)))
  const signals = [
    JOB_WORDS.test(keyPath) || [...keys].some((k) => JOB_WORDS.test(k)),
    share((i) => pick(i, LOCATION_KEYS) != null) > 0.5,
    share((i) => pick(i, DATE_KEYS) != null) > 0.5,
    share((i) => pick(i, DESCRIPTION_KEYS) != null) > 0.5,
    share((i) => pick(i, URL_KEYS) != null || pick(i, ID_KEYS) != null) > 0.7
  ].filter(Boolean).length
  if (signals < 2) return 0
  return signals * 10 + Math.min(items.length, 50) / 10
}

// The best job list in a JSON response: { items, total, score, path }.
export function findJobList(data) {
  let best = null
  const visit = (node, path, parent, depth) => {
    if (depth > 6 || node == null || typeof node !== 'object') return
    if (Array.isArray(node)) {
      const score = scoreList(node, path)
      if (score && (!best || score > best.score)) {
        const total = Number(pick(parent, TOTAL_KEYS) ?? pick(parent?.meta, TOTAL_KEYS) ?? NaN)
        best = { items: node, total: Number.isFinite(total) ? total : null, score, path }
      }
      // Wrapped items, e.g. [{ data: { title } }] or Elasticsearch hits [{ _source: {...} }]
      if (!score && node.length && isObj(node[0])) {
        const inner = Object.keys(node[0]).find((k) => isObj(node[0][k]) && titleOf(node[0][k]))
        if (inner) {
          const unwrapped = node.map((x) => x?.[inner]).filter(isObj)
          const s = scoreList(unwrapped, `${path}.${inner}`)
          if (s && (!best || s > best.score)) {
            const total = Number(pick(parent, TOTAL_KEYS) ?? NaN)
            best = { items: unwrapped, total: Number.isFinite(total) ? total : null, score: s, path }
          }
        }
      }
      node.slice(0, 3).forEach((x) => visit(x, path, node, depth + 1))
      return
    }
    for (const [k, v] of Object.entries(node)) visit(v, path ? `${path}.${k}` : k, node, depth + 1)
  }
  visit(data, '', null, 0)
  // Elasticsearch style: { hits: { total: { value: 123 } } }
  if (best && best.total == null) {
    const t = data?.hits?.total
    if (typeof t === 'number') best.total = t
    else if (typeof t?.value === 'number') best.total = t.value
  }
  return best
}

function absolute(value, base) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const u = new URL(value.trim(), base)
    return /^https?:$/.test(u.protocol) ? u.toString() : ''
  } catch {
    return ''
  }
}

const toIso = (v) => {
  if (v == null || v === '') return null
  const d = new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

// One JSON job item -> the app's job shape. `url` may be '' when the item only
// has an id; the caller then looks for a matching link on the page.
export function mapJobItem(item, baseUrl) {
  // The link can sit one level down, e.g. { seo: { url: '/en/vacancy/…' } }.
  const nested = Object.values(item)
    .filter(isObj)
    .map((o) => pick(o, URL_KEYS))
    .find((v) => typeof v === 'string' && /^(https?:\/\/|\/)/i.test(v.trim()))
  const top = pick(item, URL_KEYS)
  const rawUrl = typeof top === 'string' && /^(https?:\/\/|\/)/i.test(top.trim()) ? top : nested || top
  const id = pick(item, ID_KEYS)
  const remote = pick(item, REMOTE_KEYS)
  // A bare slug or id is not a link: only accept paths and full URLs.
  const url = typeof rawUrl === 'string' && /^(https?:\/\/|\/)/i.test(rawUrl.trim()) ? absolute(rawUrl, baseUrl) : ''
  return {
    rawId: String(id ?? url ?? titleOf(item)),
    id: id == null ? '' : String(id),
    slug: typeof rawUrl === 'string' && !url ? rawUrl : '',
    title: titleOf(item),
    location: asText(pick(item, LOCATION_KEYS)).replace(/\s+/g, ' ').trim(),
    remote: remote === true || /remote|telecommut/i.test(asText(remote)),
    description: stripHtml(decodeEntities(asText(pick(item, DESCRIPTION_KEYS)))),
    url,
    postedAt: toIso(pick(item, DATE_KEYS))
  }
}

// Ad without its own link: find the link on the rendered page that carries
// its id or slug, or whose text is its title.
export function linkForItem(job, pageLinks) {
  const title = normalize(job.title)
  const hit =
    (job.id && job.id.length > 2 && pageLinks.find((l) => decodeURIComponent(l.url.pathname).includes(job.id))) ||
    (job.slug && pageLinks.find((l) => l.url.pathname.includes(job.slug))) ||
    pageLinks.find((l) => normalize(l.heading || '') === title || normalize(l.text) === title) ||
    (title.length > 12 && pageLinks.find((l) => normalize(l.text).startsWith(title)))
  return hit ? hit.url.toString() : ''
}

// --- paging -----------------------------------------------------------------

function parseBody(postData, contentType = '') {
  if (!postData) return null
  if (/json/i.test(contentType) || /^\s*[{[]/.test(postData)) {
    try {
      return { kind: 'json', data: JSON.parse(postData) }
    } catch {
      return null
    }
  }
  if (/form-urlencoded/i.test(contentType) || /^[\w.%-]+=/.test(postData)) return { kind: 'form', data: new URLSearchParams(postData) }
  return null
}

// Find a paging field in a JSON body (top level or one level down, e.g.
// GraphQL "variables"). Returns [container, key].
function findField(data, keys, depth = 0) {
  if (!isObj(data) || depth > 2) return null
  const lower = new Map(Object.keys(data).map((k) => [k.toLowerCase(), k]))
  for (const k of keys) {
    const real = lower.get(k.toLowerCase())
    if (real != null && /^\d+$/.test(String(data[real]))) return [data, real]
  }
  for (const v of Object.values(data)) {
    const hit = findField(v, keys, depth + 1)
    if (hit) return hit
  }
  return null
}

function findParam(params, keys) {
  const lower = new Map([...params.keys()].map((k) => [k.toLowerCase(), k]))
  for (const k of keys) {
    const real = lower.get(k.toLowerCase())
    if (real != null && /^\d+$/.test(params.get(real))) return real
  }
  return null
}

// Given the request that returned page 1 (url, method, postData, headers) and
// how many items it held, returns pageRequest(n) for n = 1, 2... (0-based
// page index after the first), or null when the request has no paging field.
export function pagingPlan(request, perPage) {
  const url = new URL(request.url)
  const contentType = request.headers?.['Content-Type'] || request.headers?.['content-type'] || ''
  const body = parseBody(request.postData, contentType)

  const make = (setValue) => (n) => {
    const next = new URL(url)
    let postData = request.postData
    if (body?.kind === 'json') {
      const copy = JSON.parse(request.postData)
      setValue({ query: next.searchParams, json: copy }, n)
      postData = JSON.stringify(copy)
    } else if (body?.kind === 'form') {
      const form = new URLSearchParams(request.postData)
      setValue({ query: next.searchParams, form }, n)
      postData = form.toString()
    } else {
      setValue({ query: next.searchParams }, n)
    }
    return { url: next.toString(), method: request.method || 'GET', postData, headers: request.headers || {} }
  }

  // 1. query string
  const qPage = findParam(url.searchParams, PAGE_KEYS)
  const qOffset = findParam(url.searchParams, OFFSET_KEYS)
  const qSize = findParam(url.searchParams, SIZE_KEYS)
  if (qPage) {
    const start = Number(url.searchParams.get(qPage))
    return make(({ query }, n) => query.set(qPage, String(start + n)))
  }
  if (qOffset) {
    const start = Number(url.searchParams.get(qOffset))
    const size = Number(qSize ? url.searchParams.get(qSize) : perPage) || perPage
    return make(({ query }, n) => query.set(qOffset, String(start + n * size)))
  }

  // 2. form body
  if (body?.kind === 'form') {
    const fPage = findParam(body.data, PAGE_KEYS)
    const fOffset = findParam(body.data, OFFSET_KEYS)
    const fSize = findParam(body.data, SIZE_KEYS)
    if (fPage) {
      const start = Number(body.data.get(fPage))
      return make(({ form }, n) => form.set(fPage, String(start + n)))
    }
    if (fOffset) {
      const start = Number(body.data.get(fOffset))
      const size = Number(fSize ? body.data.get(fSize) : perPage) || perPage
      return make(({ form }, n) => form.set(fOffset, String(start + n * size)))
    }
  }

  // 3. JSON body
  if (body?.kind === 'json') {
    const page = findField(body.data, PAGE_KEYS)
    const offset = findField(body.data, OFFSET_KEYS)
    const size = findField(body.data, SIZE_KEYS)
    const pathTo = (target) => {
      // Locate the same container again in a fresh copy of the body.
      const walk = (node, depth) => {
        if (node === target[0]) return []
        if (!isObj(node) || depth > 2) return null
        for (const [k, v] of Object.entries(node)) {
          const rest = walk(v, depth + 1)
          if (rest) return [k, ...rest]
        }
        return null
      }
      return walk(body.data, 0)
    }
    const setIn = (json, path, key, value) => {
      let node = json
      for (const k of path) node = node[k]
      node[key] = typeof node[key] === 'string' ? String(value) : value
    }
    if (page) {
      const path = pathTo(page)
      const start = Number(page[0][page[1]])
      return make(({ json }, n) => setIn(json, path, page[1], start + n))
    }
    if (offset) {
      const path = pathTo(offset)
      const start = Number(offset[0][offset[1]])
      const step = Number(size ? size[0][size[1]] : perPage) || perPage
      return make(({ json }, n) => setIn(json, path, offset[1], start + n * step))
    }
  }
  return null
}

// Headers worth copying when asking for the next page ourselves: the type of
// the body and the site's own public API key headers. Never cookies or logins.
export function replayHeaders(headers = {}) {
  const out = {}
  for (const [k, v] of Object.entries(headers)) {
    const key = k.toLowerCase()
    if (key === 'content-type' || key === 'accept' || (key.startsWith('x-') && !/csrf|xsrf|token|auth|session/.test(key))) out[k] = v
  }
  return out
}

// Items from page 2, 3... have no link on the rendered page. When page-1
// items show that ad links are built from the id alone (e.g.
// "/be-en/jobs/{id}-en_GB"), build the same link for the others.
export function linkTemplate(jobs, pageLinks) {
  let template = null
  for (const job of jobs) {
    if (!job.id || job.id.length < 3) continue
    const link = pageLinks.find((l) => l.url.pathname.split(job.id).length === 2)
    if (!link) continue
    const candidate = link.url.toString().replace(job.id, '{id}')
    // The rest of the link must not depend on the ad (e.g. its title).
    const words = normalize(job.title).split(/[^a-z0-9]+/).filter((w) => w.length > 3)
    if (words.some((w) => normalize(candidate).includes(w))) return null
    if (template && template !== candidate) return null
    template = candidate
  }
  return template
}
