/**
 * HealthView
 * Encapsulates state, timescale aggregation (D / W / M / 6M / Y),
 * period cycling, and Chart.js rendering for Apple Health metrics.
 */
export class HealthView {
  constructor(containerEl) {
    this.container = containerEl;
    this.records = [];
    this.currentScale = "W";
    this.periodOffset = 0;
    this.stepsChart = null;
    this.isMounted = false;
  }

  setData(healthRecords = []) {
    this.records = [...healthRecords]
      .map(r => ({
        date: r.date,
        steps: Number(r.steps) || 0,
        activeEnergy: Number(r.activeEnergy) || 0,
        exerciseMinutes: Number(r.exerciseMinutes) || 0,
        weight: r.weight !== undefined && r.weight !== null ? Number(r.weight) : null
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  /**
   * Supplies summary stats for the Landing Dashboard's Health tile.
   */
  getHubSummary() {
    if (!this.records.length) return null;
    const latest = this.records[this.records.length - 1];
    return {
      value: latest.steps.toLocaleString(),
      subtitle: `Latest (${this.formatShortDate(latest.date)})`
    };
  }

  show() {
    if (!this.isMounted) {
      this.mountMarkup();
    }
    this.container.classList.remove("hidden");
    this.render();
  }

  hide() {
    this.container.classList.add("hidden");
  }

  /**
   * Builds the internal HTML skeleton for the Health view once.
   */
  mountMarkup() {
    this.container.innerHTML = `
      <div class="metric-card">
        <div class="card-top">
          <div class="card-title" style="color: var(--orange);">
            <svg width="15" height="15" fill="currentColor" viewBox="0 0 24 24">
              <path d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7z" />
            </svg>
            <span>Steps</span>
          </div>
          <span id="healthPeriodBadge" class="period-badge">7 Days</span>
        </div>

        <div class="segmented" role="tablist" aria-label="Timescale">
          <button data-scale="D" class="scale-tab">D</button>
          <button data-scale="W" class="scale-tab active">W</button>
          <button data-scale="M" class="scale-tab">M</button>
          <button data-scale="6M" class="scale-tab">6M</button>
          <button data-scale="Y" class="scale-tab">Y</button>
        </div>

        <div class="summary-block">
          <div id="healthQualifier" class="qualifier">DAILY AVERAGE</div>
          <div class="primary-row">
            <span id="healthPrimaryValue" class="primary-val">--</span>
            <span class="primary-unit">steps</span>
          </div>
          <div id="healthDateRange" class="date-range">--</div>
        </div>

        <div class="chart-wrap">
          <canvas id="stepsChartCanvas"></canvas>
        </div>

        <div class="cycle-bar">
          <button id="healthPrevBtn" class="cycle-btn">
            <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            Prev
          </button>
          <span id="healthCycleLabel" class="cycle-label">Current</span>
          <button id="healthNextBtn" class="cycle-btn" disabled>
            Next
            <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>
    `;

    // Attach timescale tab events
    this.container.querySelectorAll("[data-scale]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.setScale(btn.dataset.scale);
      });
    });

    // Attach period navigation events
    this.container.querySelector("#healthPrevBtn").addEventListener("click", () => this.shiftPeriod(-1));
    this.container.querySelector("#healthNextBtn").addEventListener("click", () => this.shiftPeriod(1));

    this.isMounted = true;
  }

  setScale(scale) {
    this.currentScale = scale;
    this.periodOffset = 0;

    this.container.querySelectorAll(".scale-tab").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.scale === scale);
    });

    this.render();
  }

  shiftPeriod(delta) {
    this.periodOffset = Math.min(0, this.periodOffset + delta);
    this.render();
  }

  render() {
    if (!this.isMounted || !this.records.length) return;

    const nextBtn = this.container.querySelector("#healthNextBtn");
    nextBtn.disabled = this.periodOffset === 0;

    const series = this.buildScaleSeries(this.currentScale, this.periodOffset);

    this.container.querySelector("#healthQualifier").textContent = series.qualifier;
    this.container.querySelector("#healthPrimaryValue").textContent = series.headlineValue.toLocaleString();
    this.container.querySelector("#healthDateRange").textContent = series.dateRangeLabel;
    this.container.querySelector("#healthPeriodBadge").textContent = series.badgeLabel;
    this.container.querySelector("#healthCycleLabel").textContent =
      this.periodOffset === 0
        ? "Current"
        : `${Math.abs(this.periodOffset)} period${Math.abs(this.periodOffset) > 1 ? "s" : ""} ago`;

    this.drawStepsChart(series.labels, series.values);
  }

  buildScaleSeries(scale, offset) {
    const totalDays = this.records.length;

    if (scale === "D") {
      const idx = Math.max(0, totalDays - 1 + offset);
      const rec = this.records[idx];
      const hourlyWeights = [0,0,0,0,0,0, 0.02,0.05,0.08,0.06,0.05,0.07, 0.11,0.08,0.06,0.07,0.09,0.10, 0.07,0.05,0.03,0.01,0,0];
      const labels = ["12a","","","","","","6a","","","","","","12p","","","","","","6p","","","","","11p"];
      const values = hourlyWeights.map(w => Math.round(rec.steps * w));

      return {
        qualifier: "TOTAL",
        headlineValue: rec.steps,
        dateRangeLabel: this.formatFullDate(rec.date),
        badgeLabel: offset === 0 ? "Today" : this.formatShortDate(rec.date),
        labels,
        values
      };
    }

    if (scale === "W") {
      const end = Math.max(7, totalDays + offset * 7);
      const start = Math.max(0, end - 7);
      const slice = this.records.slice(start, end);
      const avg = Math.round(slice.reduce((s, r) => s + r.steps, 0) / slice.length);

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        badgeLabel: "7 Days",
        labels: slice.map(r => this.getWeekdayLetter(r.date)),
        values: slice.map(r => r.steps)
      };
    }

    if (scale === "M") {
      const end = Math.max(30, totalDays + offset * 30);
      const start = Math.max(0, end - 30);
      const slice = this.records.slice(start, end);
      const avg = Math.round(slice.reduce((s, r) => s + r.steps, 0) / slice.length);

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        badgeLabel: "30 Days",
        labels: slice.map((r, i) => (i % 5 === 0 ? String(Number(r.date.slice(8, 10))) : "")),
        values: slice.map(r => r.steps)
      };
    }

    if (scale === "6M") {
      const end = Math.max(182, totalDays + offset * 182);
      const start = Math.max(0, end - 182);
      const slice = this.records.slice(start, end);
      const weeks = this.chunkWeeklyAverages(slice);
      const avg = Math.round(slice.reduce((s, r) => s + r.steps, 0) / slice.length);

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        badgeLabel: "6 Months",
        labels: weeks.map((w, i) => (i % 4 === 0 ? this.getMonthAbbrev(w.startDate) : "")),
        values: weeks.map(w => w.avg)
      };
    }

    // Year (Y)
    const end = Math.max(365, totalDays + offset * 365);
    const start = Math.max(0, end - 365);
    const slice = this.records.slice(start, end);
    const months = this.groupMonthlyAverages(slice);
    const avg = Math.round(slice.reduce((s, r) => s + r.steps, 0) / slice.length);

    return {
      qualifier: "DAILY AVERAGE",
      headlineValue: avg,
      dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
      badgeLabel: "1 Year",
      labels: months.map(m => m.label),
      values: months.map(m => m.avg)
    };
  }

  chunkWeeklyAverages(records) {
    const weeks = [];
    for (let i = 0; i < records.length; i += 7) {
      const chunk = records.slice(i, i + 7);
      const avg = Math.round(chunk.reduce((s, r) => s + r.steps, 0) / chunk.length);
      weeks.push({ startDate: chunk[0].date, avg });
    }
    return weeks;
  }

  groupMonthlyAverages(records) {
    const map = new Map();
    records.forEach(r => {
      const ym = r.date.slice(0, 7);
      if (!map.has(ym)) map.set(ym, []);
      map.get(ym).push(r.steps);
    });
    return Array.from(map.entries()).map(([ym, vals]) => ({
      label: this.getMonthAbbrev(`${ym}-01`).charAt(0),
      avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
    }));
  }

  drawStepsChart(labels, values) {
    const canvas = this.container.querySelector("#stepsChartCanvas");
    const ctx = canvas.getContext("2d");
    if (this.stepsChart) this.stepsChart.destroy();

    this.stepsChart = new Chart(ctx, {
      type: "bar",
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: "#ff9f0a",
          hoverBackgroundColor: "#ffb340",
          borderRadius: { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0 },
          borderSkipped: false,
          barPercentage: values.length > 20 ? 0.72 : 0.55,
          categoryPercentage: 0.85
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#2c2c2e",
            titleColor: "#8e8e93",
            bodyColor: "#ffffff",
            bodyFont: { weight: "700", size: 12 },
            displayColors: false,
            callbacks: {
              label: ctx => `${ctx.parsed.y.toLocaleString()} steps`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            border: { color: "#3a3a3c" },
            ticks: {
              color: "#8e8e93",
              font: { size: 10, weight: "600" },
              maxRotation: 0,
              autoSkip: false
            }
          },
          y: {
            position: "right",
            beginAtZero: true,
            border: { display: false },
            grid: { color: "#2c2c2e", lineWidth: 1 },
            ticks: {
              color: "#8e8e93",
              font: { size: 10, weight: "500" },
              maxTicksLimit: 3,
              callback: v => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : v)
            }
          }
        }
      }
    });
  }

  parseLocalDate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  formatShortDate(iso) {
    return this.parseLocalDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  formatFullDate(iso) {
    return this.parseLocalDate(iso).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  }

  getWeekdayLetter(iso) {
    return ["S", "M", "T", "W", "T", "F", "S"][this.parseLocalDate(iso).getDay()];
  }

  getMonthAbbrev(iso) {
    return this.parseLocalDate(iso).toLocaleDateString("en-US", { month: "short" });
  }
}