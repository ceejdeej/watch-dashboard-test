/**
 * StocksView
 * Renders an Apple Watch-friendly portfolio overview with privacy-blurred
 * balances (tappable to reveal), allocation bar, holdings with tappable
 * % / $ daily change pills, and an unblurred watchlist.
 */
export class StocksView {
  constructor(containerEl) {
    this.container = containerEl;
    this.overview = null;
    this.holdings = [];
    this.watchlist = [];
    this.holdingChangeMode = "pct"; // "pct" | "dollar"
    this.valuesVisible = false;     // Hide sensitive balances by default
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
    this.valuesVisible = false; // Re-lock balances whenever leaving Stocks
    this.container.classList.add("hidden");
  }

  toggleValuesVisibility() {
    this.valuesVisible = !this.valuesVisible;
    this.render();
  }

  formatMoney(val) {
    const num = Number(val) || 0;
    return num.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  formatSignedMoney(val) {
    const num = Number(val) || 0;
    const sign = num >= 0 ? "+" : "-";
    return `${sign}$${this.formatMoney(Math.abs(num))}`;
  }

  formatSignedPct(val) {
    if (val === null || val === undefined || isNaN(Number(val))) return "--";
    const num = Number(val);
    const sign = num >= 0 ? "+" : "";
    return `${sign}${num.toFixed(2)}%`;
  }

  getTickerColor(ticker, idx) {
    const brandMap = {
      VOO: "#c8102e",
      VTI: "#c8102e",
      VXUS: "#ff9f0a",
      QQQM: "#0a84ff",
      QQQ: "#0a84ff",
      SGOV: "#30d158",
      CASH: "#30d158",
      NVDA: "#76b900",
      MSFT: "#00a4ef",
      AAPL: "#a2aaad",
      AMZN: "#ff9900",
      GOOG: "#4285f4",
      GOOGL: "#4285f4",
      META: "#0668e1",
      TSLA: "#e82127",
      SPY: "#bf5af2"
    };
    const key = String(ticker || "").toUpperCase();
    if (brandMap[key]) return brandMap[key];

    const palette = ["#bf5af2", "#0a84ff", "#ff9f0a", "#30d158", "#ff375f", "#64d2ff"];
    return palette[idx % palette.length];
  }

  render() {
    if (!this.overview && !this.holdings.length && !this.watchlist.length) {
      this.container.innerHTML = `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--purple);">Portfolio</div>
          <p class="scaffold-desc">No rows found in the "Stocks" tab yet.</p>
        </div>
      `;
      return;
    }

    const totalVal = this.overview ? Number(this.overview.totalValue || 0) : 0;
    const dayChg = this.overview ? Number(this.overview.dayChange || 0) : 0;
    const dayPct = this.overview ? Number(this.overview.dayPct || 0) : 0;
    const isUp = dayChg >= 0;
    const isHidden = !this.valuesVisible;

    const topLegend = this.holdings.slice(0, 4);

    const eyeIconSvg = isHidden
      ? `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
           <path stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18M10.58 10.58A3 3 0 0013.42 13.42M9.88 5.09A9.9 9.9 0 0112 4.5c5 0 9.27 3.11 11 7.5a11.7 11.7 0 01-2.16 3.19M6.61 6.61A11.7 11.7 0 001 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84" />
         </svg>`
      : `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
           <path stroke-linecap="round" stroke-linejoin="round" d="M1 12s4-7.5 11-7.5S23 12 23 12s-4 7.5-11 7.5S1 12 1 12z" />
           <circle cx="12" cy="12" r="3" />
         </svg>`;

    this.container.innerHTML = `
      <!-- Card 1: Total Portfolio Hero + Allocation Bar -->
      <div class="metric-card stk-hero-card ${isUp ? "stk-hero-up" : "stk-hero-down"}" style="margin-bottom: 12px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--purple);">Total Portfolio</div>
          <div class="stk-hero-actions">
            <button
              type="button"
              class="stk-vis-btn ${isHidden ? "is-hidden" : ""}"
              data-toggle-visibility
              aria-label="${isHidden ? "Show portfolio values" : "Hide portfolio values"}"
              aria-pressed="${!isHidden}"
            >
              ${eyeIconSvg}
              <span>${isHidden ? "Show" : "Hide"}</span>
            </button>
          </div>
        </div>

        <div class="summary-block" style="margin-bottom: 0;">
          <div class="primary-row">
            <button
              type="button"
              class="stk-val-trigger"
              data-toggle-visibility
              aria-label="${isHidden ? "Tap to reveal portfolio total" : "Tap to hide portfolio total"}"
            >
              ${isHidden
                ? `<span class="stk-hero-val stk-masked-pill stk-masked-hero"><span class="stk-blur-txt">$88,888</span></span>`
                : `<span class="stk-hero-val">$${this.formatMoney(totalVal)}</span>`
              }
            </button>
          </div>
          <div class="stk-day-row">
            <span class="delta-pill stk-hero-delta ${isUp ? "delta-good" : "delta-warn"}">
              ${isHidden
                ? `<span class="stk-blur-inline">${dayChg >= 0 ? "+" : "-"}$888</span> (${this.formatSignedPct(dayPct)})`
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
                title="${h.ticker}: ${h.weightPct}%"
              ></div>
            `).join("")}
          </div>
          <div class="stk-alloc-legend">
            ${topLegend.map((h, idx) => `
              <div class="stk-leg-item">
                <span class="stk-leg-dot" style="background: ${this.getTickerColor(h.ticker, idx)};"></span>
                <span class="stk-leg-txt">${h.ticker} ${Math.round(h.weightPct || 0)}%</span>
              </div>
            `).join("")}
          </div>
        ` : ""}
      </div>

      <!-- Card 2: Holdings -->
      ${this.holdings.length ? `
        <div class="metric-card" style="margin-bottom: 12px;">
          <div class="card-top">
            <div class="card-title" style="color: var(--text);">Holdings</div>
            <span class="period-badge">${this.holdings.length} Positions</span>
          </div>

