# Progress

_Last updated: 23 Dec 2026_

## Done
- **v1 app**: Electron + React + Vite. Three pages: Search, Tracker, Profile. Local JSON storage, no AI.
- **Ranking**: Brussels → Belgium → remote, then skill match. Junior bonus, senior / 5+ years penalty.
- **English-only filter**: drops ads in Dutch/French and English ads that require NL/FR.
- **Sources**: Jooble (Belgian key), englishjobs.be, Company pages, Arbeitnow, Remotive.
- **Company pages**: Greenhouse, Lever, Ashby, Recruitee, Workable, SmartRecruiters, Personio, Teamtailor, Workday. Any other site via the website reader.
- **Website reader**: known platform behind the page → page + next pages (max 10) → hidden browser reading the site's JSON job list (keeps link filters) → sitemap. Opens only ads matching your keywords. (Issue #3.)
- **Search page**: counts and header follow your filters ("showing 6 of 39"). "Show filtered out" lists every dropped job with the reason.
- **English versions**: the app asks every site for English and prefers English versions of ads (e.g. `/jobs/x` over `/de_DE/jobs/x`).
- **Fixes**: Electron install on npm 12, 0 audit warnings, Jooble 403, Add buttons for tags, exclude words remove jobs by title, same-title ads from one company no longer merged, Belgium/Brussels recognised in other languages (Belgien, Brüssel…) and as "BE".
- **Reader fixes** (issue #4): ads whose text loads by JavaScript are read in the hidden browser; unreadable ads kept as title + link ("Text not read"); page links used when a JSON list is unusable; per-company status in the scan summary; "English and Dutch, French is a plus" now counts as needing Dutch.
- **Ad titles and locations** (issue #1): logo headings like "Deloitte Home Page" skipped, the job list's title preferred, "Primary Location: …" lines read, ads that redirect to the home page kept as title + link.

- **robots.txt and site links** (issue #9): robots.txt checked against the full link incl. `?…` (Accenture forbids its filtered search); footer/menu and "Privacy statement"-type links no longer taken as ads; pages must read like an ad; ad links keep `?id=`.

- **PwC and EPAM** (issue #11): `.html` link endings no longer match the HTML skill; compressed `.xml.gz` sitemaps read; ad links in list data found more reliably, and list data without ad links falls back to page links and the sitemap.

- **Cache after updates** (issue #13): saved website and Remotive results are dropped when the app's code changes, so fixes show at the next scan.

- **Jooble saved per role** (issue #15): each role's Jooble result is kept 12h, so rescans only call Jooble for new roles (100 calls/day limit).

- **englishjobs.be source** (issue #19): English-only Belgian jobs, no key or daily limit. One search per role (max 3 pages), saved 12h. Short previews only.

- **Years of experience pill** (issue #23): cards show "2+ yrs", "3-5 yrs" or "No exp." when the ad states it. The score uses the same reading.

- **englishjobs.be rate limit** (issue #28): one request at a time with a pause; on "429 Too Many Requests" the app stops, shows the roles already read and reads the rest next scan. Roles with a missing page aren't saved. One failing role no longer hides the others (Jooble too).

## In progress
- Nothing. Issues #1, #3 and #4 merged into main through PR #2 (11 Dec). Tested on Odoo, Capgemini, Deloitte, KPMG.

## Next
- "All ads" search (parked, see reminder at the top of IDEAS.md).

## Known issues
- Jooble and englishjobs.be only return a short preview of each ad.
- Long job lists (e.g. Accenture without filters, ~100 pages): only the first 10 pages are read.
