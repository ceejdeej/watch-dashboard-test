/**
 * StocksView
 * Renders a high-contrast, Apple Watch-friendly portfolio and watchlist view:
 *  - Pinned Total Portfolio hero card with discreet eye-slash privacy toggle
 *    (dollar values stay hidden by default and auto-relock on leave)
 *  - Unified Holdings | Watchlist card with consistent price + % right column
 *    and holding $ value + day $ gain/loss revealed beneath each ticker when unlocked
 */
export class StocksView {
  constructor(containerEl) {
    this.container = containerEl;
    this.overview = null;
    this.holdings = [];
    this.watchlist = [];
    this.listMode = "holdings"; // "holdings" | "watchlist"
    this.changeDisplayMode = "pct"; // "pct" | "dollar" (per-share)
    this.valuesVisible = false; // Hidden by default; auto-relocks on leave

    // Curated high-contrast palette for ticker accent bars & allocation segments
    this.brandColors = {
      VOO: "#bf5af2",
      VTI: "#bf5af2",
      SPY: "#bf5af2",
      QQQM: "#0a84ff",
      QQQ: "#0a84ff",
      VXUS: "#ff9f0a",
      SGOV: "#30d158",
      CASH: "#30d158",
      NVDA: "#76b900",
      AAPL: "#a1a1a6",
      MSFT: "#00a4ef",
      GOOG: "#4285f4",
      GOOGL: "#4285f4",
      AMZN: "#ff9900",
      META: "#0668e1",
      TSLA: "#e31937",
      BTC: "#f7931a",
      IBIT: "#f7931a"
    };

    this.fallbackPalette = [
      "#bf5af2",
      "#0a84ff",
      "#ff9f0a",
      "#30d158",
      "#ff375f",
      "#64d2ff",
      "#ffd60a",
      "#ac8e68"
    ];

    this.bindContainerEvents();
  }

  bindContainerEvents() {
    this.container.addEventListener("click", e => {
      const visBtn = e.target.closest("[data-toggle-visibility]");
      if (visBtn && this.container.contains(visBtn)) {
        e.preventDefault();
        e.stopPropagation();
        this.valuesVisible = !this.valuesVisible;
        this.render();
        return;
      }

      const chgBtn = e.target.closest("[data-toggle-change-mode]");
      if (chgBtn && this.container.contains(chgBtn)) {
        e.preventDefault();
        e.stopPropagation();
        this.changeDisplayMode = this.changeDisplayMode === "pct" ? "dollar" : "pct";
        this.render();
        return;
      }

      const modeBtn = e.target.closest("[data-list-mode]");
      if (modeBtn && this.container.contains(modeBtn)) {
        e.preventDefault();
        e.stopPropagation();
        const mode = modeBtn.dataset.listMode;
        if (mode === "holdings" || mode === "watchlist") {
          this.listMode = mode;
          this.render();
        }
      }
    });
  }

  setData(stocksData) {
    if (!stocksData || typeof stocksData !== "object") {
      this.overview = null;
      this.holdings = [];
      this.watchlist = [];
      return;
    }

    this.overview = stocksData.overview || null;
    this.holdings = Array.isArray(stocksData.holdings) ? stocksData.holdings : [];
    this.watchlist = Array.isArray(stocksData.watchlist) ? stocksData.watchlist : [];

    if (this.listMode === "holdings" && !this.holdings.length && this.watchlist.length) {
      this.listMode = "watchlist";
    } else if (this.listMode === "watchlist" && !this.watchlist.length && this.holdings.length) {
      this.listMode = "holdings";
    }
  }

