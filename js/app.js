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

    this.updateSocialSummaries();

    if (anyCached) {
      this.setBadge("Cached", "badge-ok");
    } else {
      this.setBadge("Ready", "");
    }
  }

  updateSocialSummaries() {
    const discordEl = document.getElementById("socialDiscordSummary");
    if (discordEl && this.views.discord) {
      discordEl.textContent = this.views.discord.getHubSummary();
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
    if (moduleName === "discord") {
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
      hubView.classList.remove("hidden");
      backBtn.classList.add("hidden");
      return;
    }

    if (route === "social") {
      if (socialView) socialView.classList.remove("hidden");
      backBtn.classList.remove("hidden");
      this.updateSocialSummaries();
      if (this.api.isConfigured()) {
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

      // Stocks, Fantasy & Discord always live-sync; Health & Exercise sync only if not yet cached
      if (
        route === "stocks" ||
        route === "fantasy" ||
        route === "discord" ||
        (!cached && this.api.isConfigured())
      ) {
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