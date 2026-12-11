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
      ["health", "exercise", "stocks", "fantasy", "discord"].forEach(mod => {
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

        let slice = json[moduleName] ?? null;
        if (moduleName === "fantasy" && slice) {
          slice = await this.hydrateNflScoreboardIfNeeded(slice);
        }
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

  /**
   * Direct browser/Watch fallback for ESPN's public CORS-enabled NFL scoreboard
   * in case Google Apps Script's shared IPs are rate-limited on game day.
   */
  async hydrateNflScoreboardIfNeeded(fantasyData) {
    if (Array.isArray(fantasyData.nflGames) && fantasyData.nflGames.length > 0) {
      return fantasyData;
    }

    try {
      const resp = await fetch("https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard");
      if (!resp.ok) return fantasyData;
      const json = await resp.json();
      if (!json || !Array.isArray(json.events) || !json.events.length) return fantasyData;

      const gameMap = {};
      const games = [];

      json.events.forEach(ev => {
        const comp = ev.competitions && ev.competitions[0];
        if (!comp || !Array.isArray(comp.competitors) || comp.competitors.length < 2) return;

        const status = comp.status || {};
        const statusType = status.type || {};
        const state = statusType.state || "pre";
        const rawDetail = String(statusType.shortDetail || "")
          .replace(/\s+(EST|EDT|CST|CDT|MST|MDT|PST|PDT)\b/g, "")
          .replace(/\s*-\s*1st\b/i, " Q1")
          .replace(/\s*-\s*2nd\b/i, " Q2")
          .replace(/\s*-\s*3rd\b/i, " Q3")
          .replace(/\s*-\s*4th\b/i, " Q4")
          .replace(/\s*-\s*OT\b/i, " OT")
          .replace(/^Halftime$/i, "HALF")
          .replace(/^End of 1st$/i, "END Q1")
          .replace(/^End of 2nd$/i, "HALF")
          .replace(/^End of 3rd$/i, "END Q3")
          .trim();
        const cleanTime = rawDetail.replace(/^\d{1,2}\/\d{1,2}\s*-\s*/, "");
        const situation = comp.situation || {};

        let remFrac = 0;
        if (state === "pre") {
          remFrac = 1.0;
        } else if (state === "in") {
          const period = Number(status.period) || 1;
          const clockSec = Number(status.clock) || 0;
          const secLeft = period <= 4
            ? Math.max(0, (4 - period) * 900 + clockSec)
            : Math.min(300, Math.max(60, clockSec));
          remFrac = Math.max(0.02, Math.min(1.0, secLeft / 3600));
        }

        const homeComp = comp.competitors.find(c => c.homeAway === "home") || comp.competitors[0];
        const awayComp = comp.competitors.find(c => c.homeAway === "away") || comp.competitors[1];

        const mapComp = (c) => ({
          id: String((c.team && c.team.id) || ""),
          abbrev: (c.team && c.team.abbreviation) || "",
          name: (c.team && c.team.shortDisplayName) || (c.team && c.team.displayName) || "",
          score: c.score !== undefined && c.score !== null ? String(c.score) : "0",
          record: Array.isArray(c.records) && c.records[0] ? c.records[0].summary : "",
          winner: Boolean(c.winner)
        });

        const away = mapComp(awayComp);
        const home = mapComp(homeComp);
        const possessionId = state === "in" && situation.possession ? String(situation.possession) : "";

        games.push({
          id: String(ev.id || ""),
          state,
          detail: state === "pre" ? cleanTime : rawDetail,
          downDist: state === "in" ? String(situation.shortDownDistanceText || "").trim() : "",
          isRedZone: Boolean(state === "in" && situation.isRedZone),
          possessionId,
          away,
          home
        });

        [[homeComp, awayComp], [awayComp, homeComp]].forEach(([teamComp, oppComp]) => {
          const teamId = Number(teamComp.team && teamComp.team.id);
          if (!teamId) return;

          const teamAbbrev = (teamComp.team && teamComp.team.abbreviation) || "";
          const oppAbbrev = (oppComp.team && oppComp.team.abbreviation) || "";
          const vsPrefix = teamComp.homeAway === "home" ? "vs" : "@";
          const teamScore = teamComp.score || "0";
          const oppScore = oppComp.score || "0";
          const inRedZone = Boolean(
            state === "in" &&
            situation.isRedZone &&
            String(situation.possession) === String(teamId)
          );

          let gameText = "";
          if (state === "in") {
            gameText = `${teamAbbrev} ${teamScore}-${oppScore} ${oppAbbrev} · ${rawDetail}`;
          } else if (state === "post") {
            gameText = `Final ${teamAbbrev} ${teamScore}-${oppScore} ${oppAbbrev}`;
          } else {
            gameText = `${vsPrefix} ${oppAbbrev} · ${cleanTime}`;
          }

          gameMap[teamId] = { state, text: gameText, inRedZone, remFrac };
        });
      });

      const stateOrder = { in: 0, pre: 1, post: 2 };
      games.sort((a, b) => (stateOrder[a.state] ?? 3) - (stateOrder[b.state] ?? 3));
      fantasyData.nflGames = games;

      // Enrich starters & recalculate exact clock-weighted win probability
      const slotStdDev = { 0: 10.5, 2: 10.0, 4: 10.5, 6: 8.0, 7: 10.0, 16: 7.5, 17: 5.5, 23: 10.0 };
      const enrichSide = (side) => {
        if (!side || !Array.isArray(side.starters)) return 0;
        let remVar = 0;
        side.starters.forEach(p => {
          const info = p.proTeamId ? gameMap[p.proTeamId] : null;
          if (info) {
            p.gameState = info.state;
            p.gameText = info.text;
            p.inRedZone = info.inRedZone;
            if (info.remFrac > 0) {
              const sd = slotStdDev[p.slotId] || 9.5;
              remVar += info.remFrac * sd * sd;
            }
          } else if (p.proTeamId) {
            p.gameState = "bye";
            p.gameText = "BYE";
            p.inRedZone = false;
          }
        });
        return remVar;
      };

      if (fantasyData.myMatchup && fantasyData.myMatchup.me && fantasyData.myMatchup.opp) {
        const me = fantasyData.myMatchup.me;
        const opp = fantasyData.myMatchup.opp;
        const totalVar = enrichSide(me) + enrichSide(opp);
        if (totalVar <= 0.01) {
          fantasyData.myMatchup.winProb = me.score > opp.score ? 100 : (me.score < opp.score ? 0 : 50);
        } else {
          const myProj = me.projected > 0 ? me.projected : me.score;
          const oppProj = opp.projected > 0 ? opp.projected : opp.score;
          const expDiff = (me.score - opp.score) + 0.75 * ((myProj - me.score) - (oppProj - opp.score));
          const z = expDiff / (Math.sqrt(totalVar) * 1.50);
          const sign = z < 0 ? -1 : 1;
          const x = Math.abs(z) / Math.SQRT2;
          const t = 1 / (1 + 0.3275911 * x);
          const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
          const prob = 0.5 * (1 + sign * erf);
          fantasyData.myMatchup.winProb = Math.max(1, Math.min(99, Math.round(prob * 100)));
        }
      }
    } catch (e) {
      console.warn("Direct NFL scoreboard fallback failed:", e);
    }

    return fantasyData;
  }

  buildFallbackModule(moduleName) {
    if (moduleName === "health") {
      const daily = [];
      const today = new Date();
      for (let i = 364; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const iso = d.toISOString().slice(0, 10);
        const isWeekend = d.getDay() === 0 || d.getDay() === 6;
        const baseSteps = isWeekend ? 9400 : 7600;
        const wave = Math.sin(i / 6) * 1800 + Math.cos(i / 2.5) * 1200;

        // Leave older days blank (null) to mirror pre-tracking history
        const screenTimeMinutes = i <= 120
          ? Math.max(75, Math.round((isWeekend ? 235 : 185) + Math.sin(i / 5) * 40 + Math.cos(i / 2.3) * 25))
          : null;

        daily.push({
          date: iso,
          steps: Math.max(2400, Math.round(baseSteps + wave)),
          activeEnergy: Math.max(320, Math.round(580 + Math.sin(i / 4) * 140)),
          exerciseMinutes: Math.max(15, Math.round(45 + Math.cos(i / 3) * 20)),
          weight: Number((184.5 - ((364 - i) * 0.012) + Math.sin(i / 5) * 0.6).toFixed(1)),
          screenTimeMinutes
        });
      }

      const reading = [];
      const curYear = today.getFullYear();
      const curMonth = today.getMonth();
      const bookPattern = [2, 1, 2, 1, 3, 1, 2, 0, 2, 1, 2, 2, 1, 2, 1, 3, 2, 1];
      for (let mOff = 17; mOff >= 0; mOff--) {
        const md = new Date(curYear, curMonth - mOff, 1);
        const ym = `${md.getFullYear()}-${String(md.getMonth() + 1).padStart(2, "0")}`;
        const idx = 17 - mOff;
        const readingMinutes = Math.max(240, Math.round(660 + Math.sin(idx / 2.2) * 220 + (idx % 3) * 45));
        reading.push({
          month: ym,
          readingMinutes,
          books: bookPattern[idx % bookPattern.length]
        });
      }

      return { daily, reading };
    }

    if (moduleName === "exercise") {
      return {
        days: [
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
        ],
        cycles: [
          { date: "2026-06-01", pullUpsTM: 195, dipsTM: 205, targetDays: 21 },
          { date: "2026-06-22", pullUpsTM: 200, dipsTM: 210, targetDays: 21 },
          { date: "2026-07-17", pullUpsTM: 205, dipsTM: 215, targetDays: 21 },
          { date: "2026-08-14", pullUpsTM: 210, dipsTM: 220, targetDays: 28 },
          { date: "2026-09-05", pullUpsTM: 215, dipsTM: 225, targetDays: 21 },
          { date: "2026-09-29", pullUpsTM: 220, dipsTM: 230, targetDays: 21 },
          { date: "2026-10-20", pullUpsTM: 225, dipsTM: 235, targetDays: 21 },
          { date: "2026-11-18", pullUpsTM: 230, dipsTM: 240, targetDays: 21 }
        ]
      };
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

    if (moduleName === "fantasy") {
      return {
        leagueName: "Preview League",
        week: 14,
        myTeamId: 1,
        myMatchup: {
          me: { id: 1, name: "My Team", abbrev: "YOU", record: "9-4", score: 118.4, projected: 132.1, starters: [] },
          opp: { id: 2, name: "Opponent", abbrev: "OPP", record: "7-6", score: 102.1, projected: 124.8, starters: [] },
          winProb: 64
        },
        scoreboard: [],
        nflGames: [],
        standings: []
      };
    }

    if (moduleName === "discord") {
      return {
        configured: true,
        serverName: "The Squad",
        presenceCount: 5,
        inVoiceCount: 2,
        voiceChannels: [
          {
            id: "vc-1",
            name: "Gaming Lounge",
            members: [
              { username: "Alex", status: "online", game: "Helldivers 2", muted: false, deafened: false },
              { username: "Sam", status: "online", game: "Helldivers 2", muted: true, deafened: false }
            ]
          }
        ],
        onlineMembers: [
          { username: "Alex", status: "online", game: "Helldivers 2", channelName: "Gaming Lounge", muted: false, deafened: false },
          { username: "Sam", status: "online", game: "Helldivers 2", channelName: "Gaming Lounge", muted: true, deafened: false },
          { username: "Jordan", status: "online", game: "Balatro", channelName: "", muted: false, deafened: false },
          { username: "Taylor", status: "idle", game: "Spotify", channelName: "", muted: false, deafened: false },
          { username: "Chris", status: "dnd", game: "", channelName: "", muted: false, deafened: false }
        ]
      };
    }

    return null;
  }
}