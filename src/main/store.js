import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_COMPANIES } from '../shared/ats.js'

export const DEFAULT_PROFILE = {
  name: '',
  skills: ['JavaScript', 'React', 'HTML', 'CSS', 'Git'],
  roles: ['Front-end Developer', 'Full-stack Developer'],
  experience: 'none',
  excludeKeywords: [],
  includeRemote: true,
  includeOtherCountries: false,
  companies: DEFAULT_COMPANIES,
  keys: { joobleKey: '' },
  enabledSources: { jooble: true, englishjobs: true, companies: true, arbeitnow: true, remotive: true }
}

const EMPTY = { profile: DEFAULT_PROFILE, jobs: {}, statuses: {}, sourceCache: {}, lastScan: null }

// Tiny JSON file store. Writes go to a temp file first, then rename, so a
// crash mid-write can't corrupt the data file.
export function createStore(dir) {
  const file = path.join(dir, 'work-hunt-data.json')
  let data

  function load() {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
      data = {
        ...EMPTY,
        ...raw,
        profile: {
          ...DEFAULT_PROFILE,
          ...raw.profile,
          keys: { ...DEFAULT_PROFILE.keys, ...raw.profile?.keys },
          enabledSources: { ...DEFAULT_PROFILE.enabledSources, ...raw.profile?.enabledSources }
        }
      }
    } catch {
      data = structuredClone(EMPTY)
    }
    return data
  }

  function save() {
    fs.mkdirSync(dir, { recursive: true })
    const tmp = `${file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2))
    fs.renameSync(tmp, file)
  }

  load()
  return {
    file,
    get: () => data,
    update(fn) {
      fn(data)
      save()
      return data
    }
  }
}
