import { ApiClient } from "./ApiClient.js";
import { HealthView } from "./HealthView.js";
import { ExerciseView } from "./ExerciseView.js";
import { StocksView } from "./StocksView.js";
import { FantasyView } from "./FantasyView.js";
import { DiscordView } from "./DiscordView.js";

/**
 * DashboardApp
 * Central controller that manages per-module caching, top-level navigation
 * between category views, and delegates rendering to each domain class.
 */
class DashboardApp {
  constructor() {
    // Replace with your deployed Google Apps Script Web App URL (/exec)
    this.api = new ApiClient("https://script.google.com/macros/s/AKfycby4w7DmzNpS24U2_A0EReCB6xSlbtSc1vAZjlESwEmMSJoC3ZxfUAPVOITL_S4nxGR5/exec");
    this.activeRoute = "hub";

    // Instantiate each domain view controller
    this.views = {
      health: new HealthView(document.getElementById("healthView")),
      exercise: new ExerciseView(document.getElementById("exerciseView")),
      stocks: new StocksView(document.getElementById("stocksView")),
      fantasy: new FantasyView(document.getElementById("fantasyView")),
      discord: new DiscordView(document.getElementById("discordView"))
    };

    this.routeTitles = {
      hub: "Dashboard",
      health: "Health",
      exercise: "Exercise",
      stocks: "Stocks",
      social: "Social",
      discord: "Discord",
      fantasy: "Fantasy"
    };

    this.parentRoutes = {
      discord: "social",
      fantasy: "social"
    };

    this.socialTileStorageKey = "cmd_hub_social_tile_v1";
    this.socialTileMode = this.loadSocialTileMode(); // "discord" | "fantasy"
    this.liveSyncTtlMs = 2 * 60 * 1000; // 2-minute cooldown for auto-syncing live modules
    this.inflightSyncs = new Map(); // Deduplicates concurrent fetches per module
    this.syncingModules = new Set(); // Tracks modules currently refreshing for tile status
    this.lastHealthAutoAttempt = 0; // Prevents rapid retries if offline during daily sync
  }

  needsLiveSync(moduleName) {
    if (!this.api.isConfigured()) return false;
    const cached = this.api.getCachedModule(moduleName);
    if (!cached || !cached.syncedAt) return true;
    return (Date.now() - cached.syncedAt) >= this.liveSyncTtlMs;
  }

