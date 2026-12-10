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

1. **Fetch** from every enabled source. Jooble runs one search per role in your profile; company pages are read once each.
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
| [Jooble](https://be.jooble.org/api/about) | Free, 100 requests/day | Ask for a **Belgium** key. Aggregates Jobat, Indeed and others. Returns a short preview of each ad. |
| **Company pages** | None | Careers pages of companies you choose. Greenhouse, Lever, Ashby, Recruitee, Workable, SmartRecruiters, Personio, Teamtailor and Workday are read through their public feeds. Any other site (e.g. Odoo) goes through the website reader below. LinkedIn, Indeed and similar boards are refused because their terms forbid it. |
| [Arbeitnow](https://www.arbeitnow.com/blog/job-board-api) | None | EU tech jobs; only Belgian and remote ones are kept. |
| [Remotive](https://remotive.com/remote-jobs/api) | None | Remote software jobs open to Europe. Cached for 6 hours to respect their limit of a few calls per day. Jobs credited to Remotive with a link back, as their terms ask. |

Adzuna was dropped: its free tier is now only 25 trial calls, then paid.

The Jooble key stays in the local data file. When the same job appears on Jooble and on a company page, the company page version (full text) is kept.

## Website reader (other careers sites)

For any other careers link (e.g. Odoo, Capgemini) the reader tries, in order:
1. a **known platform** behind the page (an embedded Greenhouse board, Workday "Apply" links…), read through its feed
2. the page itself and its **next pages** (page 2, 3…, max 10)
3. a **hidden browser window** for JavaScript sites: it picks out the **JSON job list** the page loads in the background and asks for its next pages the same way, so the filters in your link (location, level…) still apply. Otherwise it reads the links on the finished page
4. the site's **sitemap.xml**, as a last resort

It only opens ads whose title, link text or URL contains one of your roles, skills or a tech word (developer, engineer, frontend…), max 60 per company. Ads are read from their schema.org `JobPosting` data (the format Google for Jobs uses) when present, otherwise from the page heading and text. On JavaScript sites the ads are opened in the hidden browser too; an ad that still can't be read is kept with its title and link, marked "Text not read". After a scan, **Company pages** in the summary shows how each company was read and how many ads matched, or why it failed. Company subdomains count as the same site. robots.txt is respected (wildcards included) and results are cached 12 hours. Sites behind a bot check or a login can't be read.

Workday: the app searches each of your roles (and keeps the filters in the link), then reads only the ads whose title matches.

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
  sources/         one file per job source, each returns the same job shape
src/shared/ats.js  detects the job platform behind a careers URL or page
  sources/webpage.js  website reader (platform, pages, JSON list, sitemap)
  jobjson.js       finds and pages through job lists in a site's JSON
  render.js        hidden browser window, records the JSON a page loads
  robots.js        robots.txt rules
  markup.js        small HTML/XML helpers
  language.js      English-only filter
  rank.js          location tiers and match score
  scan.js          fetch → dedupe → filter → rank → save
  store.js         JSON file storage
  ipc.js           everything the UI can call
src/preload/       exposes window.api to the UI
src/renderer/      React UI (pages/ and components/)
tests/             Vitest tests with sample API responses
```
