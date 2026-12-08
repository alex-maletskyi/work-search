# Work Hunt

A desktop app that scans job sites for **English-speaking junior developer roles**, ranks them against your profile, and keeps track of what you saved, applied to or hid. Built for job hunting in **Brussels / Belgium**, with remote roles as a fallback.

No AI, no tokens, no scraping. It only uses official job APIs, and everything is stored locally.

## Pages

| Page | What it does |
| --- | --- |
| **Search** | "Scan now" pulls fresh ads, filters and ranks them. Cards show match score, matched skills, location and source. Click a card for details and Save / Applied / Hide. |
| **Tracker** | Saved, Applied and Hidden jobs, with notes. Hidden jobs never come back in Search. |
| **Profile** | Skills, roles to look for, location preferences, exclude words, and API keys. |

## How a scan works

1. **Fetch** from every enabled source. Keyed sources run one search per role in your profile.
2. **Dedupe** the same ad posted on several sites (title + company).
3. **English only.** A stopword check drops ads written in Dutch, French or German, and a phrase check drops English ads that *require* Dutch/French ("fluent in Dutch", "bilingual FR/NL"). Ads where Dutch is "a plus" are kept and flagged.
4. **Relevance.** Keeps ads whose title matches one of your roles, or that mention at least 2 of your skills.
5. **Rank.** Brussels first, then the rest of Belgium, then remote. Inside each group by match score (0 to 100):
   - up to 60 for skills mentioned in the ad
   - +20 if the title matches a role you want
   - +20 for junior / graduate / entry level
   - −30 for senior / lead titles, −25 for "5+ years", −10 for "3-4 years"
   - −40 for each exclude word

## Job sources

| Source | Key | Notes |
| --- | --- | --- |
| [Adzuna](https://developer.adzuna.com/signup) | Free (App ID + App Key) | Biggest Belgian coverage. Returns a ~500 char preview of each ad. |
| [Jooble](https://be.jooble.org/api/about) | Free, 100 requests/day | Ask for a **Belgium** key. Aggregates Jobat, Indeed and others. |
| [Arbeitnow](https://www.arbeitnow.com/blog/job-board-api) | None | EU tech jobs; only Belgian and remote ones are kept. |
| [Remotive](https://remotive.com/remote-jobs/api) | None | Remote software jobs open to Europe. Cached for 6 hours to respect their limit of a few calls per day. Jobs credited to Remotive with a link back, as their terms ask. |

Paste keys on the Profile page. They stay in the local data file.

## Run it

Requires Node.js 20+.

```bash
npm install
npm run dev      # start the app (first run downloads Electron, ~100 MB)
npm test         # unit tests for filtering, ranking and scanning
npm run dist     # build an installer into dist/ (fetches electron-builder on demand)
```

Data lives in one JSON file in the app's user-data folder (on Windows `%APPDATA%\work-hunt\work-hunt-data.json`).

## Code map

```
src/main/          Electron main process (Node)
  sources/         one file per job API, each returns the same job shape
  language.js      English-only filter
  rank.js          location tiers and match score
  scan.js          fetch → dedupe → filter → rank → save
  store.js         JSON file storage
  ipc.js           everything the UI can call
src/preload/       exposes window.api to the UI
src/renderer/      React UI (pages/ and components/)
tests/             Vitest tests with sample API responses
```