          <div class="stk-list">
            ${this.holdings.map((h, idx) => {
              const hasChg = h.changePct !== null && h.changePct !== undefined;
              const up = hasChg && h.changePct >= 0;
              const accent = this.getTickerColor(h.ticker, idx);
              const isDollarMode = this.holdingChangeMode === "dollar";
              const pillText = isDollarMode
                ? (isHidden
                  ? `<span class="stk-blur-inline">${(h.dayChange || 0) >= 0 ? "+" : "-"}$88</span>`
                  : this.formatSignedMoney(h.dayChange || 0))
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
                    <button
                      type="button"
                      class="stk-val-trigger"
                      data-toggle-visibility
                      aria-label="${isHidden ? "Tap to reveal holding value" : "Tap to hide holding value"}"
                    >
                      ${isHidden
                        ? `<span class="stk-val-txt stk-masked-pill"><span class="stk-blur-txt">$8,888</span></span>`
                        : `<span class="stk-val-txt">$${this.formatMoney(h.value)}</span>`
                      }
                    </button>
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

      <!-- Card 3: Watchlist (Non-sensitive market prices stay unblurred) -->
      ${this.watchlist.length ? `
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
                      <span class="stk-chg-pill ${up ? "pos" : "neg"}">${this.formatSignedPct(w.changePct)}</span>
                    ` : ""}
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      ` : ""}
    `;

    // Tap the eye button or any blurred balance to toggle visibility
    this.container.querySelectorAll("[data-toggle-visibility]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.toggleValuesVisibility();
      });
    });

    // Tap any holding pill to toggle between daily % and holding $ change
    this.container.querySelectorAll(".stk-toggle-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        this.holdingChangeMode = this.holdingChangeMode === "pct" ? "dollar" : "pct";
        this.render();
      });
    });
  }
}