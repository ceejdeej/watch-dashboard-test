/**
 * StocksView
 * Renders a high-contrast, Apple Watch-friendly portfolio and watchlist view.
 * Portfolio total, dollar changes, and individual holding balances remain hidden
 * by default until toggled visible, while share prices and daily % changes stay
 * clear at all times.
 */
export class StocksView {
  constructor(containerEl) {
    this.container = containerEl;
    this.overview = null;
    this.holdings = [];
    this.watchlist = [];
    this.holdingChangeMode = "pct"; // "pct" | "dollar"
    this.valuesVisible = false;     // Hidden by default; auto-relocks on leave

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
        if (!this.valuesVisible) {
          this.holdingChangeMode = "pct";
        }
        this.render();
        return;
      }

      const pillBtn = e.target.closest(".stk-toggle-pill");
      if (pillBtn && this.container.contains(pillBtn)) {
        if (!this.valuesVisible) return;
        e.preventDefault();
        e.stopPropagation();
        this.holdingChangeMode = this.holdingChangeMode === "pct" ? "dollar" : "pct";
        this.render();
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
  }

  getHubTileData() {
    if (!this.overview && !this.holdings.length && !this.watchlist.length) return null;
    const dayPct = this.overview && typeof this.overview.dayPct === "number"
      ? this.overview.dayPct
      : null;

    const seen = new Set();
    const pool = [];
    this.holdings.forEach(h => {
      if (!h || !h.ticker || h.ticker === "CASH" || h.changePct === null || h.changePct === undefined) return;
      seen.add(h.ticker);
      pool.push({ ticker: h.ticker, changePct: Number(h.changePct) });
    });

    if (pool.length < 3) {
      this.watchlist.forEach(w => {
        if (!w || !w.ticker || seen.has(w.ticker) || w.changePct === null || w.changePct === undefined) return;
        seen.add(w.ticker);
        pool.push({ ticker: w.ticker, changePct: Number(w.changePct) });
      });
    }

    pool.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
    return {
      dayPct,
      movers: pool.slice(0, 3)
    };
  }

  show() {
    this.container.classList.remove("hidden");
    this.render();
  }

  hide() {
    // Automatically re-hide sensitive dollar values whenever navigating away
    this.valuesVisible = false;
    this.holdingChangeMode = "pct";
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

    // Limit allocation key beneath the bar to top 3 holdings
    const topLegend = this.holdings.slice(0, 3);

    const eyeIconSvg = isHidden
      ? `<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
           <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
           <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
         </svg>`
      : `<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
           <path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
         </svg>`;

    const heroCard = this.overview ? `
      <div class="metric-card stk-hero-card ${isUp ? "stk-hero-up" : "stk-hero-down"}" style="margin-bottom: 10px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--purple);">Total Portfolio</div>
          <div class="stk-hero-actions">
            <button
              type="button"
              class="stk-vis-btn ${isHidden ? "is-hidden" : ""}"
              data-toggle-visibility
              aria-label="${isHidden ? "Show portfolio values" : "Hide portfolio values"}"
            >
              ${eyeIconSvg}
              <span>${isHidden ? "Show" : "Hide"}</span>
            </button>
          </div>
        </div>

        <div class="summary-block" style="margin-bottom: 0;">
          ${!isHidden ? `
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
          ` : ""}
          <div class="stk-day-row" ${isHidden ? `style="margin-top: 2px;"` : ""}>
            <span class="delta-pill stk-hero-delta ${isUp ? "delta-good" : "delta-warn"}">
              ${isHidden
                ? this.formatSignedPct(dayPct)
                : `${this.formatSignedMoney(dayChg)} (${this.formatSignedPct(dayPct)})`
              }
            </span>
            <span class="stk-today-lbl">Today</span>
          </div>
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

    const holdingsCard = this.holdings.length ? `
      <div class="metric-card" style="margin-bottom: ${this.watchlist.length ? "10px" : "0"};">
        <div class="card-top">
          <div class="card-title" style="color: var(--text);">Holdings</div>
          <span class="period-badge">${this.holdings.length} Positions</span>
        </div>

        <div class="stk-list">
          ${this.holdings.map((h, idx) => {
            const hasChg = h.changePct !== null && h.changePct !== undefined;
            const up = hasChg && h.changePct >= 0;
            const accent = this.getTickerColor(h.ticker, idx);
            const isDollarMode = !isHidden && this.holdingChangeMode === "dollar";
            const pillText = isDollarMode
              ? this.formatSignedMoney(h.dayChange || 0)
              : this.formatSignedPct(h.changePct);

            return `
              <div class="stk-row">
                <div class="stk-row-leading">
                  <span class="stk-accent-bar" style="background: ${accent};"></span>
                  <div class="stk-row-left">
                    <div class="stk-primary-txt">${h.ticker}</div>
                    <div class="stk-secondary-txt">$${this.formatMoney(h.price)}</div>
                  </div>
                </div>
                <div class="stk-row-right">
                  ${!isHidden ? `
                    <button
                      type="button"
                      class="stk-val-trigger"
                      data-toggle-visibility
                      aria-label="Tap to hide holding value"
                    >
                      <span class="stk-val-txt">$${this.formatMoney(h.value)}</span>
                    </button>
                  ` : ""}
                  ${hasChg ? `
                    <button
                      type="button"
                      class="stk-chg-pill ${!isHidden ? "stk-toggle-pill" : ""} ${up ? "pos" : "neg"}"
                      aria-label="Toggle percent or dollar change"
                    >${pillText}</button>
                  ` : ""}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    ` : "";

    const watchlistCard = this.watchlist.length ? `
      <div class="metric-card">
        <div class="card-top">
          <div class="card-title" style="color: var(--blue);">Watchlist</div>
          <span class="period-badge">${this.watchlist.length} Tickers</span>
        </div>

        <div class="stk-list">
          ${this.watchlist.map((w, idx) => {
            const hasChg = w.changePct !== null && w.changePct !== undefined;
            const up = hasChg && w.changePct >= 0;
            const accent = this.getTickerColor(w.ticker, idx + this.holdings.length);

            return `
              <div class="stk-row">
                <div class="stk-row-leading">
                  <span class="stk-accent-bar" style="background: ${accent};"></span>
                  <div class="stk-row-left">
                    <div class="stk-primary-txt">${w.ticker}</div>
                    <div class="stk-secondary-txt">${w.label}</div>
                  </div>
                </div>
                <div class="stk-row-right">
                  <div class="stk-val-txt">$${this.formatMoney(w.price)}</div>
                  ${hasChg ? `
                    <span class="stk-chg-pill ${up ? "pos" : "neg"}">
                      ${this.formatSignedPct(w.changePct)}
                    </span>
                  ` : ""}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    ` : "";

    this.container.innerHTML = heroCard + holdingsCard + watchlistCard;
  }
}