Gemini Project Context

All architecture details, Google Sheet (Dashboard_Master) schemas, Apple Watch Ultra 3 design rules, and deployment notes for this repository live in AGENTS.md.

Please read and follow AGENTS.md before making any edits.

Quick Summary

Stack: Vanilla HTML / CSS / native ES Modules at repo root (index.html, styles.css, js/) + Chart.js CDN + Google Apps Script (backend/Code.gs, gitignored) + Google Sheets + Apple Shortcuts.

Target Device: Apple Watch Ultra 3 & iPhone (OLED true black #000000, Style B frosted-glass Asymmetric Bento Hub, route ambient tints, no build step, animation: false on charts).

Landing Hub: Top Exercise 5/3/1 cycle banner, middle twin Health (latest logged date in header, 30d steps avg + 30d weight trend/sparkline) & Stocks (Day % + last-synced timestamp + HOLDINGS color-dot top 3 + segmented allocation strip) cards with Y-aligned hero numbers and dividers, and bottom swappable Social (Discord/Fantasy, icon-only + timestamp) banner. Hub silently auto-syncs Health (once daily), Stocks (US market hours + post-close catch-up), Discord (when active), and Fantasy (when active during NFL game windows + final-score catch-up) with a 2-minute TTL while keeping Exercise manual-refresh.

Modules:

Health (Body | Mind): Body has a 3-metric current-month switcher (STEPS | ENERGY | ACTIVE) driving 1 Activity chart + dedicated Weight chart; Mind tracks daily Screen Time + unified Reading (Time | Books, Time default; Reading Time plots daily average per month using days elapsed for the current month; Books plots cumulative total).

Exercise (Workout | Progress): Read-only 5/3/1 calculator (90% TM, BW offset for Pull-Ups/Dips, collapsible warm-ups, compact assistance) & Progress (Pull-Ups/Dips TM switcher, Last 10 | All, Cycle Deviation).

Stocks: Portfolio hero with discreet eye-slash privacy lock (dollar totals hidden by default, auto-relock on leave) & unified Holdings | Watchlist card.

Social (Sub-Hub): Expandable Watermark Hero sub-hub containing Discord (Active/Idle/DND strip, Voice Channels, deduplicated Also Online via Server Widget) and Fantasy (live ESPN matchups, win probability, NFL scores, and standings), both sharing a 2-minute auto-sync cooldown with Stocks.
