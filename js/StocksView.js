/**
 * StocksView
 * Scaffold for watchlist quotes and portfolio allocation tracking.
 */
export class StocksView {
  constructor(containerEl) {
    this.container = containerEl;
    this.portfolio = null;
  }

  setData(stocksData) {
    this.portfolio = stocksData;
  }

  show() {
    this.container.classList.remove("hidden");
    this.render();
  }

  hide() {
    this.container.classList.add("hidden");
  }

  render() {
    this.container.innerHTML = `
      <div class="scaffold-card">
        <div class="scaffold-title" style="color: var(--purple);">Stocks & Watchlist</div>
        <p class="scaffold-desc">
          Scaffold ready for live market quotes, daily % movers, and portfolio allocation charts.
        </p>
      </div>
    `;
  }
}