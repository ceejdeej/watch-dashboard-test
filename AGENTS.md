Personal Command Hub — Agent Instructions (AGENTS.md)

This repository contains a personal, Apple Watch Ultra 3-first web dashboard hosted on GitHub Pages and backed by a Google Sheet (Dashboard_Master) via a Google Apps Script Web App (backend/Code.gs).

Read this file first before making any edits.

1. Architecture & File Map

Zero build step—pure static HTML, CSS, and native ES Modules (type="module"). Frontend files live at the repository root:

./
  index.html            # Shell, Chart.js 4.4.3 CDN, Asymmetric Bento Hub, Social sub-hub, ES module entrypoint
  styles.css            # OLED true-black theme, route ambient tints, Style B frosted Bento Hub, & all module styles
  js/
    app.js              # DashboardApp controller: routing, per-module cache + 2m live-sync TTL, Hub & Social renderers, header/sync UI
    ApiClient.js        # Apps Script GET client, localStorage cache, preview fallbacks, direct NFL scoreboard fallback
    HealthView.js       # Body (3-metric switcher STEPS/ENERGY/ACTIVE + Weight) & Mind (Screen Time + unified Reading Time/Books)
    ExerciseView.js     # 5/3/1 Workout calculator (collapsible warm-ups, compact assistance) & Progress (TM switcher, Last 10/All, Cycle Deviation)
    StocksView.js       # Portfolio hero (discreet eye-slash privacy lock, auto-relock on leave) & inline Holdings | Watchlist card
    FantasyView.js      # ESPN Fantasy Football (Hero matchup + win prob, Lineup/League/NFL/Rank tabs; inside Social)
    DiscordView.js      # Live Discord Server Widget presence (Active/Idle/DND strip, active Voice Channels, deduplicated Also Online; inside Social)
backend/
  Code.gs               # Google Apps Script backend (gitignored locally; must be manually pasted & redeployed as a new version in Apps Script)


2. Google Sheet (Dashboard_Master) Schemas

Any changes to sheet columns must stay in sync between backend/Code.gs, js/ApiClient.js (fallback data), and the corresponding view.

Health: Date | Steps | ActiveEnergy | ExerciseMinutes | Weight | ScreenTimeMinutes | UpdatedAt

Date: YYYY-MM-DD

doPost upserts by Date and must never overwrite existing non-empty fields (especially Weight and ScreenTimeMinutes) with blank values. Blank historical ScreenTimeMinutes cells are omitted from daily averages.

Reading: Month | Time | Books

Monthly entries (manual or via Watch Shortcut POST). Month accepts Dates or YYYY-MM / "Jan 2026" strings (normalized to YYYY-MM). Time is flexibly parsed into minutes from formats like 12h 30m, 45m, 12:30, Watch keypad H.MM shorthand (14.25 -> 14h 25m), Google Sheets durations, or plain minutes. Frontend plots Reading Time as daily average per month (past months ÷ calendar days; current month ÷ days elapsed so far) with monthly totals in tooltips. Books stores monthly completed counts (frontend computes cumulative running totals).

Exercise: Day | Title | Type | Name | Weight | SetsReps | BW

Type = "Main" sets the primary lift 1RM (Weight) and optional bodyweight (BW). Frontend computes 90% Training Max rounded to nearest 2.5 lbs (MROUND 2.5) and subtracts BW only for bodyweight lifts (Pull-Ups, Dips, Chin-Ups, etc.).

Type = "Assist" rows become individual assistance cards/rows.

Cycles: Date | PullUpsTM | DipsTM | TargetDays

Tracks 5/3/1 cycle start dates, Training Maxes, and target length (default 21 days) for Cycle Deviation charts and the Hub Exercise banner.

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

Health and Exercise boot instantly from cache and only fetch if uncached or when the user taps Refresh (Refresh on Hub syncs Health & Exercise; Refresh inside a module syncs that module; Refresh on Social syncs Discord).

Stocks, Fantasy, and Discord auto-sync when opened subject to a 2-minute TTL cooldown (liveSyncTtlMs in js/app.js) to avoid redundant fetches; manual Refresh always forces a live fetch. Social sub-hub also refreshes Discord's live online/VC summary on open (respecting the same 2m TTL).

Landing Hub Background Auto-Sync (autoSyncHubWidgets() on boot, return to Hub, visibilitychange wake, and Social swap — leaves Exercise manual-refresh, deduplicates in-flight fetches, and pulses per-tile "Syncing…"):
- Health: Auto-syncs silently once per calendar day (local date) when cached sync is from a prior day (15m retry backoff on offline failure).
- Stocks (Option A): Auto-syncs during US market hours (Mon–Fri 9:25 AM–4:15 PM ET) with a 2m TTL, plus one post-close catch-up sync if cached before the most recent 4:15 PM ET close.
- Discord: Auto-syncs with a 2m TTL whenever the Hub Social banner is in Discord mode.
- Fantasy (Option A): Auto-syncs with a 2m TTL only when the Hub Social banner is in Fantasy mode AND either an NFL game window is active (Sep–Jan: Sun 12:55–11:45 PM, Mon/Thu 7:55–11:45 PM, Dec/Jan Sat 12:55–11:45 PM ET) or one post-game final-score catch-up is needed.

