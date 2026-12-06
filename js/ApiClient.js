/**
 * ApiClient
 * Communicates with the Google Apps Script Web App on a per-module basis,
 * caching responses in localStorage with timestamps for instant boot.
 */
export class ApiClient {
  constructor(appsScriptUrl = "") {
    this.baseUrl = appsScriptUrl.trim();
    this.cachePrefix = "cmd_hub_cache_v1_";
  }

  getSecretKey() {
    const hashParams = new URLSearchParams(window.location.hash.replace("#", ""));
    return hashParams.get("key") || "";
  }

  isConfigured() {
    return Boolean(this.baseUrl && this.getSecretKey());
  }

  getCachedModule(moduleName) {
    try {
      const raw = localStorage.getItem(this.cachePrefix + moduleName);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  saveCachedModule(moduleName, data) {
    try {
      const record = { data, syncedAt: Date.now() };
      localStorage.setItem(this.cachePrefix + moduleName, JSON.stringify(record));
      return record;
    } catch (e) {
      return { data, syncedAt: Date.now() };
    }
  }

  clearCache() {
    try {
      ["health", "exercise", "stocks", "fantasy"].forEach(mod => {
        localStorage.removeItem(this.cachePrefix + mod);
      });
    } catch (e) {
      // Ignore storage errors
    }
  }

  /**
   * Fetches a single module (`health`, `exercise`, `stocks`, `fantasy`)
   * and updates its localStorage cache entry.
   */
  async fetchModule(moduleName) {
    const secretKey = this.getSecretKey();

    if (this.baseUrl && secretKey) {
      try {
        const url = `${this.baseUrl}?key=${encodeURIComponent(secretKey)}&module=${encodeURIComponent(moduleName)}&t=${Date.now()}`;
        const response = await fetch(url);
        const json = await response.json();

        if (json.status !== "ok") {
          throw new Error(json.message || "Backend returned non-ok status");
        }

        const slice = json[moduleName] ?? null;
        const cached = this.saveCachedModule(moduleName, slice);
        return { source: "live", data: slice, syncedAt: cached.syncedAt };
      } catch (error) {
        console.error(`ApiClient fetchModule(${moduleName}) error:`, error);
        const existing = this.getCachedModule(moduleName);
        if (existing) {
          return { source: "cache-error", data: existing.data, syncedAt: existing.syncedAt };
        }
        return { source: "error", data: this.buildFallbackModule(moduleName), syncedAt: null };
      }
    }

    return {
      source: "preview",
      data: this.buildFallbackModule(moduleName),
      syncedAt: null
    };
  }

  buildFallbackModule(moduleName) {
    if (moduleName === "health") {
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
      return health;
    }

    if (moduleName === "exercise") {
      return [
        {
          day: 1,
          title: "Squat",
          tm: 225,
          bw: null,
          mainLift: "Back Squat",
          assistance: [
            { name: "Leg Extensions", weight: "90", setsReps: "3×10" },
            { name: "Leg Curls", weight: "80", setsReps: "3×10" },
            { name: "Calf Raises", weight: "100", setsReps: "3×15" }
          ]
        },
        {
          day: 2,
          title: "Bench",
          tm: 185,
          bw: null,
          mainLift: "Bench Press",
          assistance: [
            { name: "Dumbbell Rows", weight: "50", setsReps: "3×10" },
            { name: "Lateral Raises", weight: "15", setsReps: "3×12" },
            { name: "Tricep Pushdowns", weight: "45", setsReps: "3×12" }
          ]
        },
        {
          day: 3,
          title: "Deadlift",
          tm: 275,
          bw: null,
          mainLift: "Deadlift",
          assistance: [
            { name: "Lat Pulldowns", weight: "100", setsReps: "3×10" },
            { name: "Back Extensions", weight: "BW", setsReps: "3×12" },
            { name: "Hanging Leg Raises", weight: "BW", setsReps: "3×12" }
          ]
        }
      ];
    }

    return null;
  }
}