  getHubTileData() {
    if (!this.overview && !this.holdings.length && !this.watchlist.length) return null;
    const dayPct = this.overview && typeof this.overview.dayPct === "number"
      ? this.overview.dayPct
      : null;

    const seen = new Set();
    const holdingPool = [];
    const allocation = [];
    const spTickers = new Set(["VOO", "SPY", "IVV", "SPLG"]);
    const hubExcludeTickers = new Set(["CASH", "VXUS"]);
    let benchmark = null;

    this.holdings.forEach((h, idx) => {
      if (!h || !h.ticker) return;
      const tickerUp = String(h.ticker).toUpperCase();
      const color = this.getTickerColor(h.ticker, idx);
      const weight = Number(h.weightPct || 0);
      const value = Number(h.value || 0);
      if (weight > 0 || value > 0) {
        allocation.push({
          ticker: h.ticker,
          weightPct: weight > 0 ? weight : value,
          color
        });
      }
      if (hubExcludeTickers.has(tickerUp) || h.changePct === null || h.changePct === undefined) {
        seen.add(h.ticker);
        return;
      }
      if (!benchmark && spTickers.has(tickerUp)) {
        benchmark = {
          ticker: h.ticker,
          label: "S&P 500",
          changePct: Number(h.changePct),
          color
        };
        seen.add(h.ticker);
        return;
      }
      seen.add(h.ticker);
      holdingPool.push({
        ticker: h.ticker,
        changePct: Number(h.changePct),
        sizeMetric: weight > 0 ? weight : value,
        weightPct: weight,
        color
      });
    });

    // If S&P 500 ETF isn't in holdings, check watchlist for benchmark
    if (!benchmark) {
      this.watchlist.forEach((w, idx) => {
        if (benchmark || !w || !w.ticker || w.changePct === null || w.changePct === undefined) return;
        const tickerUp = String(w.ticker).toUpperCase();
        if (spTickers.has(tickerUp)) {
          benchmark = {
            ticker: w.ticker,
            label: "S&P 500",
            changePct: Number(w.changePct),
            color: this.getTickerColor(w.ticker, this.holdings.length + idx)
          };
          seen.add(w.ticker);
        }
      });
    }

    // Sort remaining holdings largest-first by portfolio size
    holdingPool.sort((a, b) => b.sizeMetric - a.sizeMetric);
    const top = holdingPool.slice(0, 3);

    // Fallback to watchlist only if fewer than 3 non-benchmark holdings exist
    if (top.length < 3) {
      this.watchlist.forEach((w, idx) => {
        if (top.length >= 3) return;
        const wUp = w && w.ticker ? String(w.ticker).toUpperCase() : "";
        if (!w || !w.ticker || seen.has(w.ticker) || hubExcludeTickers.has(wUp) || w.changePct === null || w.changePct === undefined) return;
        seen.add(w.ticker);
        top.push({
          ticker: w.ticker,
          changePct: Number(w.changePct),
          sizeMetric: 0,
          weightPct: 0,
          color: this.getTickerColor(w.ticker, this.holdings.length + idx)
        });
      });
    }

    const totalAlloc = allocation.reduce((s, a) => s + a.weightPct, 0);
    const normalizedAlloc = totalAlloc > 0
      ? allocation.map(a => ({
          ticker: a.ticker,
          weightPct: Math.max(2, Number(((a.weightPct / totalAlloc) * 100).toFixed(1))),
          color: a.color
        }))
      : [];

    return {
      dayPct,
      benchmark,
      movers: top.map(item => ({
        ticker: item.ticker,
        changePct: item.changePct,
        weightPct: item.weightPct,
        color: item.color
      })),
      allocation: normalizedAlloc
    };
  }

  show() {
    this.container.classList.remove("hidden");
    this.render();
  }

  hide() {
    // Automatically re-hide sensitive dollar values whenever navigating away
    this.valuesVisible = false;
    this.container.classList.add("hidden");
  }

  getTickerColor(ticker, idx) {
    const key = String(ticker || "").toUpperCase();
    if (this.brandColors[key]) return this.brandColors[key];
    return this.fallbackPalette[idx % this.fallbackPalette.length];
  }

