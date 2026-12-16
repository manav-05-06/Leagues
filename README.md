# Matchday Arena

**Live site: [leagues-fb.vercel.app](https://leagues-fb.vercel.app)**

A fast, mobile-first football site: live scores and fixtures for 19 competitions, match centres with expected goals (xG) and win chances, team and player pages, a tactics board, 2D tracking replays, and match alerts that can reach your phone even when the app is closed.

Matchday Arena is an independent fan project. It is not affiliated with or endorsed by ESPN or any league, competition or club.

## Features

- **Scores and fixtures**: day-by-day fixtures across 19 competitions (top five European leagues, Champions, Europa and Conference League, cups, MLS, Saudi Pro League, internationals). League pages show full-season fixtures, tables and player stat leaders.
- **Match centre**: score, scorers, key moments, line-ups, stats, head-to-head and player ratings. Live matches poll for updates and have an animated 2D pitch, with an optional 3D view.
- **Analytics**: xG per shot, shot maps, a goal-mouth view, cumulative xG, pre-match and live win chances, momentum, and a prediction-accuracy report. These come from our own analytics API (`analytics-api/`).
- **Beat the model**: visitors pick results on the predictions page before kick-off and are scored against the model. Picks stay in the browser (`src/ui/beatModel.js`).
- **Teams and players**: team pages with results, fixtures, squad and a fixtures calendar download (`.ics`); player cards; side-by-side player comparison.
- **Saved and alerts**: star matches and follow teams. Alerts (starting soon, kick-off, goals, red cards, full time) appear while the site is open, or as phone notifications when it isn't.
- **Tactics board**: drag players into formations, load a match's real line-up, save boards, share them as a link or export an image.
- **2D replay**: full matches from SkillCorner's open tracking data, with team shape, defensive line and space control.
- **Installable app**: add it to the home screen. Without a connection it still opens and says it's offline; scores need a connection.
- **Search-friendly**: server-rendered page text, share images and sitemaps for match, team, player and league pages.

## Tech stack

- **Frontend:** React 19, Vite 8, React Router 7, TanStack Query, Zustand, three.js (3D pitch only, loaded on demand).
- **Server functions (Vercel):** page text and share images for search engines and link previews (`api/seo/`), and phone notifications (`api/push/`) using Upstash Redis and QStash.
- **Analytics API:** Python, FastAPI (`analytics-api/`, deployed to Render). See [analytics-api/README.md](analytics-api/README.md).

## Project layout

```
src/
  App.jsx          app shell: top bar, routes, popups
  app/             route components, shared fixtures layout, lazily loaded pages
  espn/            ESPN data, by area (matches, players, standings, teams, dates);
                   src/api.js re-exports all of it
  components/      UI, grouped by feature (analytics, alerts, live, match, tactics, replay…)
  pages/           team, player, compare, live, saved, about, privacy
  hooks/           data and browser hooks
  ui/              pure logic (formatting, ratings, alerts, charts…), unit-tested
  seo/             page metadata and server-rendered page text
api/               Vercel functions: seo/ (pages, share images, sitemaps), push/ (notifications)
analytics-api/     Python analytics service
public/            service worker, web app manifest, icons
```

## Getting started

Requires **Node 22** (the version CI and Vercel use). With nvm: `nvm install 22 && nvm use 22`.

```bash
npm install
cp .env.example .env   # then fill in what you need (see below)
npm run dev            # http://localhost:5173
```

The app calls the analytics API at `/api/analytics/...` on its own address. In development Vite forwards that to the API set in `VITE_API_URL`; in production a Vercel rewrite forwards it to Render. Remove that line to use a local backend on `localhost:8000` instead (see the analytics API's README for running it).

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | ESLint |
| `npm test` | All tests: unit, then component |
| `npm run test:unit` | Logic tests (`*.test.js`) with Node's built-in test runner |
| `npm run test:components` | Component tests (`*.test.jsx`) with Vitest, Testing Library and happy-dom |

GitHub Actions runs lint, build and tests for the frontend, and ruff and pytest for the analytics API, on every push to `main` and every pull request.

## Environment variables

All variables are documented in [.env.example](.env.example). In production, set them in Vercel (Settings → Environment Variables).

| Variable | Needed for |
|---|---|
| `VITE_SITE_URL`, `SITE_URL` | Canonical links and sitemaps. Optional: defaults to Vercel's production domain. |
| `VITE_API_URL` | Development only: where `npm run dev` forwards `/api/analytics/...`. Production uses the rewrite in `vercel.json`. |
| `ANALYTICS_API_URL` | The analytics API (xG, predictions) for the server functions. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Phone notifications: keys from `npx web-push generate-vapid-keys`. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Phone notifications: stores each device's subscription and followed teams. |
| `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` | Phone notifications: verifies the 2-minute check comes from QStash. |
| `CRON_SECRET` | Optional: lets another scheduler (or you) trigger the check. |
| `BLOB_STORE_ID` | Feedback attachments: set by Vercel when you connect a private Blob store (see Feedback below). No Blob token is needed. |
| `STATS_SECRET` | Device counts: the password for `/api/visits?key=…` (any long random string). Counting also needs the Upstash Redis variables above. |

Without the notification variables the site still works; only "Turn on phone notifications" reports that it isn't set up.

## Phone notifications

`api/push/tick.js` checks today's matches every 2 minutes and sends goals, kick-offs and results to subscribed devices. Setup:

1. Generate VAPID keys and set the three `VAPID_*` variables.
2. Create a free Upstash Redis database and set its REST URL and token.
3. In Upstash QStash, create a schedule that POSTs to `https://<your-site>/api/push/tick` with cron `*/2 * * * *`, and set the two signing keys.

On iPhone and iPad, notifications work only from the installed app (Add to Home Screen, iOS 16.4+).

## Visitor numbers

Two places, answering different questions:

- **Vercel dashboard → Analytics**: visitors and page views per day, by page type, country, device and referrer. Vercel recognises a visitor only within one day, so over a month a regular visitor counts once per day they came.
- **[/stats](https://leagues-fb.vercel.app/stats)** (`src/pages/StatsPage.jsx`): the same numbers as a page, with a chart and a table. It asks for `STATS_SECRET` once (kept in that browser if you tick “Remember”), isn't linked from the site and isn't indexed.
  Below the chart, for the chosen period: **where visitors came from** (one word per device per day, from `src/ui/trafficSource.js`; share-button links carry `?via=share` so they're recognised even from apps that hide the referrer), the **most-opened matches and teams**, and **what visitors use** (shares, installs, follows, match tabs, phone-alert subscribers). The browser batches these (`src/track.js`; names in `src/ui/siteEvents.js`) and Redis keeps daily totals only.
- **`/api/visits?key=<STATS_SECRET>`** (`api/visits.js`), the raw numbers: how many different devices have ever opened the site (`devicesAllTime`), and per day, devices that used it (`active`) and devices visiting for the first time (`new`), for the last 30 days (`&days=` up to 400). Days are UTC. No device ID exists: each browser remembers only the last day it was counted (`src/visitCount.js`), and Redis holds only totals. A device whose site data is cleared, or a private window, counts as new; one network can add at most 500 a day.

## Feedback

Visitors write to you from **`/feedback`** (linked in the footer; `src/pages/FeedbackPage.jsx`), with one attachment of up to 10 MB if they like. You read, open and delete the messages on **`/stats`**, with the same `STATS_SECRET`. Messages are kept in Redis for a year.

Attachments go straight from the browser to a **private** Vercel Blob store (a Vercel function can't accept more than 4.5 MB) and delete themselves after 90 days. To turn them on: Vercel → Storage → Create → Blob, choose **Private**, connect it to this project, and redeploy. Until then the form still works, without attachments. `api/feedback.js` limits how many messages and files one network, and everyone together, can send in a day.

## Deployment

- **Site and functions:** Vercel. `vercel.json` routes page URLs through `api/seo/page` (server-rendered text for search engines) and configures each function.
- **Analytics API:** Render, via the blueprint in [render.yaml](render.yaml). Visitors reach it through the site: `vercel.json` rewrites `/api/analytics/*` to the Render address (change it there if the API moves), and Vercel's CDN shares each answer among everyone for as long as the API's `Cache-Control` allows ([analytics-api/app/cache_headers.py](analytics-api/app/cache_headers.py)). So a match watched by thousands costs the API a few requests a minute. Render's free plan sleeps after 15 idle minutes; the *Site health* workflow ([.github/workflows/health.yml](.github/workflows/health.yml)) calls it every 10 minutes to keep it awake.

## Data sources and credits

- **ESPN**: scores, fixtures, line-ups, tables, team crests. These are ESPN's public website endpoints, which are undocumented and come with no licence: they can change or be blocked without notice, and ESPN's terms limit them to personal, non-commercial use. A licensed data provider would be needed before any commercial use.
- **StatsBomb open data**: training data for the xG model, credited in the app.
- **SkillCorner open data** (MIT licence): tracking data for the 2D replays.
- **Wikipedia and Wikimedia Commons**: player photos, freely licensed only, with the author and licence credited on each player card.

What the site stores and which services it contacts is described on the in-app privacy page (`/privacy`).

## Maintenance notes

- **Dev server speed:** `vite.config.js` has a dev-only plugin that drops source maps for pre-bundled dependencies. Vite 8 otherwise inlines them, which roughly doubled page load time in development.
- **Share images:** `@vercel/og` is pinned to `0.11.1`. Version `1.0.3` fails in a Vercel function because it doesn't ship the `hb.wasm` file it needs, and `npm audit fix --force` would install a broken 2023 release (`1.0.0`). `package.json` overrides `sharp` to `^0.35.6` for its security fixes. It also overrides the `zod` that `@vercel/blob` brings in, for the same reason. `npm audit` still reports a moderate `satori` issue bundled inside `@vercel/og`; it only affects how text is drawn into these images.
- **Prediction models:** the *Refresh prediction models* workflow ([.github/workflows/refresh-models.yml](.github/workflows/refresh-models.yml)) runs every Tuesday at 04:00 UTC, or on demand from the Actions tab. It fetches the latest results, refits the team ratings, re-runs the accuracy backtest, saves predictions for the next 8 days' matches, and opens a pull request with the new `analytics-api/data/results.db` and `analytics-api/artifacts/*.json`. If the API tests pass, the workflow merges that pull request itself and Render redeploys the API; nothing to do by hand. If a run fails, GitHub emails you and `main` is left unchanged. To run the same refresh locally: `cd analytics-api && uv run python -m training.refresh_all`.
- **Dependency updates:** Dependabot ([.github/dependabot.yml](.github/dependabot.yml)) opens monthly PRs for npm, the analytics API's Python packages (uv) and GitHub Actions. Minor and patch updates are grouped; major ones come one per PR. The `uv` version pinned in the Dockerfile and workflows is updated by hand.
