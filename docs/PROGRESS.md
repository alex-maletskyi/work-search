# Progress

_Last updated: 10 Dec 2026_

## Done
- **v1 app**: Electron + React + Vite. Three pages: Search, Tracker, Profile. Local JSON storage, no AI.
- **Ranking**: Brussels → Belgium → remote, then skill match. Junior bonus, senior / 5+ years penalty.
- **English-only filter**: drops ads in Dutch/French and English ads that require NL/FR.
- **Sources**: Jooble (Belgian key), Company pages, Arbeitnow, Remotive.
- **Company pages**: Greenhouse, Lever, Ashby, Recruitee, Workable, SmartRecruiters, Personio, Teamtailor, Workday. Any other site via the website reader.
- **Website reader**: known platform behind the page → page + next pages (max 10) → hidden browser reading the site's JSON job list (keeps link filters) → sitemap. Opens only ads matching your keywords. (Universal reader on branch `claude/project-thread-t7xz4y`, not merged yet.)
- **Search page**: counts and header follow your filters ("showing 6 of 39"). "Show filtered out" lists every dropped job with the reason.
- **English versions**: the app asks every site for English and prefers English versions of ads (e.g. `/jobs/x` over `/de_DE/jobs/x`).
- **Fixes**: Electron install on npm 12, 0 audit warnings, Jooble 403, Add buttons for tags, exclude words remove jobs by title, same-title ads from one company no longer merged, Belgium/Brussels recognised in other languages (Belgien, Brüssel…) and as "BE".

## In progress
- Universal reader: Alex tests the branch on Odoo, Capgemini, Deloitte, then merge to main.

## Next
- Keyword search in the Search tab (to discuss in detail).

## Known issues
- Jooble only returns a short preview of each ad.
