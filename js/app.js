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
  }

  needsLiveSync(moduleName) {
    if (!this.api.isConfigured()) return false;
    const cached = this.api.getCachedModule(moduleName);
    if (!cached || !cached.syncedAt) return true;
    return (Date.now() - cached.syncedAt) >= this.liveSyncTtlMs;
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
          <div class="soc-wm-foot">${footerLine}</div>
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
          <div class="soc-wm-foot">${dc && dc.configured === false ? "Add DISCORD_GUILD_ID in Code.gs" : "Tap to check who's online"}</div>
        `;
      }
    }

    if (ffCard && this.views.fantasy) {
      const ff = this.views.fantasy.getHubTileData();
      if (ff) {
        const myProb = Math.max(0, Math.min(100, ff.winProb));
        const oppProb = 100 - myProb;
        ffCard.innerHTML = `
          <span class="tile-watermark" style="color: var(--blue);">${fantasyWm}</span>
          <div class="tile-head">
            <span class="tile-kicker" style="color: var(--blue);">FANTASY</span>
            <span class="tile-meta">${ff.week ? `WEEK ${ff.week}` : "ESPN"}</span>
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
            <span class="tile-meta">ESPN</span>
          </div>
          <div class="soc-wm-hero">
            <span class="tile-hero-num is-day">Matchups</span>
          </div>
          <div class="soc-wm-foot">Tap to load live scores &amp; standings</div>
        `;
      }
    }
  }

  renderHubTiles() {
    const wmIcons = {
      health: `<svg width="72" height="72" fill="currentColor" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`,
      exercise: `<svg width="72" height="72" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>`,
      stocks: `<svg width="70" height="70" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 17l6-6 4 4 8-8"/><path stroke-linecap="round" stroke-linejoin="round" d="M17 7h4v4"/></svg>`,
      discord: `<svg width="70" height="70" fill="currentColor" viewBox="0 0 24 24"><path d="M20.317 4.37a19.791 19.791 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 00-.041-.106 13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128 10.2 10.2 0 00.372-.292.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 01.078.01c.12.098.246.198.373.292a.077.077 0 01-.006.127 12.299 12.299 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.028z"/></svg>`,
      fantasy: `<svg width="70" height="70" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="5.5" transform="rotate(-35 12 12)"/><path stroke-linecap="round" d="M9.5 14.5l5-5M10.5 11.5l2 2M12.5 9.5l2 2"/></svg>`
    };

    // 1. HEALTH TILE
    const healthTile = document.getElementById("hubHealthTile");
    if (healthTile) {
      const h = this.views.health.getHubTileData();
      const monthLabel = h ? `${h.monthAbbrev.toUpperCase()} AVG` : "STEPS";
      const stepsVal = h ? h.avgSteps.toLocaleString() : "--";
      const weightHtml = h && h.latestWeight ? `
        <div class="tile-divider-row">
          <span class="tile-wt-val">${h.latestWeight} <span class="tile-wt-unit">lb</span></span>
          ${h.weightDeltaText ? `
            <div class="tile-wt-right">
              <div class="tile-wt-delta ${h.weightDeltaClass}">${h.weightDeltaText}</div>
              <div class="tile-wt-period">past 30d</div>
            </div>
          ` : ""}
        </div>
      ` : `<div class="tile-divider-row"><span class="tile-meta">Steps &amp; vitals</span></div>`;

      healthTile.innerHTML = `
        <span class="tile-watermark" style="color: var(--orange);">${wmIcons.health}</span>
        <div class="tile-head">
          <span class="tile-kicker" style="color: var(--orange);">HEALTH</span>
          <span class="tile-meta">${monthLabel}</span>
        </div>
        <div class="tile-hero-wrap">
          <div class="tile-hero-num">${stepsVal}<span class="tile-hero-unit"> steps / day</span></div>
        </div>
        ${weightHtml}
      `;
    }

    // 2. EXERCISE TILE
    const exTile = document.getElementById("hubExerciseTile");
    if (exTile) {
      const ex = this.views.exercise.getHubTileData();
      const cycleState = ex ? ex.state : "onpace";
      exTile.dataset.cycleState = cycleState;
      const barColor = cycleState === "late" ? "var(--red)" : (cycleState === "warn" ? "var(--orange)" : "var(--green)");
      const badgeCls = cycleState === "late" ? "is-late" : (cycleState === "warn" ? "is-warn" : "is-good");

      exTile.innerHTML = `
        <span class="tile-watermark" style="color: ${barColor};">${wmIcons.exercise}</span>
        <div class="tile-head">
          <span class="tile-kicker" style="color: var(--green);">EXERCISE</span>
          ${ex ? `<span class="tile-pill ${badgeCls}">${ex.badgeText}</span>` : `<span class="tile-meta">5/3/1</span>`}
        </div>
        <div class="tile-hero-wrap">
          ${ex ? `
            <div class="tile-hero-num is-day">Day ${ex.dayNum}<span class="tile-hero-denom"> / ${ex.targetDays}</span></div>
            <div class="tile-hero-sub">${ex.avgDevText}</div>
          ` : `
            <div class="tile-hero-num is-day">5/3/1</div>
            <div class="tile-hero-sub">Tap to view lifts</div>
          `}
        </div>
        <div class="tile-prog-track">
          <div class="tile-prog-fill" style="width: ${ex ? ex.pct : 0}%; background: ${barColor};"></div>
        </div>
      `;
    }

    // 3. STOCKS TILE
    const stkTile = document.getElementById("hubStocksTile");
    if (stkTile) {
      const stk = this.views.stocks.getHubTileData();
      let pctText = "--";
      let pctCls = "";
      if (stk && stk.dayPct !== null) {
        pctText = `${stk.dayPct >= 0 ? "+" : ""}${stk.dayPct.toFixed(2)}%`;
        pctCls = stk.dayPct >= 0 ? "is-good" : "is-warn";
      }

      const moversHtml = stk && stk.movers.length ? `
        <div class="tile-movers">
          ${stk.movers.map(m => {
            const sign = m.changePct >= 0 ? "+" : "";
            const cls = m.changePct >= 0 ? "is-good" : "is-warn";
            return `
              <div class="tile-mover-row">
                <span class="tile-mover-tkr">${this.escapeHtml(m.ticker)}</span>
                <span class="tile-mover-chg ${cls}">${sign}${m.changePct.toFixed(2)}%</span>
              </div>
            `;
          }).join("")}
        </div>
      ` : `<div class="tile-movers"><span class="tile-meta">Tap to load quotes</span></div>`;

      stkTile.innerHTML = `
        <span class="tile-watermark" style="color: var(--purple);">${wmIcons.stocks}</span>
        <div class="tile-head">
          <span class="tile-kicker" style="color: var(--purple);">STOCKS</span>
          <span class="tile-meta">TODAY</span>
        </div>
        <div class="tile-hero-num is-pct ${pctCls}">${pctText}</div>
        ${moversHtml}
      `;
    }

    // 4. SOCIAL TILE (Swappable Discord <-> Fantasy)
    const socTile = document.getElementById("hubSocialTile");
    if (socTile) {
      const isDc = this.socialTileMode === "discord";
      socTile.dataset.socialMode = this.socialTileMode;
      const accent = isDc ? "var(--discord)" : "var(--blue)";
      let bodyHtml = "";

      if (isDc) {
        const dc = this.views.discord.getHubTileData();
        if (dc && dc.configured) {
          const vcCls = dc.inVoiceCount > 0 ? "is-active" : "is-idle";
          bodyHtml = `
            <div class="tile-hero-wrap">
              <div class="tile-hero-num">${dc.presenceCount}<span class="tile-hero-unit"> online</span></div>
              <div class="tile-vc-pill ${vcCls}">
                ${dc.inVoiceCount > 0 ? `<span class="tile-vc-dot"></span>` : ""}${dc.inVoiceCount} in VC
              </div>
            </div>
            <div class="tile-hero-sub is-trunc">${this.escapeHtml(dc.subText)}</div>
          `;
        } else {
          bodyHtml = `
            <div class="tile-hero-wrap">
              <div class="tile-hero-num is-day">Discord</div>
              <div class="tile-hero-sub">${dc && dc.configured === false ? "Setup needed" : "Tap to check"}</div>
            </div>
            <div class="tile-meta">Friends &amp; VC</div>
          `;
        }
      } else {
        const ff = this.views.fantasy.getHubTileData();
        if (ff) {
          const myProb = Math.max(0, Math.min(100, ff.winProb));
          const oppProb = 100 - myProb;
          bodyHtml = `
            <div class="tile-hero-wrap">
              <div class="tile-hero-num is-score">${ff.myScore.toFixed(1)} <span class="tile-hero-denom">– ${ff.oppScore.toFixed(1)}</span></div>
              <div class="tile-hero-sub">Proj <span class="tile-proj-val">${ff.myProj.toFixed(1)} – ${ff.oppProj.toFixed(1)}</span></div>
            </div>
            <div class="tile-win-bar">
              <div class="tile-win-me" style="width: ${myProb}%;"></div>
              <div class="tile-win-opp" style="width: ${oppProb}%;"></div>
            </div>
          `;
        } else {
          bodyHtml = `
            <div class="tile-hero-wrap">
              <div class="tile-hero-num is-day">Fantasy</div>
              <div class="tile-hero-sub">Tap to load scores</div>
            </div>
            <div class="tile-meta">ESPN Matchup</div>
          `;
        }
      }

      socTile.innerHTML = `
        <span class="tile-watermark" style="color: ${accent};">${isDc ? wmIcons.discord : wmIcons.fantasy}</span>
        <div class="tile-head">
          <span class="tile-kicker" style="color: ${accent};">SOCIAL</span>
          <button type="button" data-swap-social class="tile-swap-btn" aria-label="Switch Social tile preview">${isDc ? "⇄ FF" : "⇄ DC"}</button>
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
   */
  async syncModule(moduleName) {
    if (!this.views[moduleName]) return;

    if (this.api.isConfigured()) {
      this.setBadge("Syncing...", "badge-sync");
    }

    const result = await this.api.fetchModule(moduleName);
    this.views[moduleName].setData(result.data);
    this.updateTileSyncLabel(moduleName, result.syncedAt);
    this.renderHubTiles();
    if (moduleName === "discord" || moduleName === "fantasy") {
      this.updateSocialSummaries();
    }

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

    if (this.activeRoute === moduleName) {
      this.views[moduleName].render();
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