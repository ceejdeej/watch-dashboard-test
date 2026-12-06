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
    const rawHash = window.location.hash.replace(/^#/, "");
    const match = rawHash.match(/(?:^|&)key=([^&]*)/);
    if (!match) return "";
    try {
      return decodeURIComponent(match[1]).trim();
    } catch (e) {
      return match[1].trim();
    }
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
        const response = await fetch(url, {
          method: "GET",
          redirect: "follow"
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const json = await response.json();

        if (json.status !== "ok") {
          throw new Error(json.message || "Backend returned non-ok status");
        }

        const slice = json[moduleName] ?? null;
        const cached = this.saveCachedModule(moduleName, slice);
        return { source: "live", data: slice, syncedAt: cached.syncedAt };
      } catch (error) {
        console.error(`ApiClient fetchModule(${moduleName}) error:`, error);
        const errMsg = error && error.message ? error.message : String(error);
        const existing = this.getCachedModule(moduleName);
        if (existing) {
          return { source: "cache-error", data: existing.data, syncedAt: existing.syncedAt, error: errMsg };
        }
        return { source: "error", data: this.buildFallbackModule(moduleName), syncedAt: null, error: errMsg };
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

    if (moduleName === "stocks") {
      return {
        overview: {
          totalValue: 1432.80,
          dayChange: 12.45,
          dayPct: 0.88
        },
        holdings: [
          { ticker: "VOO", label: "S&P 500 ETF", price: 548.20, value: 785.40, dayChange: 6.40, changePct: 0.82, weightPct: 54.8 },
          { ticker: "QQQM", label: "Nasdaq 100", price: 214.50, value: 365.10, dayChange: 4.85, changePct: 1.35, weightPct: 25.5 },
          { ticker: "VXUS", label: "Intl Stock", price: 64.10, value: 182.30, dayChange: -0.45, changePct: -0.25, weightPct: 12.7 },
          { ticker: "SGOV", label: "Treasury Cash", price: 100.05, value: 100.00, dayChange: 0.02, changePct: 0.02, weightPct: 7.0 }
        ],
        watchlist: [
          { ticker: "NVDA", label: "NVIDIA", price: 142.60, changePct: 2.14 },
          { ticker: "MSFT", label: "Microsoft", price: 438.90, changePct: -0.42 },
          { ticker: "AAPL", label: "Apple", price: 236.40, changePct: 0.65 }
        ]
      };
    }

    return null;
  }
}