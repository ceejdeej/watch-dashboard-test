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

    // Distinct high-contrast palette for portfolio allocation bar & holding accents
    const palette = [
      "#bf5af2", // Purple
      "#0a84ff", // Blue
      "#30d158", // Green
      "#ff9f0a", // Orange
      "#64d2ff", // Cyan
      "#ff375f", // Pink/Red
      "#ffd60a", // Yellow
      "#ac8e68"  // Warm Taupe
    ];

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
            <span class="delta-pill ${isUp ? "delta-good" : "delta-warn"}">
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
                  style="width: ${Math.max(h.weightPct, 1.2)}%; background: ${palette[idx % palette.length]};"
                  title="${h.ticker}: ${h.weightPct.toFixed(1)}%"
                ></div>
              `).join("")}
            </div>
            <div class="stk-alloc-legend">
              ${topLegend.map((h, idx) => `
                <span class="stk-legend-item">
                  <span class="stk-legend-dot" style="background: ${palette[idx % palette.length]};"></span>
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
            <span class="period-badge">By Weight</span>
          </div>

          <div class="stk-list">
            ${this.holdings.map((h, idx) => {
              const hasChg = h.changePct !== null && h.changePct !== undefined;
              const up = hasChg && h.changePct >= 0;
              const accent = palette[idx % palette.length];
              return `
                <div class="stk-row">
                  <div class="stk-row-leading">
                    <span class="stk-accent-bar" style="background: ${accent};"></span>
                    <div class="stk-row-left">
                      <div class="stk-ticker-line">
                        <span class="stk-primary-txt">${h.ticker}</span>
                        <span class="stk-price-tag">$${this.formatMoney(h.price)}</span>
                      </div>
                      <div class="stk-secondary-txt ${hasChg ? (up ? "pos" : "neg") : ""}">
                        ${hasChg ? `${this.formatSignedPct(h.changePct)} (${this.formatSignedMoney(h.dayChange)})` : h.label}
                      </div>
                    </div>
                  </div>
                  <div class="stk-row-right">
                    <div class="stk-val-txt">$${this.formatMoney(h.value)}</div>
                    <div class="stk-pct-pill">${h.weightPct.toFixed(1)}%</div>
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
            ${this.watchlist.map(w => {
              const hasChg = w.changePct !== null && w.changePct !== undefined;
              const up = hasChg && w.changePct >= 0;
              return `
                <div class="stk-row">
                  <div class="stk-row-left">
                    <div class="stk-primary-txt">${w.ticker}</div>
                    <div class="stk-secondary-txt">${w.label}</div>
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
  }
}