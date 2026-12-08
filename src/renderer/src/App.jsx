import { useCallback, useEffect, useState } from 'react'
import Search from './pages/Search.jsx'
import Profile from './pages/Profile.jsx'
import Tracker from './pages/Tracker.jsx'

const PAGES = [
  { id: 'search', label: 'Search', icon: '⌕' },
  { id: 'tracker', label: 'Tracker', icon: '☰' },
  { id: 'profile', label: 'Profile', icon: '◉' }
]

export default function App() {
  const [page, setPage] = useState('search')
  const [profile, setProfile] = useState(null)
  const [tracker, setTracker] = useState([])

  const refreshTracker = useCallback(() => window.api.listTracker().then(setTracker), [])

  useEffect(() => {
    window.api.getProfile().then(setProfile)
    refreshTracker()
  }, [refreshTracker])

  const counts = {
    saved: tracker.filter((t) => t.status === 'saved').length,
    applied: tracker.filter((t) => t.status === 'applied').length
  }

  if (!profile) return null

  return (
    <div className="app">
      <nav className="sidebar">
        <div className="brand">Work Hunt</div>
        {PAGES.map((p) => (
          <button
            key={p.id}
            className={`nav-item ${page === p.id ? 'active' : ''}`}
            onClick={() => setPage(p.id)}
          >
            <span className="nav-icon">{p.icon}</span>
            {p.label}
            {p.id === 'tracker' && counts.saved + counts.applied > 0 && (
              <span className="nav-badge">{counts.saved + counts.applied}</span>
            )}
          </button>
        ))}
        <div className="sidebar-foot">
          {profile.skills.length} skills · {profile.roles.length} roles
        </div>
      </nav>
      <main className="content">
        {page === 'search' && (
          <Search profile={profile} onTrackerChange={refreshTracker} goToProfile={() => setPage('profile')} />
        )}
        {page === 'tracker' && <Tracker items={tracker} onChange={refreshTracker} />}
        {page === 'profile' && <Profile profile={profile} onSaved={setProfile} />}
      </main>
    </div>
  )
}
