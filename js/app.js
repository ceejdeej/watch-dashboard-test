import { ApiClient } from "./ApiClient.js";
import { HealthView } from "./HealthView.js";
import { ExerciseView } from "./ExerciseView.js";
import { StocksView } from "./StocksView.js";
import { FantasyView } from "./FantasyView.js";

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
      fantasy: new FantasyView(document.getElementById("fantasyView"))
    };

    this.routeTitles = {
      hub: "Dashboard",
      health: "Health",
      exercise: "Exercise",
      stocks: "Stocks",
      fantasy: "Fantasy"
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
      backBtn.addEventListener("click", () => this.navigate("hub"));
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
    // Only unlock cached real data when the secret key is present in the URL hash
    if (!this.api.isConfigured()) {
      this.api.clearCache();
      ["health", "exercise", "stocks", "fantasy"].forEach(mod => {
        this.views[mod].setData(this.api.buildFallbackModule(mod));
      });
      this.setBadge("Preview", "");
      return;
    }

    const modules = ["health", "exercise", "stocks", "fantasy"];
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

    if (anyCached) {
      this.setBadge("Cached", "badge-ok");
    } else {
      this.setBadge("Ready", "");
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
      health: "hubHealthSync",
      exercise: "hubExerciseSync",
      stocks: "hubStocksSync",
      fantasy: "hubFantasySync"
    };
    const el = document.getElementById(map[moduleName]);
    if (!el) return;

    if (!syncedAt) {
      el.textContent = "";
      return;
    }

    const d = new Date(syncedAt);
    const isToday = d.toDateString() === new Date().toDateString();
    const label = isToday
      ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      : d.toLocaleDateString([], { month: "short", day: "numeric" });
    el.textContent = label;
  }

  /**
   * Switch visible section between Landing Dashboard and a category module.
   * - Health & Exercise: load from cache if available; fetch only if uncached.
   * - Stocks & Fantasy: always fetch live scores/quotes on open.
   */
  async navigate(route) {
    this.activeRoute = route;
    document.body.dataset.route = route;

    const hubView = document.getElementById("hubView");
    const backBtn = document.getElementById("backBtn");
    const pageTitle = document.getElementById("pageTitle");

    hubView.classList.add("hidden");
    Object.values(this.views).forEach(view => view.hide());

    pageTitle.textContent = this.routeTitles[route] || "Dashboard";

    if (route === "hub") {
      hubView.classList.remove("hidden");
      backBtn.classList.add("hidden");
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

      // Stocks & Fantasy always live-sync; Health & Exercise sync only if not yet cached
      if (route === "stocks" || route === "fantasy" || (!cached && this.api.isConfigured())) {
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