ApiClient.hydrateNflScoreboardIfNeeded() provides a direct CORS fallback to ESPN's public NFL scoreboard if Apps Script's shared IPs are rate-limited.

Apple Shortcuts (POST /exec):

- Health sync: sends { key, date, steps, activeEnergy, exerciseMinutes, weight, screenTimeMinutes } (or { key, rows: [...] }).
- Reading log (type: "reading"): sends { key, type: "reading", month: "this" | "last" | "YYYY-MM", time, books } to upsertReadingRow(). Non-destructive to blank fields; time supports Watch H.MM keypad shorthand (14.25 -> 14h 25m) or text durations; books supports exact numbers or signed deltas (e.g. "+1"). Returns { status: "ok", summary, ... } for Watch notification confirmation.


4. UI Architecture & Engineering Guardrails

Apple Watch Ultra 3-First Ergonomics:

Landing Hub (#hubView): Asymmetric Bento layout in Style B (module-tinted frosted glass + colored top-edge sheen + inline colored SVG title icons, no corner watermarks):
- Top wide banner: Exercise 5/3/1 cycle progress (Day X/Y · ON PACE or +Xd, progress bar).
- Middle twin cards (Y-aligned hero numbers AND aligned horizontal dividers):
  - Health: Latest logged Health row date in header; rolling 30-day daily step average (steps / day · 30D) on top; 30-day weight trend (↘/↗ delta · 30D, latest weight, and lightweight inline SVG sparkline) below.
  - Stocks: Giant centered portfolio Day % hero (no $ amounts exposed) with subtle `● S&P 500 · +X.X%` benchmark subtitle (color-matched to VOO's allocation segment, falling back to Market Open/Closed if absent) and last-synced timestamp in header; HOLDINGS section with top 3 non-VOO holdings sorted by portfolio size (brand color dots + daily %) and a single segmented portfolio allocation strip below (including VOO).
- Bottom wide banner: Swappable Social tile (icon-only Discord/Fantasy indicator + "SOCIAL" label + last-synced timestamp beside ⇄ FF / ⇄ DC swap toggle persisted in cmd_hub_social_tile_v1).

Module Conventions:
- Health (Body | Mind): Keep compact 2-card layouts per sub-tab, right-stacked controls (‹ Date Range › over W/M/Y or W/M/Y/All or Y/All), full calendar periods plotted, floating tap tooltips (no permanent callout boxes), and inline dashed average lines on bar charts.
- Exercise (Workout | Progress): Read-only gym reference (no rest timers or tap checkboxes), collapsible warm-up sets (collapsed by default), compact unified Assistance card, and Last 10 | All toggle on Progress.
- Stocks: Discreet circular eye-slash privacy toggle via delegated listener on this.container (never tappable dot placeholders), inline Holdings | Watchlist pill toggle inside the list card, tappable %/$ per-share change pills on both Holdings and Watchlist, dollar balances hidden by default (valuesVisible = false) and auto-relocked on hide().
- Social Sub-Hub: Expandable Watermark Hero cards housing Discord, Fantasy, and future social/feed apps.

OLED True-Black Palette & Ambient Tints:
- Background #000000, elevated cards #1b1b1e → #131316, borders/controls #2c2c30, muted text #b2b2bc.
- Accents: --rose (#ff5c7c, Health), --lime (#9ee02e, Exercise), --purple (#bf5af2, Stocks), --discord (#7b88ff text / #5865f2 glass) / --blue (#0a84ff, Social/Fantasy), plus semantic --green (#30d158), --orange (#ff9f0a), --red (#ff375f).
- document.body.dataset.route drives the subtle top radial ambient glow (body::before) and route-matched .page-title color.

Watch Performance: Always set animation: false on Chart.js instances and destroy previous chart instances before re-rendering.

Privacy & Security: Never commit real SECRET_KEY, ESPN_LEAGUE_ID, ESPN_S2, ESPN_SWID, or DISCORD_GUILD_ID values (backend/Code.gs is gitignored).

No Browser Popups: Never use alert(), confirm(), or prompt().

No Build Tooling: Do not introduce npm, Vite, React, Tailwind CLI, or bundlers unless explicitly requested.


5. Deployment Reminders

Frontend (root index.html, styles.css, js/): Commit and push to GitHub Pages.

Backend (backend/Code.gs): Only needed if backend/Code.gs changes—remind the user to paste updated code into the Apps Script editor (preserving SECRET_KEY, ESPN_*, and DISCORD_GUILD_ID at the top) and deploy via Deploy → Manage deployments → Edit → New version.
