/**
 * ApiClient
 * Handles communication with the Google Apps Script Web App backend,
 * URL hash secret key extraction, cache-busting, and mock fallback generation.
 */
export class ApiClient {
  constructor(appsScriptUrl = "") {
    this.baseUrl = appsScriptUrl.trim();
  }

  /**
   * Reads `#key=YOUR_SECRET` from the URL hash so secrets stay out of GitHub.
   */
  getSecretKey() {
    const hashParams = new URLSearchParams(window.location.hash.replace("#", ""));
    return hashParams.get("key") || "";
  }

  isConfigured() {
    return Boolean(this.baseUrl && this.getSecretKey());
  }

  /**
   * Fetches unified JSON payload for all dashboard modules.
   * Falls back cleanly to deterministic mock data when unconfigured.
   */
  async fetchAll() {
    const secretKey = this.getSecretKey();

    if (this.baseUrl && secretKey) {
      try {
        const cacheBuster = `&t=${Date.now()}`;
        const url = `${this.baseUrl}?key=${encodeURIComponent(secretKey)}${cacheBuster}`;
        const response = await fetch(url);
        const json = await response.json();

        if (json.status !== "ok") {
          throw new Error(json.message || "Backend returned non-ok status");
        }

        return {
          source: "live",
          data: {
            health: Array.isArray(json.health) ? json.health : [],
            exercise: json.exercise || null,
            stocks: json.stocks || null,
            fantasy: json.fantasy || null
          }
        };
      } catch (error) {
        console.error("ApiClient fetch error:", error);
        return {
          source: "error",
          data: this.buildFallbackData()
        };
      }
    }

    return {
      source: "preview",
      data: this.buildFallbackData()
    };
  }

  /**
   * Generates 365 days of realistic mock health records for UI testing.
   */
  buildFallbackData() {
    const health = [];
    const today = new Date();

    for (let i = 364; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = d.toISOString().slice(0, 10);

      const isWeekend = d.getDay() === 0 || d.getDay() === 6;
      const baseSteps = isWeekend ? 9400 : 7600;
      const wave = Math.sin(i / 6) * 1800 + Math.cos(i / 2.5) * 1200;

      health.push({
        date: iso,
        steps: Math.max(2400, Math.round(baseSteps + wave)),
        activeEnergy: Math.max(320, Math.round(580 + Math.sin(i / 4) * 140)),
        exerciseMinutes: Math.max(15, Math.round(45 + Math.cos(i / 3) * 20)),
        weight: Number((184.5 - ((364 - i) * 0.012) + Math.sin(i / 5) * 0.6).toFixed(1))
      });
    }

    return {
      health,
      exercise: null,
      stocks: null,
      fantasy: null
    };
  }
}