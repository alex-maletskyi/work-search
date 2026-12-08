import { useEffect, useState } from 'react'
import TagInput from '../components/TagInput.jsx'

const SKILL_SUGGESTIONS = ['JavaScript', 'TypeScript', 'React', 'Node.js', 'HTML', 'CSS', 'Git', 'SQL', 'Tailwind', 'Next.js', 'Express', 'REST', 'Python', 'Vue', 'Figma', 'Jest']
const ROLE_SUGGESTIONS = ['Front-end Developer', 'Full-stack Developer', 'Web Developer', 'React Developer', 'JavaScript Developer', 'Software Engineer']

const KEY_HELP = {
  adzuna: { url: 'https://developer.adzuna.com/signup', text: 'Free. Sign up, then copy the App ID and App Key.' },
  jooble: { url: 'https://be.jooble.org/api/about', text: 'Free, 100 searches/day. The key arrives by email.' }
}

export default function Profile({ profile, onSaved }) {
  const [form, setForm] = useState(profile)
  const [saved, setSaved] = useState(false)
  const [showKeys, setShowKeys] = useState(false)

  useEffect(() => setForm(profile), [profile])

  const set = (patch) => {
    setForm((f) => ({ ...f, ...patch }))
    setSaved(false)
  }
  const setKey = (patch) => set({ keys: { ...form.keys, ...patch } })
  const setSource = (id, on) => set({ enabledSources: { ...form.enabledSources, [id]: on } })

  const save = async () => {
    onSaved(await window.api.saveProfile(form))
    setSaved(true)
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(profile)

  return (
    <div className="profile-page">
      <header className="page-head">
        <div>
          <h1>Profile</h1>
          <div className="muted small">Used to search and rank jobs. Stored only on this computer.</div>
        </div>
        <button className="btn primary big" onClick={save} disabled={!dirty}>
          {saved && !dirty ? 'Saved ✓' : 'Save profile'}
        </button>
      </header>

      <section className="card">
        <h3>About you</h3>
        <label className="field">
          <span>Name (optional)</span>
          <input value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label className="field">
          <span>Professional experience</span>
          <select value={form.experience} onChange={(e) => set({ experience: e.target.value })}>
            <option value="none">None yet, looking for my first job</option>
            <option value="lt1">Less than 1 year</option>
            <option value="1-2">1 to 2 years</option>
            <option value="3+">3 years or more</option>
          </select>
        </label>
      </section>

      <section className="card">
        <h3>Skills</h3>
        <p className="muted small">Each skill found in an ad raises its match score. Press Enter after each one.</p>
        <TagInput
          value={form.skills}
          onChange={(skills) => set({ skills })}
          placeholder="e.g. React"
          suggestions={SKILL_SUGGESTIONS}
        />
      </section>

      <section className="card">
        <h3>Roles to look for</h3>
        <p className="muted small">Each role is one search per job site. Junior ads are boosted automatically, no need to add "junior".</p>
        <TagInput
          value={form.roles}
          onChange={(roles) => set({ roles })}
          placeholder="e.g. Front-end Developer"
          suggestions={ROLE_SUGGESTIONS}
        />
      </section>

      <section className="card">
        <h3>Location and filters</h3>
        <p className="muted small">Results are always ordered Brussels first, then the rest of Belgium, then remote.</p>
        <label className="check">
          <input type="checkbox" checked={form.includeRemote} onChange={(e) => set({ includeRemote: e.target.checked })} />
          Include remote jobs
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={form.includeOtherCountries}
            onChange={(e) => set({ includeOtherCountries: e.target.checked })}
          />
          Include on-site jobs outside Belgium
        </label>
        <div className="field">
          <span>Exclude ads that mention</span>
          <TagInput
            value={form.excludeKeywords}
            onChange={(excludeKeywords) => set({ excludeKeywords })}
            placeholder="e.g. PHP, SAP, Java"
          />
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h3>Job sources</h3>
          <button className="link" onClick={() => setShowKeys((v) => !v)}>
            {showKeys ? 'Hide keys' : 'Show keys'}
          </button>
        </div>
        <p className="muted small">
          Arbeitnow and Remotive work without a key. Adzuna and Jooble have the most Belgian ads and need a free key.
        </p>

        <div className="source-block">
          <label className="check">
            <input type="checkbox" checked={form.enabledSources.adzuna} onChange={(e) => setSource('adzuna', e.target.checked)} />
            <strong>Adzuna</strong>
          </label>
          <div className="key-row">
            <input
              type={showKeys ? 'text' : 'password'}
              placeholder="App ID"
              value={form.keys.adzunaAppId}
              onChange={(e) => setKey({ adzunaAppId: e.target.value.trim() })}
            />
            <input
              type={showKeys ? 'text' : 'password'}
              placeholder="App Key"
              value={form.keys.adzunaAppKey}
              onChange={(e) => setKey({ adzunaAppKey: e.target.value.trim() })}
            />
          </div>
          <KeyHelp {...KEY_HELP.adzuna} />
        </div>

        <div className="source-block">
          <label className="check">
            <input type="checkbox" checked={form.enabledSources.jooble} onChange={(e) => setSource('jooble', e.target.checked)} />
            <strong>Jooble</strong>
          </label>
          <div className="key-row">
            <input
              type={showKeys ? 'text' : 'password'}
              placeholder="API key"
              value={form.keys.joobleKey}
              onChange={(e) => setKey({ joobleKey: e.target.value.trim() })}
            />
          </div>
          <KeyHelp {...KEY_HELP.jooble} />
        </div>

        <div className="source-block inline">
          <label className="check">
            <input
              type="checkbox"
              checked={form.enabledSources.arbeitnow}
              onChange={(e) => setSource('arbeitnow', e.target.checked)}
            />
            <strong>Arbeitnow</strong> <span className="muted small">EU tech jobs, no key</span>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={form.enabledSources.remotive}
              onChange={(e) => setSource('remotive', e.target.checked)}
            />
            <strong>Remotive</strong> <span className="muted small">remote jobs, no key, refreshed every 6 hours</span>
          </label>
        </div>
      </section>
    </div>
  )
}

function KeyHelp({ url, text }) {
  return (
    <div className="muted small">
      {text}{' '}
      <button className="link" onClick={() => window.api.openExternal(url)}>
        Get a key ↗
      </button>
    </div>
  )
}
