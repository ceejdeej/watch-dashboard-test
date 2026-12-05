import { ApiClient } from "./ApiClient.js";
import { HealthView } from "./HealthView.js";
import { ExerciseView } from "./ExerciseView.js";
import { StocksView } from "./StocksView.js";
import { FantasyView } from "./FantasyView.js";

/**
 * DashboardApp
 * Central controller that manages data fetching, top-level navigation between
 * category views, and delegates rendering to each domain class.
 */
class DashboardApp {
  constructor() {
    // Paste your deployed Google Apps Script Web App URL inside the quotes below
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
      fantasy: "Fantasy Football"
    };
  }

  /**
   * Bind global navigation/refresh events and load initial dataset.
   */
  async init() {
    this.bindEvents();
    await this.syncAll(false);
  }

  bindEvents() {
    // Landing tile click listeners
    document.querySelectorAll("[data-route]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.navigate(btn.dataset.route);
      });
    });

    // Header Back button
    document.getElementById("backBtn").addEventListener("click", () => {
      this.navigate("hub");
    });

    // Header Refresh button
    document.getElementById("refreshBtn").addEventListener("click", async () => {
      await this.handleManualRefresh();
    });
  }

  async handleManualRefresh() {
    const btn = document.getElementById("refreshBtn");
    const icon = document.getElementById("refreshIcon");
    btn.disabled = true;
    icon.classList.add("spinning");

    await this.syncAll(true);

    setTimeout(() => {
      icon.classList.remove("spinning");
      btn.disabled = false;
    }, 450);
  }

  /**
   * Fetch data via ApiClient and distribute slices to each domain view.
   */
  async syncAll(isManualRefresh) {
    if (isManualRefresh && this.api.isConfigured()) {
      this.setBadge("Syncing...", "badge-sync");
    }

    const result = await this.api.fetchAll();

    // Update badge status
    const timeStr = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (result.source === "live") {
      this.setBadge(`Synced ${timeStr}`, "badge-ok");
    } else if (result.source === "error") {
      this.setBadge("Sync Failed", "badge-err");
    } else {
      this.setBadge(isManualRefresh ? `Refreshed ${timeStr}` : "Preview", "");
    }

    // Push domain payloads to their respective classes
    this.views.health.setData(result.data.health);
    this.views.exercise.setData(result.data.exercise);
    this.views.stocks.setData(result.data.stocks);
    this.views.fantasy.setData(result.data.fantasy);

    // Update landing hub summary tiles
    this.updateLandingSummaries();

    // Re-render active sub-view if user is currently inside one
    if (this.activeRoute !== "hub" && this.views[this.activeRoute]) {
      this.views[this.activeRoute].render();
    }
  }

  updateLandingSummaries() {
    const healthSummary = this.views.health.getHubSummary();
    if (healthSummary) {
      document.getElementById("hubStepsVal").textContent = healthSummary.value;
      document.getElementById("hubStepsSub").textContent = healthSummary.subtitle;
    }
  }

  /**
   * Switch visible section between Landing Dashboard and a category module.
   */
  navigate(route) {
    this.activeRoute = route;

    const hubView = document.getElementById("hubView");
    const backBtn = document.getElementById("backBtn");
    const pageTitle = document.getElementById("pageTitle");

    // Hide all views first
    hubView.classList.add("hidden");
    Object.values(this.views).forEach(view => view.hide());

    pageTitle.textContent = this.routeTitles[route] || "Dashboard";

    if (route === "hub") {
      hubView.classList.remove("hidden");
      backBtn.classList.add("hidden");
    } else if (this.views[route]) {
      backBtn.classList.remove("hidden");
      this.views[route].show();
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