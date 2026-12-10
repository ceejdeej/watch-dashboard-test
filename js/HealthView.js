/**
 * HealthView
 * Renders Apple Health style bar & line cards for Steps, Active Energy,
 * Exercise Minutes, and Weight across independent W / M / 6M / Y timescales.
 */
export class HealthView {
  constructor(containerEl) {
    this.container = containerEl;
    this.records = [];
    this.cardState = {
      steps: { scale: "W", offset: 0 },
      energy: { scale: "W", offset: 0 },
      exercise: { scale: "W", offset: 0 },
      weight: { scale: "W", offset: 0 }
    };
    this.charts = {};
    this.isMounted = false;
    this.touchStartX = 0;
  }

  setData(healthRecords) {
    this.records = Array.isArray(healthRecords)
      ? [...healthRecords].sort((a, b) => a.date.localeCompare(b.date))
      : [];
  }

  getHubSummary() {
    if (!this.records.length) return null;
    const latest = this.records[this.records.length - 1];
    return {
      value: latest.steps.toLocaleString(),
      subtitle: `${latest.activeEnergy} kcal · ${latest.exerciseMinutes}m (${this.formatShortDate(latest.date)})`
    };
  }

  show() {
    this.container.classList.remove("hidden");
    if (!this.isMounted) {
      this.mountLayout();
    }
    this.render();
  }

  hide() {
    this.container.classList.add("hidden");
  }

  mountLayout() {
    const cards = [
      { key: "steps", title: "Steps", unit: "steps", color: "var(--orange)", canvasId: "stepsChartCanvas" },
      { key: "energy", title: "Active Energy", unit: "kcal", color: "var(--red)", canvasId: "energyChartCanvas" },
      { key: "exercise", title: "Exercise Minutes", unit: "min", color: "var(--green)", canvasId: "exerciseChartCanvas" },
      { key: "weight", title: "Weight", unit: "lbs", color: "var(--purple)", canvasId: "weightChartCanvas" }
    ];

    this.container.innerHTML = cards.map((c, idx) => `
      <div class="metric-card swipeable-card" data-metric="${c.key}" style="${idx < cards.length - 1 ? "margin-bottom: 10px;" : ""}">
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
              ${c.key === "weight" ? `<span id="weightDeltaBadge" class="delta-pill hidden"></span>` : ""}
            </div>
          </div>

          <div class="inline-controls">
            <div class="segmented" role="tablist" aria-label="${c.title} Timescale">
              <button data-scale="W" class="scale-tab active">W</button>
              <button data-scale="M" class="scale-tab">M</button>
              <button data-scale="6M" class="scale-tab">6M</button>
              <button data-scale="Y" class="scale-tab">Y</button>
              ${c.key === "weight" ? `<button data-scale="ALL" class="scale-tab">All</button>` : ""}
            </div>
            <div class="inline-nav">
              <button data-shift="-1" class="icon-nav-btn prev-period-btn" aria-label="Previous period">
                <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <button data-shift="1" class="icon-nav-btn next-period-btn" aria-label="Next period" disabled>
                <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <div class="chart-wrap">
          <canvas id="${c.canvasId}"></canvas>
        </div>
      </div>
    `).join("");

    // Independent timescale tabs per card
    this.container.querySelectorAll("[data-scale]").forEach(btn => {
      btn.addEventListener("click", () => {
        const metric = btn.closest("[data-metric]").dataset.metric;
        this.setCardScale(metric, btn.dataset.scale);
      });
    });

    // Independent Prev / Next arrow buttons per card
    this.container.querySelectorAll("[data-shift]").forEach(btn => {
      btn.addEventListener("click", () => {
        const metric = btn.closest("[data-metric]").dataset.metric;
        this.shiftCardPeriod(metric, Number(btn.dataset.shift));
      });
    });

    // Independent touch swipe left/right per card
    this.container.querySelectorAll(".swipeable-card").forEach(card => {
      const metric = card.dataset.metric;
      card.addEventListener("touchstart", e => {
        this.touchStartX = e.changedTouches[0].screenX;
      }, { passive: true });

      card.addEventListener("touchend", e => {
        const deltaX = e.changedTouches[0].screenX - this.touchStartX;
        if (Math.abs(deltaX) > 45) {
          // Swipe right -> older period (-1); swipe left -> newer period (+1)
          this.shiftCardPeriod(metric, deltaX > 0 ? -1 : 1);
        }
      }, { passive: true });
    });

    this.isMounted = true;
  }

