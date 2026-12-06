/**
 * StocksView
 * Renders an Apple Watch-optimized portfolio overview,
 * performance breakdown by holding, and a live watchlist.
 */
export class StocksView {
  constructor(containerEl) {
    this.container = containerEl;
    this.overview = null;
    this.holdings = [];
    this.watchlist = [];
    this.holdingChangeMode = "pct"; // "pct" | "dollar"
  }

  setData(stocksData) {
    if (!stocksData) {
      this.overview = null;
      this.holdings = [];
      this.watchlist = [];
      return;
    }
    this.overview = stocksData.overview || null;
    this.holdings = Array.isArray(stocksData.holdings) ? stocksData.holdings : [];
    this.watchlist = Array.isArray(stocksData.watchlist) ? stocksData.watchlist : [];
  }

  show() {
    this.container.classList.remove("hidden");
    this.render();
  }

  hide() {
    this.container.classList.add("hidden");
  }

  formatMoney(val) {
    return Number(val || 0).toLocaleString(undefined, {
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

  getTickerColor(ticker, fallbackIdx = 0) {
    const brandColors = {
      VOO: "#a81c2b",   // Vanguard Burgundy
      VXUS: "#d44b5a",  // Vanguard Crimson/Rose (distinguishable from VOO)
      TSLA: "#e82127",  // Tesla Red
      NVDA: "#76b900",  // Nvidia Green
      AMZN: "#ff9900",  // Amazon Orange
      GOOG: "#4285f4",  // Google Blue
      GOOGL: "#4285f4", // Google Blue
      MA: "#ff5f00",    // Mastercard Orange
      SOFI: "#00b4d8",  // SoFi Teal
      QQQ: "#0a84ff",   // Invesco Blue
      QQQM: "#0a84ff",  // Invesco Blue
      ANT: "#d97757",   // Anthropic Terracotta
      SPCX: "#6495ed",  // SpaceX Steel Blue
      AAPL: "#d1d1d6",  // Apple Silver
      MSFT: "#00a4ef",  // Microsoft Blue
      META: "#1877f2",  // Meta Blue
      CASH: "#30d158",  // Cash Green
      SGOV: "#30d158"   // Treasury Green
    };

    const fallbackPalette = [
      "#bf5af2",
      "#0a84ff",
      "#30d158",
      "#ff9f0a",
      "#64d2ff",
      "#ff375f",
      "#ffd60a",
      "#ac8e68"
    ];

    const key = String(ticker || "").trim().toUpperCase();
    return brandColors[key] || fallbackPalette[fallbackIdx % fallbackPalette.length];
  }

  render() {
    if (!this.overview && !this.holdings.length && !this.watchlist.length) {
      this.container.innerHTML = `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--purple);">Stocks & Portfolio</div>
          <p class="scaffold-desc">
            Add rows (Ticker | Label | Shares) to the "Stocks" tab in Dashboard_Master to view your total, holdings, and watchlist.
          </p>
        </div>
      `;
      return;
    }

    const totalVal = this.overview ? this.overview.totalValue : 0;
    const dayChg = this.overview ? this.overview.dayChange : 0;
    const dayPct = this.overview ? this.overview.dayPct : 0;
    const isUp = dayChg >= 0;

    const topLegend = this.holdings.slice(0, 4);

    this.container.innerHTML = `
      <!-- Card 1: Total Portfolio Hero + Allocation Bar -->
      <div class="metric-card stk-hero-card ${isUp ? "stk-hero-up" : "stk-hero-down"}" style="margin-bottom: 12px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--purple);">Total Portfolio</div>
          <span class="period-badge">${this.holdings.length} Holdings</span>
        </div>

        <div class="summary-block" style="margin-bottom: 0;">
          <div class="primary-row">
            <span class="stk-hero-val">$${this.formatMoney(totalVal)}</span>
          </div>
          <div class="stk-day-row">
            <span class="delta-pill stk-hero-delta ${isUp ? "delta-good" : "delta-warn"}">
              ${this.formatSignedMoney(dayChg)} (${this.formatSignedPct(dayPct)})
            </span>
            <span class="stk-today-lbl">Today</span>
          </div>
        </div>

        ${this.holdings.length ? `
          <div class="stk-alloc-wrap">
            <div class="stk-alloc-bar" aria-label="Portfolio Allocation">
              ${this.holdings.map((h, idx) => `
                <div
                  class="stk-alloc-seg"
                  style="width: ${Math.max(h.weightPct, 1.5)}%; background: ${this.getTickerColor(h.ticker, idx)};"
                  title="${h.ticker}: ${h.weightPct.toFixed(1)}%"
                ></div>
              `).join("")}
            </div>
            <div class="stk-alloc-legend">
              ${topLegend.map((h, idx) => `
                <span class="stk-legend-item">
                  <span class="stk-legend-dot" style="background: ${this.getTickerColor(h.ticker, idx)};"></span>
                  ${h.ticker} ${h.weightPct.toFixed(0)}%
                </span>
              `).join("")}
            </div>
          </div>
        ` : ""}
      </div>

      <!-- Card 2: Performance Breakdown by Holding -->
      ${this.holdings.length ? `
        <div class="metric-card" style="margin-bottom: 12px;">
          <div class="card-top">
            <div class="card-title" style="color: var(--green);">Holdings</div>
            <span class="period-badge">${this.holdings.length} Positions</span>
          </div>

          <div class="stk-list">
            ${this.holdings.map((h, idx) => {
              const hasChg = h.changePct !== null && h.changePct !== undefined;
              const up = hasChg && h.changePct >= 0;
              const accent = this.getTickerColor(h.ticker, idx);
              const pillText = this.holdingChangeMode === "dollar"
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
                    <div class="stk-val-txt">$${this.formatMoney(h.value)}</div>
                    ${hasChg ? `
                      <button
                        type="button"
                        class="stk-chg-pill stk-toggle-pill ${up ? "pos" : "neg"}"
                        aria-label="Toggle percent or dollar change"
                      >${pillText}</button>
                    ` : ""}
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      ` : ""}

      <!-- Card 3: Watchlist -->
      ${this.watchlist.length ? `
        <div class="metric-card">
          <div class="card-top">
            <div class="card-title" style="color: var(--blue);">Watchlist</div>
            <span class="period-badge">${this.watchlist.length} Tracked</span>
          </div>

          <div class="stk-list">
            ${this.watchlist.map((w, idx) => {
              const hasChg = w.changePct !== null && w.changePct !== undefined;
              const up = hasChg && w.changePct >= 0;
              const accent = this.getTickerColor(w.ticker, idx);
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
                      <div class="stk-chg-pill ${up ? "pos" : "neg"}">
                        ${this.formatSignedPct(w.changePct)}
                      </div>
                    ` : ""}
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      ` : ""}
    `;

    // Tap any holding pill to toggle between daily % and holding $ change
    this.container.querySelectorAll(".stk-toggle-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        this.holdingChangeMode = this.holdingChangeMode === "pct" ? "dollar" : "pct";
        this.render();
      });
    });
  }
}