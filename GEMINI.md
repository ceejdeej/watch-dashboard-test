Gemini Project Context

All architecture details, Google Sheet (Dashboard_Master) schemas, Apple Watch-first design rules, and deployment notes for this repository live in AGENTS.md.

Please read and follow AGENTS.md before making any edits.

Quick Summary

Stack: Vanilla HTML / CSS / native ES Modules (dashboard/) + Chart.js CDN + Google Apps Script (backend/Code.gs) + Google Sheets + Apple Shortcuts.

Target Device: Apple Watch Ultra & iPhone (OLED true black #000000, compact cards, no build step, animation: false on charts).

Modules:

Health (Body | Mind): Body tracks Steps, Active Energy, Exercise Minutes, and Weight; Mind tracks daily Screen Time, monthly Reading Time, and cumulative Books Completed.

Exercise (Workout | Progress): 5/3/1 calculator (90% TM, BW offset for Pull-Ups/Dips) & Cycle Deviation tracking.

Stocks: Portfolio & Watchlist (dollar totals hidden by default).

Social (Sub-Hub): Expandable hub containing Discord (live Voice Channels & online/idle/DND friends via Server Widget) and Fantasy (live ESPN Fantasy Football matchups, win probability, NFL scores, and standings).