  setCardScale(metric, scale) {
    if (!this.cardState[metric]) return;
    this.cardState[metric].scale = scale;
    this.cardState[metric].offset = 0;

    const cardEl = this.container.querySelector(`[data-metric="${metric}"]`);
    cardEl.querySelectorAll(".scale-tab").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.scale === scale);
    });

    this.renderCard(metric);
  }

  shiftCardPeriod(metric, delta) {
    if (!this.cardState[metric] || this.cardState[metric].scale === "ALL") return;
    this.cardState[metric].offset = Math.min(0, this.cardState[metric].offset + delta);
    this.renderCard(metric);
  }

  render() {
    if (!this.isMounted || !this.records.length) return;
    Object.keys(this.cardState).forEach(metric => this.renderCard(metric));
  }

  renderCard(metric) {
    if (!this.isMounted || !this.records.length) return;
    const { scale, offset } = this.cardState[metric];
    const cardEl = this.container.querySelector(`[data-metric="${metric}"]`);
    if (!cardEl) return;

    const isAllTime = scale === "ALL";
    const prevBtn = cardEl.querySelector(".prev-period-btn");
    if (prevBtn) prevBtn.disabled = isAllTime;
    cardEl.querySelector(".next-period-btn").disabled = isAllTime || offset === 0;

    const meta = {
      steps: { field: "steps", canvas: "stepsChartCanvas", type: "bar", color: "#ff9f0a", unit: "steps" },
      energy: { field: "activeEnergy", canvas: "energyChartCanvas", type: "bar", color: "#ff375f", unit: "kcal" },
      exercise: { field: "exerciseMinutes", canvas: "exerciseChartCanvas", type: "bar", color: "#30d158", unit: "min" },
      weight: { field: "weight", canvas: "weightChartCanvas", type: "line", color: "#bf5af2", unit: "lbs" }
    }[metric];

    const series = metric === "weight"
      ? this.buildWeightSeries(scale, offset)
      : this.buildMetricSeries(meta.field, scale, offset);

    const formattedHeadline = typeof series.headlineValue === "number"
      ? series.headlineValue.toLocaleString()
      : series.headlineValue;

    this.container.querySelector(`#${metric}Qualifier`).textContent = series.qualifier;
    this.container.querySelector(`#${metric}PrimaryValue`).textContent = formattedHeadline;
    this.container.querySelector(`#${metric}DateRange`).textContent = series.dateRangeLabel;

    if (metric === "weight") {
      const deltaEl = this.container.querySelector("#weightDeltaBadge");
      if (deltaEl) {
        if (series.deltaText) {
          deltaEl.textContent = series.deltaText;
          deltaEl.className = `delta-pill ${series.deltaClass || ""}`.trim();
        } else {
          deltaEl.className = "delta-pill hidden";
        }
      }
    }

    this.drawChart(metric, meta.canvas, meta.type, series.labels, series.values, meta.color, meta.unit, {
      isAllTime
    });
  }

  buildMetricSeries(field, scale, offset) {
    const totalDays = this.records.length;
    const latestDate = this.parseLocalDate(this.records[totalDays - 1].date);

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

    if (scale === "M") {
      // Calendar month view: fixed slots 1..daysInMonth
      const target = new Date(latestDate.getFullYear(), latestDate.getMonth() + offset, 1);
      const year = target.getFullYear();
      const month = target.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const ymPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;

      const byDate = new Map();
      const monthRecords = [];
      this.records.forEach(r => {
        if (r.date.startsWith(ymPrefix)) {
          byDate.set(r.date, r[field] || 0);
          monthRecords.push(r);
        }
      });

      const labels = [];
      const values = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${ymPrefix}-${String(d).padStart(2, "0")}`;
        labels.push(d === 1 || d % 5 === 0 ? String(d) : "");
        values.push(byDate.has(iso) ? byDate.get(iso) : null);
      }

      const avg = monthRecords.length
        ? Math.round(monthRecords.reduce((s, r) => s + (r[field] || 0), 0) / monthRecords.length)
        : 0;

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: target.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        labels,
        values
      };
    }

    if (scale === "6M") {
      const end = Math.max(182, totalDays + offset * 182);
      const start = Math.max(0, end - 182);
      const slice = this.records.slice(start, end);
      const weeks = [];
      for (let i = 0; i < slice.length; i += 7) {
        const chunk = slice.slice(i, i + 7);
        weeks.push({
          startDate: chunk[0].date,
          avg: Math.round(chunk.reduce((s, r) => s + (r[field] || 0), 0) / chunk.length)
        });
      }
      const avg = Math.round(slice.reduce((s, r) => s + (r[field] || 0), 0) / slice.length);

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        labels: weeks.map((w, i) => (i % 4 === 0 ? this.getMonthAbbrev(w.startDate) : "")),
        values: weeks.map(w => w.avg)
      };
    }

    // Calendar Year view ("Y"): fixed 12 slots Jan..Dec
    const targetYear = latestDate.getFullYear() + offset;
    const yearStr = String(targetYear);
    const monthBuckets = Array.from({ length: 12 }, () => []);
    const yearRecords = [];

    this.records.forEach(r => {
      if (r.date.startsWith(yearStr)) {
        const mIdx = Number(r.date.slice(5, 7)) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          monthBuckets[mIdx].push(r[field] || 0);
          yearRecords.push(r);
        }
      }
    });

    const monthLetters = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    const values = monthBuckets.map(vals =>
      vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null
    );
    const avg = yearRecords.length
      ? Math.round(yearRecords.reduce((s, r) => s + (r[field] || 0), 0) / yearRecords.length)
      : 0;

    return {
      qualifier: "DAILY AVERAGE",
      headlineValue: avg,
      dateRangeLabel: yearStr,
      labels: monthLetters,
      values
    };
  }

  buildWeightSeries(scale, offset) {
    const totalDays = this.records.length;
    const latestDate = this.parseLocalDate(this.records[totalDays - 1].date);

    const calcDelta = (weights) => {
      if (!weights || weights.length < 2) return { deltaText: "", deltaClass: "" };
      const diff = Number((weights[weights.length - 1] - weights[0]).toFixed(1));
      if (diff === 0) return { deltaText: "0.0 lbs", deltaClass: "delta-neutral" };
      const sign = diff > 0 ? "+" : "";
      return {
        deltaText: `${sign}${diff.toFixed(1)} lbs`,
        deltaClass: diff < 0 ? "delta-good" : "delta-warn"
      };
    };

    if (scale === "W") {
      const end = Math.max(7, totalDays + offset * 7);
      const start = Math.max(0, end - 7);
      const slice = this.records.slice(start, end);
      const validWeights = slice.map(r => r.weight).filter(w => w !== null && w !== undefined);
      const latestW = validWeights.length ? validWeights[validWeights.length - 1].toFixed(1) : "--";
      const delta = calcDelta(validWeights);

      return {
        qualifier: "LATEST",
        headlineValue: latestW,
        ...delta,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        labels: slice.map(r => this.getWeekdayLetter(r.date)),
        values: slice.map(r => r.weight)
      };
    }

    if (scale === "M") {
      const target = new Date(latestDate.getFullYear(), latestDate.getMonth() + offset, 1);
      const year = target.getFullYear();
      const month = target.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const ymPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;

      const byDate = new Map();
      const validWeights = [];
      this.records.forEach(r => {
        if (r.date.startsWith(ymPrefix) && r.weight !== null && r.weight !== undefined) {
          byDate.set(r.date, r.weight);
          validWeights.push(r.weight);
        }
      });

      const labels = [];
      const values = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${ymPrefix}-${String(d).padStart(2, "0")}`;
        labels.push(d === 1 || d % 5 === 0 ? String(d) : "");
        values.push(byDate.has(iso) ? byDate.get(iso) : null);
      }

      const avg = validWeights.length
        ? (validWeights.reduce((a, b) => a + b, 0) / validWeights.length).toFixed(1)
        : "--";
      const delta = calcDelta(validWeights);

      return {
        qualifier: "AVERAGE",
        headlineValue: avg,
        ...delta,
        dateRangeLabel: target.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        labels,
        values
      };
    }

    if (scale === "6M") {
      const end = Math.max(182, totalDays + offset * 182);
      const start = Math.max(0, end - 182);
      const slice = this.records.slice(start, end);
      const validWeights = slice.map(r => r.weight).filter(w => w !== null && w !== undefined);
      const avg = validWeights.length
        ? (validWeights.reduce((a, b) => a + b, 0) / validWeights.length).toFixed(1)
        : "--";
      const delta = calcDelta(validWeights);

      const weeks = [];
      for (let i = 0; i < slice.length; i += 7) {
        const chunk = slice.slice(i, i + 7);
        const wVals = chunk.map(r => r.weight).filter(w => w !== null && w !== undefined);
        weeks.push({
          startDate: chunk[0].date,
          avg: wVals.length ? Number((wVals.reduce((a, b) => a + b, 0) / wVals.length).toFixed(1)) : null
        });
      }

      return {
        qualifier: "AVERAGE",
        headlineValue: avg,
        ...delta,
        dateRangeLabel: `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`,
        labels: weeks.map((w, i) => (i % 4 === 0 ? this.getMonthAbbrev(w.startDate) : "")),
        values: weeks.map(w => w.avg)
      };
    }

    if (scale === "ALL") {
      // Group all valid weight entries by calendar month (YYYY-MM) for a smooth all-time curve
      const byMonth = new Map();
      this.records.forEach(r => {
        if (r.weight !== null && r.weight !== undefined && !isNaN(r.weight)) {
          const ym = r.date.slice(0, 7);
          if (!byMonth.has(ym)) byMonth.set(ym, []);
          byMonth.get(ym).push(r.weight);
        }
      });

      const monthKeys = Array.from(byMonth.keys()).sort();
      if (!monthKeys.length) {
        return {
          qualifier: "ALL-TIME AVG",
          headlineValue: "--",
          deltaText: "",
          deltaClass: "",
          dateRangeLabel: "All Time",
          labels: [],
          values: []
        };
      }

      const [startY, startM] = monthKeys[0].split("-").map(Number);
      const [endY, endM] = monthKeys[monthKeys.length - 1].split("-").map(Number);

      const labels = [];
      const values = [];
      const validMonthlyAvgs = [];

      let y = startY;
      let m = startM;
      while (y < endY || (y === endY && m <= endM)) {
        const ym = `${y}-${String(m).padStart(2, "0")}`;
        const d = new Date(y, m - 1, 1);
        labels.push(d.toLocaleDateString("en-US", { month: "short", year: "numeric" }));

        const bucket = byMonth.get(ym);
        if (bucket && bucket.length) {
          const mAvg = Number((bucket.reduce((a, b) => a + b, 0) / bucket.length).toFixed(1));
          values.push(mAvg);
          validMonthlyAvgs.push(mAvg);
        } else {
          values.push(null);
        }

        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }

      const avg = validMonthlyAvgs.length
        ? (validMonthlyAvgs.reduce((a, b) => a + b, 0) / validMonthlyAvgs.length).toFixed(1)
        : "--";
      const delta = calcDelta(validMonthlyAvgs);

      const fmtMonthYear = (yr, mo) =>
        new Date(yr, mo - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });

      return {
        qualifier: "ALL-TIME AVG",
        headlineValue: avg,
        ...delta,
        dateRangeLabel: `${fmtMonthYear(startY, startM)} – ${fmtMonthYear(endY, endM)}`,
        labels,
        values
      };
    }

    // Calendar Year view ("Y"): fixed 12 slots Jan..Dec
    const targetYear = latestDate.getFullYear() + offset;
    const yearStr = String(targetYear);
    const monthBuckets = Array.from({ length: 12 }, () => []);
    const allYearWeights = [];

    this.records.forEach(r => {
      if (r.date.startsWith(yearStr) && r.weight !== null && r.weight !== undefined) {
        const mIdx = Number(r.date.slice(5, 7)) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          monthBuckets[mIdx].push(r.weight);
          allYearWeights.push(r.weight);
        }
      }
    });

    const monthLetters = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    const values = monthBuckets.map(vals =>
      vals.length ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)) : null
    );
    const avg = allYearWeights.length
      ? (allYearWeights.reduce((a, b) => a + b, 0) / allYearWeights.length).toFixed(1)
      : "--";
    const delta = calcDelta(allYearWeights);

    return {
      qualifier: "AVERAGE",
      headlineValue: avg,
      ...delta,
      dateRangeLabel: yearStr,
      labels: monthLetters,
      values
    };
  }

  drawChart(key, canvasId, type, labels, values, color, unit, opts = {}) {
    const canvas = this.container.querySelector(`#${canvasId}`);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    if (this.charts[key]) {
      this.charts[key].destroy();
    }

    const isLine = type === "line";
    const isAllTime = Boolean(opts.isAllTime);

    // Build clean X-axis tick formatter for All-Time monthly curves
    let xTickCallback;
    if (isAllTime && labels.length) {
      const years = new Set(labels.map(l => String(l).slice(-4)));
      const yearStep = years.size > 7 ? 2 : 1;
      const firstYear = Number(String(labels[0]).slice(-4));
      xTickCallback = (val, idx) => {
        const lbl = labels[idx] || "";
        if (labels.length <= 18) {
          return idx % 3 === 0 ? lbl.replace(" 20", " '") : "";
        }
        const [mon, yrStr] = lbl.split(" ");
        const yr = Number(yrStr);
        if (mon === "Jan" && ((yr - firstYear) % yearStep === 0)) {
          return `'${yrStr.slice(-2)}`;
        }
        if (idx === 0 && ["Jan", "Feb", "Mar", "Apr", "May", "Jun"].includes(mon)) {
          return `'${yrStr.slice(-2)}`;
        }
        return "";
      };
    }

    this.charts[key] = new Chart(ctx, {
      type,
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: color,
          borderColor: color,
          borderWidth: isLine ? 2.5 : 0,
          pointRadius: isLine ? (isAllTime ? 0 : (values.length > 15 ? 2 : 3.5)) : 0,
          pointHitRadius: isAllTime ? 8 : 4,
          pointBackgroundColor: color,
          tension: isAllTime ? 0.35 : 0.3,
          spanGaps: true,
          borderRadius: isLine ? 0 : { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0 },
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
              label: c => (c.parsed.y !== null ? `${c.parsed.y.toLocaleString()} ${unit}` : "No data")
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
              autoSkip: false,
              ...(xTickCallback ? { callback: xTickCallback } : {})
            }
          },
          y: {
            position: "right",
            beginAtZero: !isLine,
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
    const clean = String(iso || "").trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(clean)) {
      const [y, m, d] = clean.slice(0, 10).split("-").map(Number);
      return new Date(y, m - 1, d);
    }
    const fallback = new Date(clean);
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