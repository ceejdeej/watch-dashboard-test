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

    this.container.innerHTML = `
      <!-- Card 1: Total Overview Across All Accounts -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--purple);">Total Portfolio</div>
        </div>

        <div class="summary-block" style="margin-bottom: 0;">
          <div class="primary-row">
            <span class="primary-val">$${this.formatMoney(totalVal)}</span>
          </div>
          <div class="stk-day-row">
            <span class="delta-pill ${isUp ? "delta-good" : "delta-warn"}">
              ${this.formatSignedMoney(dayChg)} (${this.formatSignedPct(dayPct)})
            </span>
            <span class="stk-today-lbl">Today</span>
          </div>
        </div>
      </div>

      <!-- Card 2: Performance Breakdown by Holding -->
      ${this.holdings.length ? `
        <div class="metric-card" style="margin-bottom: 10px;">
          <div class="card-top">
            <div class="card-title" style="color: var(--green);">Holdings</div>
            <span class="period-badge">${this.holdings.length} Positions</span>
          </div>

          <div class="stk-list">
            ${this.holdings.map(h => {
              const hasChg = h.changePct !== null && h.changePct !== undefined;
              const up = hasChg && h.changePct >= 0;
              return `
                <div class="stk-row">
                  <div class="stk-row-left">
                    <div class="stk-ticker-line">
                      <span class="stk-primary-txt">${h.ticker}</span>
                      <span class="stk-price-tag">$${this.formatMoney(h.price)}</span>
                    </div>
                    <div class="stk-secondary-txt ${hasChg ? (up ? "pos" : "neg") : ""}">
                      ${hasChg ? `${this.formatSignedPct(h.changePct)} today` : h.label}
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
                      <div class="stk-chg-badge ${up ? "pos" : "neg"}">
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