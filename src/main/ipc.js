import { SOURCES } from './sources/index.js'
import { runScan, getResults, rescore } from './scan.js'

// All renderer -> main calls in one place. Kept free of Electron imports so
// the same handlers can be exercised from tests or a browser preview.
export function createHandlers(store) {
  let scanning = null

  return {
    'profile:get': () => store.get().profile,

    'profile:save': (profile) => {
      store.update((data) => {
        data.profile = profile
      })
      rescore(store)
      return store.get().profile
    },

    'sources:list': () => {
      const { profile } = store.get()
      return SOURCES.map((s) => ({
        id: s.id,
        name: s.name,
        needsKey: s.needsKey,
        configured: s.isConfigured(profile.keys),
        enabled: profile.enabledSources[s.id] !== false
      }))
    },

    'jobs:results': () => getResults(store),

    // Only one scan at a time; a second click joins the running one.
    'jobs:scan': () => {
      scanning ||= runScan(store).finally(() => {
        scanning = null
      })
      return scanning
    },

    'status:set': ({ id, status, job }) => {
      store.update((data) => {
        if (!status) {
          delete data.statuses[id]
          return
        }
        const prev = data.statuses[id] || {}
        const now = new Date().toISOString()
        data.statuses[id] = {
          ...prev,
          status,
          updatedAt: now,
          appliedAt: status === 'applied' ? prev.appliedAt || now : prev.appliedAt,
          job: job || prev.job || data.jobs[id]
        }
      })
      return store.get().statuses[id] || null
    },

    'status:note': ({ id, note }) => {
      store.update((data) => {
        if (data.statuses[id]) data.statuses[id].note = note
      })
      return store.get().statuses[id]
    },

    'tracker:list': () => {
      const { statuses } = store.get()
      return Object.entries(statuses)
        .map(([id, s]) => ({ id, ...s }))
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    }
  }
}
