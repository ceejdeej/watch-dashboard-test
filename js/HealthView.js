/**
 * HealthView
 * Encapsulates state, timescale aggregation (D / W / M / 6M / Y),
 * period cycling, and Chart.js rendering for Steps, Active Energy,
 * Exercise Minutes, and Weight.
 */
export class HealthView {
  constructor(containerEl) {
    this.container = containerEl;
    this.records = [];
    this.currentScale = "W";
    this.periodOffset = 0;
    this.charts = {};
    this.isMounted = false;
  }

  setData(healthRecords = []) {
    this.records = [...healthRecords]
      .map(r => ({
        date: r.date,
        steps: Number(r.steps) || 0,
        activeEnergy: Number(r.activeEnergy) || 0,
        exerciseMinutes: Number(r.exerciseMinutes) || 0,
        weight: r.weight !== undefined && r.weight !== null && r.weight !== "" ? Number(r.weight) : null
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
      subtitle: `${latest.activeEnergy} kcal · ${latest.exerciseMinutes}m (${this.formatShortDate(latest.date)})`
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
   * Builds the internal HTML skeleton for all 4 Apple Health metric cards.
   */
  mountMarkup() {
    this.container.innerHTML = `
      <!-- Shared Timescale & Period Controls -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="segmented" role="tablist" aria-label="Timescale" style="margin-bottom: 8px;">
          <button data-scale="D" class="scale-tab">D</button>
          <button data-scale="W" class="scale-tab active">W</button>
          <button data-scale="M" class="scale-tab">M</button>
          <button data-scale="6M" class="scale-tab">6M</button>
          <button data-scale="Y" class="scale-tab">Y</button>
        </div>

        <div class="cycle-bar" style="border-top: none; padding-top: 0; margin-top: 0;">
          <button id="healthPrevBtn" class="cycle-btn">
            <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            Prev
          </button>
          <span id="healthCycleLabel" class="cycle-label">Current · 7 Days</span>
          <button id="healthNextBtn" class="cycle-btn" disabled>
            Next
            <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      <!-- 1. STEPS CARD -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--orange);">Steps</div>
          <span id="stepsDateRange" class="period-badge">--</span>
        </div>
        <div class="summary-block">
          <div id="stepsQualifier" class="qualifier">DAILY AVERAGE</div>
          <div class="primary-row">
            <span id="stepsPrimaryValue" class="primary-val">--</span>
            <span class="primary-unit">steps</span>
          </div>
        </div>
        <div class="chart-wrap"><canvas id="stepsChartCanvas"></canvas></div>
      </div>

      <!-- 2. ACTIVE ENERGY CARD -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--red);">Active Energy</div>
          <span id="energyDateRange" class="period-badge">--</span>
        </div>
        <div class="summary-block">
          <div id="energyQualifier" class="qualifier">DAILY AVERAGE</div>
          <div class="primary-row">
            <span id="energyPrimaryValue" class="primary-val">--</span>
            <span class="primary-unit">kcal</span>
          </div>
        </div>
        <div class="chart-wrap"><canvas id="energyChartCanvas"></canvas></div>
      </div>

      <!-- 3. EXERCISE MINUTES CARD -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--green);">Exercise Minutes</div>
          <span id="exerciseDateRange" class="period-badge">--</span>
        </div>
        <div class="summary-block">
          <div id="exerciseQualifier" class="qualifier">DAILY AVERAGE</div>
          <div class="primary-row">
            <span id="exercisePrimaryValue" class="primary-val">--</span>
            <span class="primary-unit">min</span>
          </div>
        </div>
        <div class="chart-wrap"><canvas id="exerciseChartCanvas"></canvas></div>
      </div>

      <!-- 4. WEIGHT CARD -->
      <div class="metric-card">
        <div class="card-top">
          <div class="card-title" style="color: var(--purple);">Weight</div>
          <span id="weightDateRange" class="period-badge">--</span>
        </div>
        <div class="summary-block">
          <div id="weightQualifier" class="qualifier">LATEST</div>
          <div class="primary-row">
            <span id="weightPrimaryValue" class="primary-val">--</span>
            <span class="primary-unit">lbs</span>
          </div>
        </div>
        <div class="chart-wrap"><canvas id="weightChartCanvas"></canvas></div>
      </div>
    `;

    this.container.querySelectorAll("[data-scale]").forEach(btn => {
      btn.addEventListener("click", () => this.setScale(btn.dataset.scale));
    });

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

    this.container.querySelector("#healthNextBtn").disabled = this.periodOffset === 0;

    const stepsSeries = this.buildMetricSeries("steps", this.currentScale, this.periodOffset);
    const energySeries = this.buildMetricSeries("activeEnergy", this.currentScale, this.periodOffset);
    const exerciseSeries = this.buildMetricSeries("exerciseMinutes", this.currentScale, this.periodOffset);
    const weightSeries = this.buildWeightSeries(this.currentScale, this.periodOffset);

    const periodPrefix = this.periodOffset === 0
      ? "Current"
      : `${Math.abs(this.periodOffset)} period${Math.abs(this.periodOffset) > 1 ? "s" : ""} ago`;
    this.container.querySelector("#healthCycleLabel").textContent = `${periodPrefix} · ${stepsSeries.badgeLabel}`;

    // Update Steps
    this.container.querySelector("#stepsQualifier").textContent = stepsSeries.qualifier;
    this.container.querySelector("#stepsPrimaryValue").textContent = stepsSeries.headlineValue.toLocaleString();
    this.container.querySelector("#stepsDateRange").textContent = stepsSeries.dateRangeLabel;
    this.drawChart("steps", "stepsChartCanvas", "bar", stepsSeries.labels, stepsSeries.values, "#ff9f0a", "steps");

    // Update Active Energy
    this.container.querySelector("#energyQualifier").textContent = energySeries.qualifier;
    this.container.querySelector("#energyPrimaryValue").textContent = energySeries.headlineValue.toLocaleString();
    this.container.querySelector("#energyDateRange").textContent = energySeries.dateRangeLabel;
    this.drawChart("energy", "energyChartCanvas", "bar", energySeries.labels, energySeries.values, "#ff375f", "kcal");

    // Update Exercise Minutes
    this.container.querySelector("#exerciseQualifier").textContent = exerciseSeries.qualifier;
    this.container.querySelector("#exercisePrimaryValue").textContent = exerciseSeries.headlineValue.toLocaleString();
    this.container.querySelector("#exerciseDateRange").textContent = exerciseSeries.dateRangeLabel;
    this.drawChart("exercise", "exerciseChartCanvas", "bar", exerciseSeries.labels, exerciseSeries.values, "#30d158", "min");

    // Update Weight
    this.container.querySelector("#weightQualifier").textContent = weightSeries.qualifier;
    this.container.querySelector("#weightPrimaryValue").textContent = weightSeries.headlineValue;
    this.container.querySelector("#weightDateRange").textContent = weightSeries.dateRangeLabel;
    this.drawChart("weight", "weightChartCanvas", "line", weightSeries.labels, weightSeries.values, "#bf5af2", "lbs");
  }

  buildMetricSeries(field, scale, offset) {
    const totalDays = this.records.length;

    if (scale === "D") {
      const idx = Math.max(0, totalDays - 1 + offset);
      const rec = this.records[idx];
      const val = rec[field] || 0;
      const hourlyWeights = [0,0,0,0,0,0, 0.02,0.05,0.08,0.06,0.05,0.07, 0.11,0.08,0.06,0.07,0.09,0.10, 0.07,0.05,0.03,0.01,0,0];
      const labels = ["12a","","","","","","6a","","","","","","12p","","","","","","6p","","","","","11p"];

      return {
        qualifier: "TOTAL",
        headlineValue: val,
        dateRangeLabel: this.formatShortDate(rec.date),
        badgeLabel: offset === 0 ? "Today" : this.formatShortDate(rec.date),
        labels,
        values: hourlyWeights.map(w => Math.round(val * w))
      };
    }

    const windowMap = { W: 7, M: 30, "6M": 182, Y: 365 };
    const badgeMap = { W: "7 Days", M: "30 Days", "6M": "6 Months", Y: "1 Year" };
    const span = windowMap[scale];

    const end = Math.max(span, totalDays + offset * span);
    const start = Math.max(0, end - span);
    const slice = this.records.slice(start, end);
    const avg = Math.round(slice.reduce((s, r) => s + (r[field] || 0), 0) / slice.length);

    if (scale === "W") {
      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        badgeLabel: badgeMap[scale],
        labels: slice.map(r => this.getWeekdayLetter(r.date)),
        values: slice.map(r => r[field] || 0)
      };
    }

    if (scale === "M") {
      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        badgeLabel: badgeMap[scale],
        labels: slice.map((r, i) => (i % 5 === 0 ? String(Number(r.date.slice(8, 10))) : "")),
        values: slice.map(r => r[field] || 0)
      };
    }

    if (scale === "6M") {
      const weeks = this.chunkWeeklyAverages(slice, field);
      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        badgeLabel: badgeMap[scale],
        labels: weeks.map((w, i) => (i % 4 === 0 ? this.getMonthAbbrev(w.startDate) : "")),
        values: weeks.map(w => w.avg)
      };
    }

    const months = this.groupMonthlyAverages(slice, field);
    return {
      qualifier: "DAILY AVERAGE",
      headlineValue: avg,
      dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
      badgeLabel: badgeMap[scale],
      labels: months.map(m => m.label),
      values: months.map(m => m.avg)
    };
  }

  buildWeightSeries(scale, offset) {
    const valid = this.records.filter(r => r.weight !== null);
    if (!valid.length) {
      return { qualifier: "LATEST", headlineValue: "--", dateRangeLabel: "No entries", labels: [], values: [] };
    }

    const windowMap = { D: 7, W: 7, M: 30, "6M": 182, Y: 365 };
    const span = windowMap[scale] || 7;
    const totalDays = this.records.length;
    const end = Math.max(span, totalDays + offset * span);
    const start = Math.max(0, end - span);

    const slice = this.records.slice(start, end).filter(r => r.weight !== null);
    const points = slice.length ? slice : valid.slice(-7);
    const latest = points[points.length - 1].weight;
    const minW = Math.min(...points.map(p => p.weight));
    const maxW = Math.max(...points.map(p => p.weight));

    return {
      qualifier: `RANGE ${minW.toFixed(1)}–${maxW.toFixed(1)}`,
      headlineValue: latest.toFixed(1),
      dateRangeLabel: `${this.formatShortDate(points[0].date)} – ${this.formatShortDate(points[points.length - 1].date)}`,
      labels: points.map((p, i) =>
        points.length <= 10 || i % Math.ceil(points.length / 6) === 0 ? this.formatShortDate(p.date) : ""
      ),
      values: points.map(p => p.weight)
    };
  }

  chunkWeeklyAverages(records, field) {
    const weeks = [];
    for (let i = 0; i < records.length; i += 7) {
      const chunk = records.slice(i, i + 7);
      const avg = Math.round(chunk.reduce((s, r) => s + (r[field] || 0), 0) / chunk.length);
      weeks.push({ startDate: chunk[0].date, avg });
    }
    return weeks;
  }

  groupMonthlyAverages(records, field) {
    const map = new Map();
    records.forEach(r => {
      const ym = r.date.slice(0, 7);
      if (!map.has(ym)) map.set(ym, []);
      map.get(ym).push(r[field] || 0);
    });
    return Array.from(map.entries()).map(([ym, vals]) => ({
      label: this.getMonthAbbrev(`${ym}-01`).charAt(0),
      avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
    }));
  }

  drawChart(key, canvasId, chartType, labels, values, color, unit) {
    const canvas = this.container.querySelector(`#${canvasId}`);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (this.charts[key]) this.charts[key].destroy();

    const datasetConfig = chartType === "line"
      ? {
          data: values,
          borderColor: color,
          backgroundColor: color,
          borderWidth: 2.2,
          tension: 0.25,
          pointRadius: values.length > 25 ? 1.5 : 3
        }
      : {
          data: values,
          backgroundColor: color,
          borderRadius: { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0 },
          borderSkipped: false,
          barPercentage: values.length > 20 ? 0.72 : 0.55,
          categoryPercentage: 0.85
        };

    this.charts[key] = new Chart(ctx, {
      type: chartType,
      data: { labels, datasets: [datasetConfig] },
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
              label: c => `${c.parsed.y.toLocaleString()} ${unit}`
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
            beginAtZero: chartType === "bar",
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
    if (typeof iso === "string" && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
      const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
      return new Date(y, m - 1, d);
    }
    const fallback = new Date(iso);
    return isNaN(fallback.getTime()) ? new Date() : fallback;
  }

  formatShortDate(iso) {
    return this.parseLocalDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  getWeekdayLetter(iso) {
    return ["S", "M", "T", "W", "T", "F", "S"][this.parseLocalDate(iso).getDay()];
  }

  getMonthAbbrev(iso) {
    return this.parseLocalDate(iso).toLocaleDateString("en-US", { month: "short" });
  }
}