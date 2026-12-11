Personal Command Hub — Agent Instructions (AGENTS.md)

This repository contains a personal, Apple Watch-first web dashboard hosted on GitHub Pages and backed by a Google Sheet (Dashboard_Master) via a Google Apps Script Web App (backend/Code.gs).

Read this file first before making any edits.

1. Architecture & File Map

Zero build step—pure static HTML, CSS, and native ES Modules (type="module").

dashboard/
  index.html            # Shell, Chart.js 4.4.3 CDN, 2x2 Hub grid, ES module entrypoint
  styles.css            # OLED true-black theme & all module styles
  js/
    app.js              # DashboardApp controller: routing, per-module cache, header/sync UI
    ApiClient.js        # Apps Script GET client, localStorage cache, preview fallbacks, direct NFL scoreboard fallback
    HealthView.js       # Body (Steps, Active Energy, Exercise Minutes, Weight) & Mind (Screen Time, Reading Time, cumulative Books Completed) charts
    ExerciseView.js     # 5/3/1 Workout calculator (Week/Lift selectors, BW offset, assistance) & Cycle Progress charts
    StocksView.js       # Portfolio & Watchlist (dollar balances hidden by default, auto-relock on leave)
    FantasyView.js      # ESPN Fantasy Football (Hero matchup + win prob, Matchup/League/Scores/Standings tabs; inside Social)
    DiscordView.js      # Live Discord Server Widget presence (active Voice Channels & online/idle/DND friends; inside Social)
backend/
  Code.gs               # Google Apps Script backend (must be manually pasted & redeployed as a new version in Apps Script)


2. Google Sheet (Dashboard_Master) Schemas

Any changes to sheet columns must stay in sync between backend/Code.gs, dashboard/js/ApiClient.js (fallback data), and the corresponding view.

Health: Date | Steps | ActiveEnergy | ExerciseMinutes | Weight | ScreenTimeMinutes | UpdatedAt

Date: YYYY-MM-DD

doPost upserts by Date and must never overwrite existing non-empty fields (especially Weight and ScreenTimeMinutes) with blank values. Blank historical ScreenTimeMinutes cells are omitted from daily averages.

Reading: Month | Time | Books

Manual end-of-month entries. Month accepts Dates or YYYY-MM / "Jan 2026" strings (normalized to YYYY-MM). Time is flexibly parsed into minutes from formats like 12h 30m, 45m, 12:30, Google Sheets durations, or plain minutes. Books stores monthly completed counts (frontend computes cumulative running totals).

Exercise: Day | Title | Type | Name | Weight | SetsReps | BW

Type = "Main" sets the primary lift 1RM (Weight) and optional bodyweight (BW). Frontend computes 90% Training Max rounded to nearest 2.5 lbs (MROUND 2.5) and subtracts BW only for bodyweight lifts (Pull-Ups, Dips, Chin-Ups, etc.).

Type = "Assist" rows become individual assistance cards.

Cycles: Date | PullUpsTM | DipsTM | TargetDays

Tracks 5/3/1 cycle start dates, Training Maxes, and target length (default 21 days) for Cycle Deviation charts.

Stocks: Type | Ticker | Label | Shares | Price | ChangePct

Powered by GOOGLEFINANCE formulas. Type is Holding (or Position) or Watchlist.

ErrorLog: Timestamp | Endpoint | Message (auto-created by Code.gs).

3. Data Flow, Auth & Caching Rules

Auth: Secret token is passed via URL hash (https://<site>/#key=SECRET) so it is never sent to static hosting logs. Without #key=..., the app clears cache and runs in Preview mode using ApiClient.buildFallbackModule().

Per-Module Sync (GET /exec?key=...&module=<name>):

health → { daily, reading } where daily rows are { date, steps, activeEnergy, exerciseMinutes, weight, screenTimeMinutes } and reading rows are { month, readingMinutes, books } (HealthView.setData remains backward-compatible with legacy cached arrays)

exercise → { days, cycles }

stocks → { overview, holdings, watchlist }

fantasy → { week, myMatchup, scoreboard, nflGames, standings }

discord → { configured, serverName, presenceCount, inVoiceCount, voiceChannels, onlineMembers } (powered by Discord's read-only Server Widget JSON API via DISCORD_GUILD_ID in Code.gs)

Caching (localStorage prefix cmd_hub_cache_v1_):

Health and Exercise boot instantly from cache and only fetch if uncached or when the user taps Refresh.

Stocks, Fantasy, and Discord always live-sync when opened (Social sub-hub also refreshes Discord's live online/VC summary on open).

ApiClient.hydrateNflScoreboardIfNeeded() provides a direct CORS fallback to ESPN's public NFL scoreboard if Apps Script's shared IPs are rate-limited.

Apple Shortcuts (POST /exec):

Daily automation / manual Watch sync sends { key, date, steps, activeEnergy, exerciseMinutes, weight, screenTimeMinutes } (or { key, rows: [...] }).

4. Design & Engineering Guardrails

Apple Watch-First Ergonomics: Keep the landing page a clean 2×2 Hub grid (Health, Exercise, Stocks, Social — where Social is an expandable sub-hub housing Discord, Fantasy, and future social/feed apps). Prefer compact 2-tab pill toggles (like Workout | Progress) over long vertical scrolls.

OLED True-Black Palette: Background #000000, cards #1c1c1e, borders/controls #2c2c2e, muted text #8e8e93, accents --orange (#ff9f0a), --red (#ff375f), --green (#30d158), --blue (#0a84ff), --purple (#bf5af2).

Watch Performance: Always set animation: false on Chart.js instances and destroy previous chart instances before re-rendering.

Privacy: Keep StocksView dollar balances hidden by default (valuesVisible = false) and auto-relock on hide(). Never commit real SECRET_KEY, ESPN_LEAGUE_ID, ESPN_S2, ESPN_SWID, or DISCORD_GUILD_ID values into backend/Code.gs.

No Browser Popups: Never use alert(), confirm(), or prompt().

No Build Tooling: Do not introduce npm, Vite, React, Tailwind CLI, or bundlers unless explicitly requested.

5. Deployment Reminders

Frontend (dashboard/): Commit and push to GitHub Pages.

Backend (backend/Code.gs): Remind the user to paste updated code into the Apps Script editor (preserving their SECRET_KEY and ESPN cookies at the top) and deploy via Deploy → Manage deployments → Edit → New version.