  /**
   * Returns current date/time parts in US Eastern Time (America/New_York),
   * automatically accounting for EST/EDT daylight saving transitions.
   */
  getEasternParts(date = new Date()) {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      hour12: false
    });
    const parts = {};
    fmt.formatToParts(date).forEach(p => {
      if (p.type !== "literal") parts[p.type] = p.value;
    });
    const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const hour = Number(parts.hour) % 24;
    const minute = Number(parts.minute);
    return {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
      dow: dayMap[parts.weekday] ?? 0,
      hour,
      minute,
      mins: hour * 60 + minute,
      dayKey: `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`
    };
  }

  /**
   * Returns true if the given US Eastern date falls on a standard NYSE holiday.
   */
  isNyseHoliday(et) {
    const { year, month, day, dow } = et;
    const key = `${month}-${day}`;
    const observed = (m, d) => {
      const dt = new Date(year, m - 1, d);
      const w = dt.getDay();
      if (w === 6) return `${dt.getMonth() + 1}-${dt.getDate() - 1}`; // Sat -> Fri
      if (w === 0) return `${dt.getMonth() + 1}-${dt.getDate() + 1}`; // Sun -> Mon
      return `${m}-${d}`;
    };
    const nthWeekday = (m, targetDow, n) => {
      const firstDow = new Date(year, m - 1, 1).getDay();
      const d = 1 + ((targetDow - firstDow + 7) % 7) + (n - 1) * 7;
      return `${m}-${d}`;
    };
    const lastWeekday = (m, targetDow) => {
      const lastDate = new Date(year, m, 0);
      const d = lastDate.getDate() - ((lastDate.getDay() - targetDow + 7) % 7);
      return `${m}-${d}`;
    };
    // Good Friday (2 days before Gregorian Easter Sunday)
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const mCalc = Math.floor((a + 11 * h + 22 * l) / 451);
    const easterMonth = Math.floor((h + l - 7 * mCalc + 114) / 31);
    const easterDay = ((h + l - 7 * mCalc + 114) % 31) + 1;
    const gf = new Date(year, easterMonth - 1, easterDay - 2);
    const goodFriday = `${gf.getMonth() + 1}-${gf.getDate()}`;

    // Dec 31 observed when Jan 1 of next year falls on Saturday
    const nextJan1Observed = new Date(year + 1, 0, 1).getDay() === 6 ? "12-31" : "";

    if (dow === 0 || dow === 6) return false;
    const holidays = new Set([
      observed(1, 1),          // New Year's Day
      nextJan1Observed,        // Next New Year's Day observed on Fri Dec 31
      nthWeekday(1, 1, 3),     // MLK Day
      nthWeekday(2, 1, 3),     // Presidents' Day
      goodFriday,              // Good Friday
      lastWeekday(5, 1),       // Memorial Day
      observed(6, 19),         // Juneteenth
      observed(7, 4),          // Independence Day
      nthWeekday(9, 1, 1),     // Labor Day
      nthWeekday(11, 4, 4),    // Thanksgiving Day
      observed(12, 25)         // Christmas Day
    ]);
    return holidays.has(key);
  }

  /**
   * Returns true during regular US equity trading hours (Mon-Fri 9:30 AM - 4:00 PM ET, excl. NYSE holidays).
   */
  isUsMarketOpen(now = new Date()) {
    const et = this.getEasternParts(now);
    if (et.dow < 1 || et.dow > 5 || this.isNyseHoliday(et)) return false;
    return et.mins >= (9 * 60 + 30) && et.mins < (16 * 60);
  }

  /**
   * Option A (Stocks): Auto-sync on Hub during US market hours (Mon-Fri 9:25 AM - 4:15 PM ET),
   * or once after the most recent 4:15 PM ET close if cache predates that close.
   */
  shouldAutoSyncStocksOnHub(now = new Date()) {
    if (!this.needsLiveSync("stocks")) return false;
    const cached = this.api.getCachedModule("stocks");
    if (!cached || !cached.syncedAt) return true;

    const etNow = this.getEasternParts(now);
    const etSync = this.getEasternParts(new Date(cached.syncedAt));
    const isTradingDay = etNow.dow >= 1 && etNow.dow <= 5 && !this.isNyseHoliday(etNow);
    const OPEN_MINS = 9 * 60 + 25;   // 9:25 AM ET
    const CLOSE_MINS = 16 * 60 + 15; // 4:15 PM ET (allows 15m Google Finance settle)

    if (isTradingDay && etNow.mins >= OPEN_MINS && etNow.mins <= CLOSE_MINS) {
      return true;
    }

    // Determine the most recent completed trading day's YYYY-MM-DD in ET
    let lastCloseDayKey = etNow.dayKey;
    if (!isTradingDay || etNow.mins < OPEN_MINS) {
      const probe = new Date(now.getTime());
      for (let i = 0; i < 6; i++) {
        probe.setDate(probe.getDate() - 1);
        const p = this.getEasternParts(probe);
        if (p.dow >= 1 && p.dow <= 5 && !this.isNyseHoliday(p)) {
          lastCloseDayKey = p.dayKey;
          break;
        }
      }
    }

    // One-time post-close catch-up if cached quote is older than that session's close
    if (etSync.dayKey < lastCloseDayKey) return true;
    if (etSync.dayKey === lastCloseDayKey && etSync.mins < CLOSE_MINS) return true;
    return false;
  }

  isInNflGameWindow(et) {
    const inSeason = et.month >= 9 || et.month <= 1; // Sep - Jan
    if (!inSeason) return false;
    const SUN_SAT_START = 12 * 60 + 55; // 12:55 PM ET
    const PRIME_START = 19 * 60 + 55;   // 7:55 PM ET
    const NIGHT_END = 23 * 60 + 45;     // 11:45 PM ET

    if (et.dow === 0) return et.mins >= SUN_SAT_START && et.mins <= NIGHT_END;
    if (et.dow === 1 || et.dow === 4) return et.mins >= PRIME_START && et.mins <= NIGHT_END;
    if (et.dow === 6 && (et.month === 12 || et.month === 1)) {
      return et.mins >= SUN_SAT_START && et.mins <= NIGHT_END;
    }
    return false;
  }

  /**
   * Option A (Fantasy): Only auto-sync on Hub when Social tile is set to Fantasy AND
   * either an NFL game window is active or we need one final post-game catch-up sync.
   */
  shouldAutoSyncFantasyOnHub(now = new Date()) {
    if (this.socialTileMode !== "fantasy") return false;
    if (!this.needsLiveSync("fantasy")) return false;

    const etNow = this.getEasternParts(now);
    const inSeason = etNow.month >= 9 || etNow.month <= 1;
    if (!inSeason) return false;

    const cached = this.api.getCachedModule("fantasy");
    if (this.isInNflGameWindow(etNow)) return true;

    // One-time final-score catch-up if last sync occurred during an active game window
    if (cached && cached.syncedAt) {
      const etSync = this.getEasternParts(new Date(cached.syncedAt));
      if (this.isInNflGameWindow(etSync)) return true;
    }
    return false;
  }

  /**
   * Once-daily silent auto-sync for Health on Hub (Exercise stays manual).
   * Fires if Health hasn't synced yet today (local calendar day), with a 15m backoff on failures.
   */
  shouldAutoSyncHealthOnHub(now = new Date()) {
    if (!this.api.isConfigured()) return false;
    if (this.lastHealthAutoAttempt && (now.getTime() - this.lastHealthAutoAttempt) < 15 * 60 * 1000) {
      return false;
    }
    const cached = this.api.getCachedModule("health");
    if (!cached || !cached.syncedAt) return true;
    const syncedDate = new Date(cached.syncedAt);
    return syncedDate.toDateString() !== now.toDateString();
  }

  /**
   * Silently refreshes eligible Hub widgets (Health once daily, Stocks in market hours,
   * active Social mode on 2m TTL / NFL windows) while leaving Exercise manual.
   */
  autoSyncHubWidgets() {
    if (!this.api.isConfigured() || this.activeRoute !== "hub") return;

    if (this.shouldAutoSyncHealthOnHub()) {
      this.lastHealthAutoAttempt = Date.now();
      this.syncModule("health", { silent: true });
    }

    if (this.shouldAutoSyncStocksOnHub()) {
      this.syncModule("stocks", { silent: true });
    }

    if (this.socialTileMode === "discord" && this.needsLiveSync("discord")) {
      this.syncModule("discord", { silent: true });
    } else if (this.shouldAutoSyncFantasyOnHub()) {
      this.syncModule("fantasy", { silent: true });
    }
  }

  formatSyncTimestamp(syncedAt) {
    if (!syncedAt) return "";
    const d = new Date(syncedAt);
    if (isNaN(d.getTime())) return "";
    const isToday = d.toDateString() === new Date().toDateString();
    return isToday
      ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : d.toLocaleDateString([], { month: "short", day: "numeric" });
  }

  renderModuleTimestampHtml(moduleName) {
    if (this.syncingModules.has(moduleName)) {
      return `<span class="tile-ts is-syncing">Syncing…</span>`;
    }
    const cached = this.api.getCachedModule(moduleName);
    const label = cached && cached.syncedAt ? this.formatSyncTimestamp(cached.syncedAt) : "";
    return label ? `<span class="tile-ts">${this.escapeHtml(label)}</span>` : "";
  }

  loadSocialTileMode() {
    try {
      const saved = localStorage.getItem(this.socialTileStorageKey);
      if (saved === "discord" || saved === "fantasy") return saved;
    } catch (e) {
      // Ignore storage errors
    }
    return "discord";
  }

  saveSocialTileMode() {
    try {
      localStorage.setItem(this.socialTileStorageKey, this.socialTileMode);
    } catch (e) {
      // Ignore storage errors
    }
  }

  escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * Bind UI controls and boot instantaneously from localStorage cache
   * (or preview fallback) without firing unnecessary network calls.
   */
  init() {
    document.body.dataset.route = this.activeRoute;
    this.bindEvents();
    this.hydrateFromCache();
    this.autoSyncHubWidgets();
  }

  bindEvents() {
    const backBtn = document.getElementById("backBtn");
    if (backBtn) {
      backBtn.addEventListener("click", () => {
        const parent = this.parentRoutes[this.activeRoute] || "hub";
        this.navigate(parent);
      });
    }

    const refreshBtn = document.getElementById("refreshBtn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => this.handleManualRefresh());
    }

    document.querySelectorAll("[data-route]").forEach(tile => {
      tile.addEventListener("click", () => {
        const route = tile.getAttribute("data-route");
        if (route) this.navigate(route);
      });
      if (tile.tagName !== "BUTTON") {
        tile.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            const route = tile.getAttribute("data-route");
            if (route) this.navigate(route);
          }
        });
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && this.activeRoute === "hub") {
        this.renderHubTiles();
        this.autoSyncHubWidgets();
      }
    });
  }

  hydrateFromCache() {
    const modules = ["health", "exercise", "stocks", "fantasy", "discord"];

    // Only unlock cached real data when the secret key is present in the URL hash
    if (!this.api.isConfigured()) {
      this.api.clearCache();
      modules.forEach(mod => {
        this.views[mod].setData(this.api.buildFallbackModule(mod));
      });
      this.renderHubTiles();
      this.updateSocialSummaries();
      this.setBadge("Preview", "");
      return;
    }

    let anyCached = false;

    modules.forEach(mod => {
      const cached = this.api.getCachedModule(mod);
      if (cached && cached.data) {
        anyCached = true;
        this.views[mod].setData(cached.data);
        this.updateTileSyncLabel(mod, cached.syncedAt);
      } else {
        this.views[mod].setData(this.api.buildFallbackModule(mod));
      }
    });

    this.renderHubTiles();
    this.updateSocialSummaries();

    if (anyCached) {
      this.setBadge("Cached", "badge-ok");
    } else {
      this.setBadge("Ready", "");
    }
  }

  updateSocialSummaries() {
    const dcCard = document.getElementById("socialDiscordCard");
    const ffCard = document.getElementById("socialFantasyCard");

    const discordWm = `<svg width="74" height="74" fill="currentColor" viewBox="0 0 24 24"><path d="M20.317 4.37a19.791 19.791 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 00-.041-.106 13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128 10.2 10.2 0 00.372-.292.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 01.078.01c.12.098.246.198.373.292a.077.077 0 01-.006.127 12.299 12.299 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.028z"/></svg>`;
    const fantasyWm = `<svg width="74" height="74" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="5.5" transform="rotate(-35 12 12)"/><path stroke-linecap="round" d="M9.5 14.5l5-5M10.5 11.5l2 2M12.5 9.5l2 2"/></svg>`;

    if (dcCard && this.views.discord) {
      const dc = this.views.discord.getHubTileData();
      const dcTs = this.renderModuleTimestampHtml("discord");
      if (dc && dc.configured) {
        const vcPill = dc.inVoiceCount > 0
          ? `<span class="tile-vc-pill is-active" style="margin-top:0;"><span class="tile-vc-dot"></span>${dc.inVoiceCount} IN VC</span>`
          : `<span class="tile-meta">0 in VC</span>`;
        const footerLine = dc.vcNames
          ? `In Voice: <span class="soc-wm-em">${this.escapeHtml(dc.vcNames)}</span>`
          : this.escapeHtml(dc.subText);

        dcCard.innerHTML = `
          <span class="tile-watermark" style="color: var(--discord);">${discordWm}</span>
          <div class="tile-head">
            <span class="tile-kicker" style="color: var(--discord);">DISCORD</span>
            ${vcPill}
          </div>
          <div class="soc-wm-hero">
            <span class="tile-hero-num">${dc.presenceCount}</span>
            <span class="tile-hero-unit">online · ${this.escapeHtml(dc.serverName || "Discord")}</span>
          </div>
          <div class="soc-wm-foot-row">
            <span class="soc-wm-foot-text">${footerLine}</span>
            ${dcTs}
          </div>
        `;
      } else {
        dcCard.innerHTML = `
          <span class="tile-watermark" style="color: var(--discord);">${discordWm}</span>
          <div class="tile-head">
            <span class="tile-kicker" style="color: var(--discord);">DISCORD</span>
            <span class="tile-meta">${dc && dc.configured === false ? "Setup" : "Live"}</span>
          </div>
          <div class="soc-wm-hero">
            <span class="tile-hero-num is-day">Discord</span>
          </div>
          <div class="soc-wm-foot-row">
            <span class="soc-wm-foot-text">${dc && dc.configured === false ? "Add DISCORD_GUILD_ID in Code.gs" : "Tap to check who's online"}</span>
            ${dcTs}
          </div>
        `;
      }
    }

    if (ffCard && this.views.fantasy) {
      const ff = this.views.fantasy.getHubTileData();
      const ffTs = this.renderModuleTimestampHtml("fantasy");
      if (ff) {
        const myProb = Math.max(0, Math.min(100, ff.winProb));
        const oppProb = 100 - myProb;
        const wkMeta = ff.week ? `<span class="tile-meta">${ffTs ? "· " : ""}WK ${ff.week}</span>` : (!ffTs ? `<span class="tile-meta">ESPN</span>` : "");
        ffCard.innerHTML = `
          <span class="tile-watermark" style="color: var(--blue);">${fantasyWm}</span>
          <div class="tile-head">
            <span class="tile-kicker" style="color: var(--blue);">FANTASY</span>
            <span class="soc-head-meta">${ffTs}${wkMeta}</span>
          </div>
          <div class="soc-wm-ff-body">
            <div class="tile-hero-num is-day">${ff.myScore.toFixed(1)} <span class="tile-hero-denom">– ${ff.oppScore.toFixed(1)}</span></div>
            <div class="tile-hero-sub">Proj <span class="tile-proj-val">${ff.myProj.toFixed(1)} – ${ff.oppProj.toFixed(1)}</span></div>
          </div>
          <div class="tile-win-bar" style="margin-top: 8px;">
            <div class="tile-win-me" style="width: ${myProb}%;"></div>
            <div class="tile-win-opp" style="width: ${oppProb}%;"></div>
          </div>
        `;
      } else {
        ffCard.innerHTML = `
          <span class="tile-watermark" style="color: var(--blue);">${fantasyWm}</span>
          <div class="tile-head">
            <span class="tile-kicker" style="color: var(--blue);">FANTASY</span>
            <span class="soc-head-meta">${ffTs || `<span class="tile-meta">ESPN</span>`}</span>
          </div>
          <div class="soc-wm-hero">
            <span class="tile-hero-num is-day">Matchups</span>
          </div>
          <div class="soc-wm-foot">Tap to load live scores &amp; standings</div>
        `;
      }
    }
  }

  buildMiniSparklineSvg(values, strokeColor) {
    if (!Array.isArray(values) || values.length < 2) return "";
    const w = 100;
    const h = 24;
    const padY = 3.5;
    const padX = 2.5;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const stepX = (w - padX * 2) / (values.length - 1);

    const pts = values.map((v, i) => {
      const x = padX + i * stepX;
      const norm = (v - min) / span;
      const y = h - padY - norm * (h - padY * 2);
      return [Number(x.toFixed(1)), Number(y.toFixed(1))];
    });

    const lineD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0]},${p[1]}`).join(" ");
    const areaD = `${lineD} L${pts[pts.length - 1][0]},${h} L${pts[0][0]},${h} Z`;
    const last = pts[pts.length - 1];

    return `
      <svg class="hub-wt-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="hubWtSparkGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.34" />
            <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        <path d="${areaD}" fill="url(#hubWtSparkGrad)" />
        <path d="${lineD}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        <ellipse cx="${last[0]}" cy="${last[1]}" rx="2.1" ry="2.6" fill="${strokeColor}" />
      </svg>
    `;
  }

  renderHubTiles() {
    const titleIcons = {
      exercise: `<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>`,
      health: `<svg width="13" height="13" fill="currentColor" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`,
      stocks: `<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 17l6-6 4 4 8-8"/><path stroke-linecap="round" stroke-linejoin="round" d="M17 7h4v4"/></svg>`,
      discord: `<svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M20.317 4.37a19.791 19.791 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 00-.041-.106 13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128 10.2 10.2 0 00.372-.292.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 01.078.01c.12.098.246.198.373.292a.077.077 0 01-.006.127 12.299 12.299 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.028z"/></svg>`,
      fantasy: `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="5.5" transform="rotate(-35 12 12)"/><path stroke-linecap="round" d="M9.5 14.5l5-5M10.5 11.5l2 2M12.5 9.5l2 2"/></svg>`
    };

    // 1. TOP WIDE EXERCISE BANNER
    const exTile = document.getElementById("hubExerciseTile");
    if (exTile) {
      const ex = this.views.exercise.getHubTileData();
      const cycleState = ex ? ex.state : "onpace";
      exTile.dataset.cycleState = cycleState;
      const barColor = cycleState === "late" ? "var(--red)" : (cycleState === "warn" ? "var(--orange)" : "var(--lime)");
      const statusHtml = ex
        ? `<span class="hub-ex-status" style="color: ${barColor};"><span class="hub-ex-days">Day ${ex.dayNum}/${ex.targetDays}</span> · ${ex.badgeText}</span>`
        : `<span class="tile-meta">Tap to view lifts</span>`;

      exTile.innerHTML = `
        <div class="tile-head">
          <span class="tile-kicker is-inline" style="color: ${barColor};">
            <span class="tile-title-icon">${titleIcons.exercise}</span>EXERCISE · 5/3/1
          </span>
          ${statusHtml}
        </div>
        <div class="tile-prog-track is-banner">
          <div class="tile-prog-fill" style="width: ${ex ? ex.pct : 0}%; background: ${barColor};"></div>
        </div>
      `;
    }

    // 2. MIDDLE-LEFT HEALTH TILE (30d Steps Avg + 30d Weight Trend)
    const healthTile = document.getElementById("hubHealthTile");
    if (healthTile) {
      const h = this.views.health.getHubTileData();
      const stepsVal = h ? h.avgSteps.toLocaleString() : "--";
      let weightSectionHtml = `
        <div class="hub-mid-section">
          <div class="hub-sub-head">
            <span class="hub-sub-kicker">WEIGHT</span>
          </div>
          <div class="tile-meta" style="margin-top: 4px;">No recent data</div>
        </div>
      `;

      if (h && h.latestWeight) {
        const trendHtml = h.weightDeltaNum
          ? `<div class="hub-wt-trend ${h.weightDeltaClass}">${h.weightDeltaArrow} ${h.weightDeltaNum} <span class="hub-wt-unit">lb</span><span class="hub-wt-tag">· 30D</span></div>`
          : `<div class="hub-wt-trend is-neutral">${h.latestWeight} <span class="hub-wt-unit">lb</span></div>`;
        const sparkColor = h.weightDeltaClass === "is-good"
          ? "#30d158"
          : (h.weightDeltaClass === "is-warn" ? "#ff375f" : "#ff5c7c");
        const sparkSvg = this.buildMiniSparklineSvg(h.weightSeries, sparkColor);
        weightSectionHtml = `
          <div class="hub-mid-section hub-wt-section">
            <div>
              <div class="hub-sub-head">
                <span class="hub-sub-kicker">WEIGHT</span>
                <span class="hub-sub-val">${h.latestWeight} lb</span>
              </div>
              ${trendHtml}
            </div>
            ${sparkSvg}
          </div>
        `;
      }

      const healthDateHtml = this.syncingModules.has("health")
        ? `<span class="tile-ts is-syncing">Syncing…</span>`
        : (h && h.latestDateLabel ? `<span class="tile-ts">${this.escapeHtml(h.latestDateLabel)}</span>` : "");

      healthTile.innerHTML = `
        <div class="tile-head">
          <span class="tile-kicker is-inline" style="color: var(--rose);">
            <span class="tile-title-icon">${titleIcons.health}</span>HEALTH
          </span>
          ${healthDateHtml}
        </div>
        <div class="hub-hero-center">
          <div class="hub-big-num">${stepsVal}</div>
          <div class="hub-big-sub">steps / day <span class="hub-sub-dot">·</span> 30D</div>
        </div>
        ${weightSectionHtml}
      `;
    }

    // 3. MIDDLE-RIGHT STOCKS TILE (Giant Day % + Top 3 Holdings by Size %)
    const stkTile = document.getElementById("hubStocksTile");
    if (stkTile) {
      const stk = this.views.stocks.getHubTileData();
      let pctHtml = "--";
      let pctCls = "";
      if (stk && stk.dayPct !== null) {
        const sign = stk.dayPct >= 0 ? "+" : "";
        const numStr = stk.dayPct.toFixed(2);
        const fullStr = `${sign}${numStr}%`;
        pctHtml = `${sign}${numStr}<span class="hub-pct-sym">%</span>`;
        pctCls = `${stk.dayPct >= 0 ? "is-good" : "is-warn"}${fullStr.length >= 7 ? " is-long" : ""}`;
      }

      const allocHtml = stk && stk.allocation && stk.allocation.length ? `
        <div class="hub-alloc-bar" aria-hidden="true">
          ${stk.allocation.map(seg => `
            <div class="hub-alloc-seg" style="width: ${seg.weightPct}%; background: ${seg.color};"></div>
          `).join("")}
        </div>
      ` : "";

      const holdingsVisualHtml = stk && stk.movers.length ? `
        <div class="hub-mid-section hub-stk-section">
          <div>
            <div class="hub-sub-head hub-stk-head">
              <span class="hub-sub-kicker">HOLDINGS</span>
            </div>
            <div class="hub-stk-list">
              ${stk.movers.map(m => {
                const sign = m.changePct >= 0 ? "+" : "";
                const cls = m.changePct >= 0 ? "is-good" : "is-warn";
                return `
                  <div class="hub-stk-row">
                    <span class="hub-stk-left">
                      <span class="hub-stk-dot" style="background: ${m.color};"></span>
                      <span class="hub-stk-tkr">${this.escapeHtml(m.ticker)}</span>
                    </span>
                    <span class="hub-stk-chg ${cls}">${sign}${m.changePct.toFixed(1)}%</span>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
          ${allocHtml}
        </div>
      ` : `
        <div class="hub-mid-section">
          <div class="hub-sub-head hub-stk-head">
            <span class="hub-sub-kicker">HOLDINGS</span>
          </div>
          <div class="tile-meta">Tap to load quotes</div>
        </div>
      `;

      const stkTs = this.renderModuleTimestampHtml("stocks");
      const marketOpen = this.isUsMarketOpen();
      let stkSubHtml = `<div class="hub-big-sub ${marketOpen ? "is-mkt-open" : ""}">${marketOpen ? `<span class="hub-mkt-dot"></span>Market Open` : "Market Closed"}</div>`;
      if (stk && stk.benchmark) {
        const bm = stk.benchmark;
        const bmSign = bm.changePct >= 0 ? "+" : "";
        const bmCls = bm.changePct >= 0 ? "is-good" : "is-warn";
        stkSubHtml = `<div class="hub-big-sub is-sp-bench"><span class="hub-stk-dot" style="background: ${bm.color};"></span><span>${this.escapeHtml(bm.label)}</span><span class="hub-sub-dot">·</span><span class="hub-sp-pct ${bmCls}">${bmSign}${bm.changePct.toFixed(1)}%</span></div>`;
      }
      stkTile.innerHTML = `
        <div class="tile-head">
          <span class="tile-kicker is-inline" style="color: var(--purple);">
            <span class="tile-title-icon">${titleIcons.stocks}</span>STOCKS
          </span>
          ${stkTs}
        </div>
        <div class="hub-hero-center">
          <div class="hub-big-num is-pct ${pctCls}">${pctHtml}</div>
          ${stkSubHtml}
        </div>
        ${holdingsVisualHtml}
      `;
    }

    // 4. BOTTOM WIDE SOCIAL BANNER (Swappable Discord <-> Fantasy; icon indicates mode)
    const socTile = document.getElementById("hubSocialTile");
    if (socTile) {
      const isDc = this.socialTileMode === "discord";
      socTile.dataset.socialMode = this.socialTileMode;
      const accent = isDc ? "var(--discord)" : "var(--blue)";
      let bodyHtml = "";

      if (isDc) {
        const dc = this.views.discord.getHubTileData();
        if (dc && dc.configured) {
          const vcText = dc.inVoiceCount > 0
            ? (dc.vcNames ? `${dc.inVoiceCount} VC · ${this.escapeHtml(dc.vcNames)}` : `${dc.inVoiceCount} in VC`)
            : "0 in VC";
          const vcPill = dc.inVoiceCount > 0
            ? `<span class="hub-soc-vc is-active"><span class="tile-vc-dot"></span><span class="hub-soc-vc-text">${vcText}</span></span>`
            : `<span class="hub-soc-vc is-idle">${vcText}</span>`;
          bodyHtml = `
            <div class="hub-soc-row">
              <div class="hub-soc-main">
                <span class="hub-soc-num">${dc.presenceCount}</span>
                <span class="hub-soc-unit">online</span>
              </div>
              ${vcPill}
            </div>
          `;
        } else {
          bodyHtml = `
            <div class="hub-soc-row">
              <div class="hub-soc-main">
                <span class="hub-soc-num is-sm">${dc && dc.configured === false ? "Setup" : "Tap to check"}</span>
              </div>
              <span class="tile-meta">Friends &amp; VC</span>
            </div>
          `;
        }
      } else {
        const ff = this.views.fantasy.getHubTileData();
        if (ff) {
          const myProb = Math.max(0, Math.min(100, ff.winProb));
          const oppProb = 100 - myProb;
          bodyHtml = `
            <div class="hub-soc-row">
              <div class="hub-soc-score">${ff.myScore.toFixed(1)} <span class="hub-soc-denom">– ${ff.oppScore.toFixed(1)}</span></div>
              <span class="hub-soc-proj">Proj ${ff.myProj.toFixed(0)}–${ff.oppProj.toFixed(0)}</span>
            </div>
            <div class="tile-win-bar is-banner">
              <div class="tile-win-me" style="width: ${myProb}%;"></div>
              <div class="tile-win-opp" style="width: ${oppProb}%;"></div>
            </div>
          `;
        } else {
          bodyHtml = `
            <div class="hub-soc-row">
              <span class="hub-soc-num is-sm">Tap to load scores</span>
              <span class="tile-meta">ESPN Matchup</span>
            </div>
          `;
        }
      }

      const socTs = this.renderModuleTimestampHtml(isDc ? "discord" : "fantasy");
      socTile.innerHTML = `
        <div class="tile-head">
          <span class="tile-kicker is-inline" style="color: ${accent};">
            <span class="tile-title-icon">${isDc ? titleIcons.discord : titleIcons.fantasy}</span>SOCIAL
          </span>
          <div class="hub-soc-head-right">
            ${socTs}
            <button type="button" data-swap-social class="tile-swap-btn" aria-label="Switch Social tile preview">${isDc ? "⇄ FF" : "⇄ DC"}</button>
          </div>
        </div>
        ${bodyHtml}
      `;

      const swapBtn = socTile.querySelector("[data-swap-social]");
      if (swapBtn) {
        swapBtn.addEventListener("click", e => {
          e.stopPropagation();
          this.socialTileMode = this.socialTileMode === "discord" ? "fantasy" : "discord";
          this.saveSocialTileMode();
          this.renderHubTiles();
          this.autoSyncHubWidgets();
        });
      }
    }
  }

  async handleManualRefresh() {
    const btn = document.getElementById("refreshBtn");
    const icon = document.getElementById("refreshIcon");
    btn.disabled = true;
    icon.classList.add("spinning");

    try {
      if (this.activeRoute === "hub") {
        await this.syncModule("health");
        await this.syncModule("exercise");
      } else if (this.activeRoute === "social") {
        await this.syncModule("discord");
      } else {
        await this.syncModule(this.activeRoute);
      }
    } finally {
      setTimeout(() => {
        icon.classList.remove("spinning");
        btn.disabled = false;
      }, 450);
    }
  }

  /**
   * Fetches a single module on demand, updates cache & tile timestamp,
   * and re-renders that module if currently active.
   * Deduplicates concurrent in-flight fetches; silent background syncs keep
   * the top header badge quiet and show a subtle per-tile "Syncing…" state.
   */
  async syncModule(moduleName, { silent = false } = {}) {
    if (!this.views[moduleName]) return;

    if (this.inflightSyncs.has(moduleName)) {
      if (!silent && this.api.isConfigured()) {
        this.setBadge("Syncing...", "badge-sync");
      }
      const sharedResult = await this.inflightSyncs.get(moduleName);
      if (!silent && sharedResult) {
        this.applyBadgeFromResult(sharedResult);
      }
      if (this.activeRoute === moduleName) {
        this.views[moduleName].render();
      }
      return sharedResult;
    }

    if (!silent && this.api.isConfigured()) {
      this.setBadge("Syncing...", "badge-sync");
    }

    this.syncingModules.add(moduleName);
    this.renderHubTiles();
    if (moduleName === "discord" || moduleName === "fantasy") {
      this.updateSocialSummaries();
    }

    const promise = (async () => {
      try {
        const result = await this.api.fetchModule(moduleName);
        this.views[moduleName].setData(result.data);
        this.updateTileSyncLabel(moduleName, result.syncedAt);
        return result;
      } finally {
        this.syncingModules.delete(moduleName);
        this.inflightSyncs.delete(moduleName);
      }
    })();

    this.inflightSyncs.set(moduleName, promise);
    const result = await promise;

    this.renderHubTiles();
    if (moduleName === "discord" || moduleName === "fantasy") {
      this.updateSocialSummaries();
    }

    if (!silent) {
      this.applyBadgeFromResult(result);
    }

    if (this.activeRoute === moduleName) {
      this.views[moduleName].render();
    }

    return result;
  }

  applyBadgeFromResult(result) {
    const timeStr = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (result.source === "live") {
      this.setBadge(timeStr, "badge-ok");
    } else if (result.source === "cache-error") {
      this.setBadge(`Err: ${result.error || "Cached"}`, "badge-err");
    } else if (result.source === "error") {
      this.setBadge(`Err: ${result.error || "Sync Failed"}`, "badge-err");
    } else {
      this.setBadge("Preview", "");
    }
  }

  updateTileSyncLabel(moduleName, syncedAt) {
    const map = {
      health: ["hubHealthSync"],
      exercise: ["hubExerciseSync"],
      stocks: ["hubStocksSync"],
      fantasy: ["hubSocialSync", "socialFantasySync"],
      discord: ["hubSocialSync", "socialDiscordSync"]
    };
    const ids = map[moduleName];
    if (!ids) return;

    let label = "";
    if (syncedAt) {
      const d = new Date(syncedAt);
      const isToday = d.toDateString() === new Date().toDateString();
      label = isToday
        ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
        : d.toLocaleDateString([], { month: "short", day: "numeric" });
    }

    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = label;
    });
  }

  /**
   * Switch visible section between Landing Dashboard, Social Sub-Hub, and category modules.
   * - Health & Exercise: load from cache if available; fetch only if uncached.
   * - Stocks, Fantasy & Discord: always fetch live data on open.
   */
  async navigate(route) {
    this.activeRoute = route;
    document.body.dataset.route = route;

    const hubView = document.getElementById("hubView");
    const socialView = document.getElementById("socialView");
    const backBtn = document.getElementById("backBtn");
    const pageTitle = document.getElementById("pageTitle");

    hubView.classList.add("hidden");
    if (socialView) socialView.classList.add("hidden");
    Object.values(this.views).forEach(view => view.hide());

    pageTitle.textContent = this.routeTitles[route] || "Dashboard";

    if (route === "hub") {
      this.renderHubTiles();
      hubView.classList.remove("hidden");
      backBtn.classList.add("hidden");
      this.autoSyncHubWidgets();
      return;
    }

    if (route === "social") {
      if (socialView) socialView.classList.remove("hidden");
      backBtn.classList.remove("hidden");
      this.updateSocialSummaries();
      if (this.needsLiveSync("discord")) {
        await this.syncModule("discord");
      }
      return;
    }

    if (this.views[route]) {
      backBtn.classList.remove("hidden");
      this.views[route].show();

      const cached = this.api.getCachedModule(route);
      if (cached && cached.syncedAt) {
        const t = new Date(cached.syncedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        this.setBadge(t, "badge-ok");
      }

      // Live modules (Stocks, Fantasy, Discord) respect a 2-minute auto-sync cooldown;
      // Health & Exercise sync only if not yet cached. Manual Refresh always forces a fetch.
      const isLiveRoute = route === "stocks" || route === "fantasy" || route === "discord";
      if ((isLiveRoute && this.needsLiveSync(route)) || (!cached && this.api.isConfigured())) {
        await this.syncModule(route);
      }
    }
  }

  setBadge(text, stateClass) {
    const el = document.getElementById("dataModeBadge");
    el.textContent = text;
    el.className = `badge ${stateClass}`.trim();
  }
}

// Boot application once DOM is parsed
const app = new DashboardApp();
app.init();