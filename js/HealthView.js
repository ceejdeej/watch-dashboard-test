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
    this.touchStartX = 0;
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
    const cards = [
      { key: "steps", title: "Steps", color: "var(--orange)", unit: "steps", canvas: "stepsChartCanvas" },
      { key: "energy", title: "Active Energy", color: "var(--red)", unit: "kcal", canvas: "energyChartCanvas" },
      { key: "exercise", title: "Exercise Minutes", color: "var(--green)", unit: "min", canvas: "exerciseChartCanvas" },
      { key: "weight", title: "Weight", color: "var(--purple)", unit: "lbs", canvas: "weightChartCanvas" }
    ];

    this.container.innerHTML = cards.map((c, idx) => `
      <div class="metric-card swipeable-card" style="${idx < cards.length - 1 ? "margin-bottom: 10px;" : ""}">
        <div class="card-top">
          <div class="card-title" style="color: ${c.color};">${c.title}</div>
          <span id="${c.key}DateRange" class="period-badge">--</span>
        </div>

        <div class="summary-row-split">
          <div class="summary-block">
            <div id="${c.key}Qualifier" class="qualifier">DAILY AVERAGE</div>
            <div class="primary-row">
              <span id="${c.key}PrimaryValue" class="primary-val">--</span>
              <span class="primary-unit">${c.unit}</span>
            </div>
          </div>

          <div class="inline-controls">
            <div class="segmented" role="tablist" aria-label="Timescale">
              <button data-scale="W" class="scale-tab active">W</button>
              <button data-scale="M" class="scale-tab">M</button>
              <button data-scale="6M" class="scale-tab">6M</button>
              <button data-scale="Y" class="scale-tab">Y</button>
            </div>
            <div class="inline-nav">
              <button data-shift="-1" class="icon-nav-btn" aria-label="Previous period">
                <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <button data-shift="1" class="icon-nav-btn next-period-btn" aria-label="Next period" disabled>
                <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <div class="chart-wrap"><canvas id="${c.canvas}"></canvas></div>
      </div>
    `).join("");

    // Sync timescale tabs across all 4 cards
    this.container.querySelectorAll("[data-scale]").forEach(btn => {
      btn.addEventListener("click", () => this.setScale(btn.dataset.scale));
    });

    // Sync Prev / Next arrow buttons across all 4 cards
    this.container.querySelectorAll("[data-shift]").forEach(btn => {
      btn.addEventListener("click", () => this.shiftPeriod(Number(btn.dataset.shift)));
    });

    // Touch swipe left/right on any card to cycle periods
    this.container.querySelectorAll(".swipeable-card").forEach(card => {
      card.addEventListener("touchstart", e => {
        this.touchStartX = e.changedTouches[0].screenX;
      }, { passive: true });

      card.addEventListener("touchend", e => {
        const deltaX = e.changedTouches[0].screenX - this.touchStartX;
        if (Math.abs(deltaX) > 45) {
          // Swipe right -> older period (-1); swipe left -> newer period (+1)
          this.shiftPeriod(deltaX > 0 ? -1 : 1);
        }
      }, { passive: true });
    });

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

    this.container.querySelectorAll(".next-period-btn").forEach(btn => {
      btn.disabled = this.periodOffset === 0;
    });

    const stepsSeries = this.buildMetricSeries("steps", this.currentScale, this.periodOffset);
    const energySeries = this.buildMetricSeries("activeEnergy", this.currentScale, this.periodOffset);
    const exerciseSeries = this.buildMetricSeries("exerciseMinutes", this.currentScale, this.periodOffset);
    const weightSeries = this.buildWeightSeries(this.currentScale, this.periodOffset);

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
    const latestDate = this.parseLocalDate(this.records[totalDays - 1].date);

    // W: Rolling 7-day window (unchanged)
    if (scale === "W") {
      const end = Math.max(7, totalDays + offset * 7);
      const start = Math.max(0, end - 7);
      const slice = this.records.slice(start, end);
      const avg = Math.round(slice.reduce((s, r) => s + (r[field] || 0), 0) / slice.length);

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        labels: slice.map(r => this.getWeekdayLetter(r.date)),
        values: slice.map(r => r[field] || 0)
      };
    }

    // M: Calendar month (1st through last day of month; future days remain null)
    if (scale === "M") {
      const target = new Date(latestDate.getFullYear(), latestDate.getMonth() + offset, 1);
      const year = target.getFullYear();
      const month = target.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const ymPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;

      const byDay = new Map();
      this.records.forEach(r => {
        if (r.date.startsWith(ymPrefix)) {
          byDay.set(Number(r.date.slice(8, 10)), r[field] || 0);
        }
      });

      const labels = [];
      const values = [];
      const activeVals = [];

      for (let day = 1; day <= daysInMonth; day++) {
        labels.push(day === 1 || day % 5 === 0 ? String(day) : "");
        if (byDay.has(day)) {
          const val = byDay.get(day);
          values.push(val);
          activeVals.push(val);
        } else {
          values.push(null);
        }
      }

      const avg = activeVals.length
        ? Math.round(activeVals.reduce((a, b) => a + b, 0) / activeVals.length)
        : 0;

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: target.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        labels,
        values
      };
    }

    // 6M: Rolling 26-week window
    if (scale === "6M") {
      const span = 182;
      const end = Math.max(span, totalDays + offset * span);
      const start = Math.max(0, end - span);
      const slice = this.records.slice(start, end);
      const avg = Math.round(slice.reduce((s, r) => s + (r[field] || 0), 0) / slice.length);
      const weeks = this.chunkWeeklyAverages(slice, field);

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        labels: weeks.map((w, i) => (i % 4 === 0 ? this.getMonthAbbrev(w.startDate) : "")),
        values: weeks.map(w => w.avg)
      };
    }

    // Y: Fixed Calendar Year (Jan – Dec; unlogged future months remain null)
    const targetYear = latestDate.getFullYear() + offset;
    const monthLetters = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    const buckets = Array.from({ length: 12 }, () => []);

    this.records.forEach(r => {
      if (Number(r.date.slice(0, 4)) === targetYear) {
        const mIdx = Number(r.date.slice(5, 7)) - 1;
        buckets[mIdx].push(r[field] || 0);
      }
    });

    const values = buckets.map(arr =>
      arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null
    );
    const allYearVals = buckets.flat();
    const avg = allYearVals.length
      ? Math.round(allYearVals.reduce((a, b) => a + b, 0) / allYearVals.length)
      : 0;

    return {
      qualifier: "DAILY AVERAGE",
      headlineValue: avg,
      dateRangeLabel: String(targetYear),
      labels: monthLetters,
      values
    };
  }

  buildWeightSeries(scale, offset) {
    const valid = this.records.filter(r => r.weight !== null);
    if (!valid.length) {
      return { qualifier: "LATEST", headlineValue: "--", dateRangeLabel: "No entries", labels: [], values: [] };
    }

    const latestDate = this.parseLocalDate(this.records[this.records.length - 1].date);

    // Calendar Year weight (Jan – Dec monthly average weights)
    if (scale === "Y") {
      const targetYear = latestDate.getFullYear() + offset;
      const monthLetters = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
      const buckets = Array.from({ length: 12 }, () => []);

      valid.forEach(r => {
        if (Number(r.date.slice(0, 4)) === targetYear) {
          buckets[Number(r.date.slice(5, 7)) - 1].push(r.weight);
        }
      });

      const values = buckets.map(arr =>
        arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : null
      );
      const yearWeights = buckets.flat();
      const latest = yearWeights.length ? yearWeights[yearWeights.length - 1] : valid[valid.length - 1].weight;
      const minW = yearWeights.length ? Math.min(...yearWeights) : latest;
      const maxW = yearWeights.length ? Math.max(...yearWeights) : latest;

      return {
        qualifier: `RANGE ${minW.toFixed(1)}–${maxW.toFixed(1)}`,
        headlineValue: latest.toFixed(1),
        dateRangeLabel: String(targetYear),
        labels: monthLetters,
        values
      };
    }

    // Calendar Month weight (Day 1 – Day N)
    if (scale === "M") {
      const target = new Date(latestDate.getFullYear(), latestDate.getMonth() + offset, 1);
      const year = target.getFullYear();
      const month = target.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const ymPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;

      const byDay = new Map();
      valid.forEach(r => {
        if (r.date.startsWith(ymPrefix)) {
          byDay.set(Number(r.date.slice(8, 10)), r.weight);
        }
      });

      const labels = [];
      const values = [];
      const activeWeights = [];

      for (let day = 1; day <= daysInMonth; day++) {
        labels.push(day === 1 || day % 5 === 0 ? String(day) : "");
        if (byDay.has(day)) {
          const w = byDay.get(day);
          values.push(w);
          activeWeights.push(w);
        } else {
          values.push(null);
        }
      }

      const latest = activeWeights.length ? activeWeights[activeWeights.length - 1] : valid[valid.length - 1].weight;
      const minW = activeWeights.length ? Math.min(...activeWeights) : latest;
      const maxW = activeWeights.length ? Math.max(...activeWeights) : latest;

      return {
        qualifier: `RANGE ${minW.toFixed(1)}–${maxW.toFixed(1)}`,
        headlineValue: latest.toFixed(1),
        dateRangeLabel: target.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        labels,
        values
      };
    }

    // W & 6M rolling windows
    const span = scale === "6M" ? 182 : 7;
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