  formatMoney(val) {
    return Number(val || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  formatSignedMoney(val) {
    const num = Number(val || 0);
    const sign = num >= 0 ? "+" : "-";
    return `${sign}$${this.formatMoney(Math.abs(num))}`;
  }

  formatSignedPct(val) {
    const num = Number(val || 0);
    const sign = num >= 0 ? "+" : "";
    return `${sign}${num.toFixed(2)}%`;
  }

  getShareDayChange(price, changePct) {
    const p = Number(price);
    const pct = Number(changePct);
    if (isNaN(p) || isNaN(pct) || pct === -100) return 0;
    const prev = p / (1 + pct / 100);
    return p - prev;
  }

  formatShareChangePill(price, changePct) {
    if (this.changeDisplayMode === "dollar") {
      return this.formatSignedMoney(this.getShareDayChange(price, changePct));
    }
    return this.formatSignedPct(changePct);
  }

  render() {
    if (!this.overview && !this.holdings.length && !this.watchlist.length) {
      this.container.innerHTML = `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--purple);">Portfolio &amp; Watchlist</div>
          <p class="scaffold-desc">No stock rows found in the "Stocks" tab yet.</p>
        </div>
      `;
      return;
    }

    const totalVal = this.overview ? Number(this.overview.totalValue || 0) : 0;
    const dayChg = this.overview ? Number(this.overview.dayChange || 0) : 0;
    const dayPct = this.overview ? Number(this.overview.dayPct || 0) : 0;
    const isUp = dayChg >= 0;
    const isHidden = !this.valuesVisible;
    const isHoldings = this.listMode === "holdings";

    const topLegend = this.holdings.slice(0, 3);

    // Discreet eye-with-slash when hidden; open eye when visible
    const eyeIconSvg = isHidden
      ? `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
           <path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
         </svg>`
      : `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
           <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
           <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
         </svg>`;

    const heroCard = this.overview ? `
      <div class="metric-card stk-hero-card ${isUp ? "stk-hero-up" : "stk-hero-down"}" style="margin-bottom: 10px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--purple);">Total Portfolio</div>
          <button
            type="button"
            class="stk-eye-btn ${!isHidden ? "is-open" : ""}"
            data-toggle-visibility
            aria-label="${isHidden ? "Show portfolio values" : "Hide portfolio values"}"
          >${eyeIconSvg}</button>
        </div>

        <div class="summary-block" style="margin-bottom: 0;">
          ${isHidden ? `
            <div class="stk-locked-row">
              <span class="stk-hero-pct-locked ${isUp ? "pos" : "neg"}">${this.formatSignedPct(dayPct)}</span>
              <span class="stk-today-lbl">Today</span>
            </div>
          ` : `
            <div class="primary-row">
              <button
                type="button"
                class="stk-val-trigger"
                data-toggle-visibility
                aria-label="Tap to hide portfolio total"
              >
                <span class="stk-hero-val">$${this.formatMoney(totalVal)}</span>
              </button>
            </div>
            <div class="stk-day-row">
              <span class="delta-pill stk-hero-delta ${isUp ? "delta-good" : "delta-warn"}">
                ${this.formatSignedMoney(dayChg)} (${this.formatSignedPct(dayPct)})
              </span>
              <span class="stk-today-lbl">Today</span>
            </div>
          `}
        </div>

        ${this.holdings.length ? `
          <div class="stk-alloc-bar" aria-label="Portfolio allocation">
            ${this.holdings.map((h, idx) => `
              <div
                class="stk-alloc-seg"
                style="width: ${Math.max(2, h.weightPct || 0)}%; background: ${this.getTickerColor(h.ticker, idx)};"
                title="${h.ticker} (${h.weightPct}%)"
              ></div>
            `).join("")}
          </div>

          <div class="stk-alloc-legend">
            ${topLegend.map((h, idx) => `
              <span class="stk-leg-item">
                <span class="stk-leg-dot" style="background: ${this.getTickerColor(h.ticker, idx)};"></span>
                <span class="stk-leg-txt">${h.ticker} ${h.weightPct}%</span>
              </span>
            `).join("")}
          </div>
        ` : ""}
      </div>
    ` : "";

    const activeRows = isHoldings
      ? this.holdings.map((h, idx) => {
          const hasChg = h.changePct !== null && h.changePct !== undefined;
          const up = hasChg && h.changePct >= 0;
          const dc = Number(h.dayChange || 0);
          const dcUp = dc >= 0;
          const accent = this.getTickerColor(h.ticker, idx);

          return `
            <div class="stk-row">
              <div class="stk-row-leading">
                <span class="stk-accent-bar" style="background: ${accent};"></span>
                <div class="stk-row-left">
                  <div class="stk-primary-txt">${h.ticker}</div>
                  ${isHidden
                    ? `<div class="stk-secondary-txt">${h.label || ""}</div>`
                    : `<div class="stk-hold-sub">
                         <span class="stk-hold-val">$${this.formatMoney(h.value)}</span>
                         <span class="stk-hold-chg ${dcUp ? "pos" : "neg"}">${this.formatSignedMoney(dc)}</span>
                       </div>`
                  }
                </div>
              </div>
              <div class="stk-row-right">
                <div class="stk-val-txt">$${this.formatMoney(h.price)}</div>
                ${hasChg ? `
                  <button
                    type="button"
                    data-toggle-change-mode
                    class="stk-chg-pill stk-toggle-pill ${up ? "pos" : "neg"}"
                    aria-label="Toggle percent or dollar per-share change"
                  >
                    ${this.formatShareChangePill(h.price, h.changePct)}
                  </button>
                ` : ""}
              </div>
            </div>
          `;
        }).join("")
      : this.watchlist.map((w, idx) => {
          const hasChg = w.changePct !== null && w.changePct !== undefined;
          const up = hasChg && w.changePct >= 0;
          const accent = this.getTickerColor(w.ticker, idx + this.holdings.length);

          return `
            <div class="stk-row">
              <div class="stk-row-leading">
                <span class="stk-accent-bar" style="background: ${accent};"></span>
                <div class="stk-row-left">
                  <div class="stk-primary-txt">${w.ticker}</div>
                  <div class="stk-secondary-txt">${w.label || ""}</div>
                </div>
              </div>
              <div class="stk-row-right">
                <div class="stk-val-txt">$${this.formatMoney(w.price)}</div>
                ${hasChg ? `
                  <button
                    type="button"
                    data-toggle-change-mode
                    class="stk-chg-pill stk-toggle-pill ${up ? "pos" : "neg"}"
                    aria-label="Toggle percent or dollar per-share change"
                  >
                    ${this.formatShareChangePill(w.price, w.changePct)}
                  </button>
                ` : ""}
              </div>
            </div>
          `;
        }).join("");

    const activeCount = isHoldings ? this.holdings.length : this.watchlist.length;
    const listCard = (this.holdings.length || this.watchlist.length) ? `
      <div class="metric-card">
        <div class="card-top" style="margin-bottom: 8px;">
          <div class="stk-list-toggle" role="tablist" aria-label="Stocks List">
            <button
              type="button"
              data-list-mode="holdings"
              class="stk-list-btn ${isHoldings ? "active-holdings" : ""}"
            >Holdings</button>
            <button
              type="button"
              data-list-mode="watchlist"
              class="stk-list-btn ${!isHoldings ? "active-watchlist" : ""}"
            >Watchlist</button>
          </div>
          <span class="period-badge">${activeCount} ticker${activeCount === 1 ? "" : "s"}</span>
        </div>

        <div class="stk-list">
          ${activeRows || `<div class="scaffold-desc" style="padding: 8px 0;">No ${isHoldings ? "holdings" : "watchlist"} tickers yet.</div>`}
        </div>
      </div>
    ` : "";

    this.container.innerHTML = heroCard + listCard;
  }
}
