/**
 * HealthView
 * Renders Apple Health style bar & line cards split across two sub-tabs:
 *  - Body: Steps, Active Energy, Exercise Minutes, and Weight (W / M / 6M / Y + All for Weight)
 *  - Mind: Screen Time (daily W / M / 6M / Y), Reading Time (monthly Y / All),
 *          and cumulative Books Completed (monthly Y / All)
 */
export class HealthView {
  constructor(containerEl) {
    this.container = containerEl;
    this.records = [];
    this.reading = [];
    this.activeTab = "body"; // "body" | "mind"
    this.cardState = {
      steps: { scale: "W", offset: 0 },
      energy: { scale: "W", offset: 0 },
      exercise: { scale: "W", offset: 0 },
      weight: { scale: "W", offset: 0 },
      screenTime: { scale: "W", offset: 0 },
      readingTime: { scale: "Y", offset: 0 },
      books: { scale: "Y", offset: 0 }
    };
    this.tabMetrics = {
      body: ["steps", "energy", "exercise", "weight"],
      mind: ["screenTime", "readingTime", "books"]
    };
    this.charts = {};
    this.isMounted = false;
    this.touchStartX = 0;
  }

  setData(healthPayload) {
    if (Array.isArray(healthPayload)) {
      // Backward compatibility with legacy cached daily-only array
      this.records = [...healthPayload].sort((a, b) => a.date.localeCompare(b.date));
      this.reading = [];
    } else if (healthPayload && typeof healthPayload === "object") {
      this.records = Array.isArray(healthPayload.daily)
        ? [...healthPayload.daily].sort((a, b) => a.date.localeCompare(b.date))
        : [];
      this.reading = Array.isArray(healthPayload.reading)
        ? [...healthPayload.reading].sort((a, b) => a.month.localeCompare(b.month))
        : [];
    } else {
      this.records = [];
      this.reading = [];
    }
  }

  getHubSummary() {
    if (!this.records.length) return null;
    const latest = this.records[this.records.length - 1];
    return {
      value: latest.steps.toLocaleString(),
      subtitle: `${latest.activeEnergy} kcal · ${latest.exerciseMinutes}m (${this.formatShortDate(latest.date)})`
    };
  }

  getHubTileData() {
    if (!this.records.length) return null;
    const latestRec = this.records[this.records.length - 1];
    const latestDate = this.parseLocalDate(latestRec.date);
    const ymPrefix = latestRec.date.slice(0, 7);
    const monthAbbrev = latestDate.toLocaleDateString("en-US", { month: "short" });

    // Current calendar month's daily step average
    const monthRecs = this.records.filter(r => r.date.startsWith(ymPrefix));
    const avgSteps = monthRecs.length
      ? Math.round(monthRecs.reduce((s, r) => s + (Number(r.steps) || 0), 0) / monthRecs.length)
      : Math.round(Number(latestRec.steps) || 0);

    // Latest weight + 30-day weight trend delta
    const validWeights = this.records
      .filter(r => r.weight !== null && r.weight !== undefined && !isNaN(Number(r.weight)))
      .map(r => ({ date: this.parseLocalDate(r.date), weight: Number(r.weight) }));

    let latestWeight = null;
    let weightDeltaText = "";
    let weightDeltaClass = "";

    if (validWeights.length) {
      const lastW = validWeights[validWeights.length - 1];
      latestWeight = lastW.weight.toFixed(1);
      const cutoffMs = lastW.date.getTime() - 30 * 86400000;
      const inWindow = validWeights.filter(w => w.date.getTime() >= cutoffMs);
      const baseW = inWindow.length >= 2 ? inWindow[0] : (validWeights.length >= 2 ? validWeights[0] : null);
      if (baseW && baseW !== lastW) {
        const diff = Number((lastW.weight - baseW.weight).toFixed(1));
        if (diff === 0) {
          weightDeltaText = "0.0 lb";
          weightDeltaClass = "is-neutral";
        } else {
          weightDeltaText = `${diff > 0 ? "+" : ""}${diff.toFixed(1)} lb`;
          weightDeltaClass = diff < 0 ? "is-good" : "is-warn";
        }
      }
    }

    return {
      monthAbbrev,
      avgSteps,
      latestWeight,
      weightDeltaText,
      weightDeltaClass
    };
  }

  show() {
    this.container.classList.remove("hidden");
    if (!this.isMounted) {
      this.mountLayout();
    }
    this.syncTabVisibility();
    this.render();
  }

  hide() {
    this.destroyCharts();
    this.container.classList.add("hidden");
  }

  destroyCharts() {
    Object.values(this.charts).forEach(ch => {
      if (ch) ch.destroy();
    });
    this.charts = {};
  }

  mountLayout() {
    const bodyCards = [
      {
        key: "steps",
        title: "Steps",
        unit: "steps",
        color: "var(--orange)",
        canvasId: "stepsChartCanvas",
        scales: ["W", "M", "6M", "Y"],
        defaultScale: "W"
      },
      {
        key: "energy",
        title: "Active Energy",
        unit: "kcal",
        color: "var(--red)",
        canvasId: "energyChartCanvas",
        scales: ["W", "M", "6M", "Y"],
        defaultScale: "W"
      },
      {
        key: "exercise",
        title: "Exercise Minutes",
        unit: "min",
        color: "var(--green)",
        canvasId: "exerciseChartCanvas",
        scales: ["W", "M", "6M", "Y"],
        defaultScale: "W"
      },
      {
        key: "weight",
        title: "Weight",
        unit: "lbs",
        color: "var(--purple)",
        canvasId: "weightChartCanvas",
        scales: ["W", "M", "6M", "Y", "ALL"],
        defaultScale: "W",
        badgeId: "weightDeltaBadge"
      }
    ];

    const mindCards = [
      {
        key: "screenTime",
        title: "Screen Time",
        unit: "",
        color: "var(--blue)",
        canvasId: "screenTimeChartCanvas",
        scales: ["W", "M", "6M", "Y"],
        defaultScale: "W"
      },
      {
        key: "readingTime",
        title: "Reading Time",
        unit: "",
        color: "var(--orange)",
        canvasId: "readingTimeChartCanvas",
        scales: ["Y", "ALL"],
        defaultScale: "Y",
        badgeId: "readingTimeTotalBadge"
      },
      {
        key: "books",
        title: "Books Completed",
        unit: "books",
        color: "var(--green)",
        canvasId: "booksChartCanvas",
        scales: ["Y", "ALL"],
        defaultScale: "Y"
      }
    ];

    const renderCardShell = (c, idx, total) => `
      <div class="metric-card swipeable-card" data-metric="${c.key}" style="${idx < total - 1 ? "margin-bottom: 10px;" : ""}">
        <div class="card-top">
          <div class="card-title" style="color: ${c.color};">${c.title}</div>
          <span id="${c.key}DateRange" class="period-badge">--</span>
        </div>

        <div class="summary-row-split">
          <div class="summary-block">
            <div id="${c.key}Qualifier" class="qualifier">DAILY AVERAGE</div>
            <div class="primary-row">
              <span id="${c.key}PrimaryValue" class="primary-val">--</span>
              ${c.unit ? `<span id="${c.key}PrimaryUnit" class="primary-unit">${c.unit}</span>` : ""}
              ${c.badgeId ? `<span id="${c.badgeId}" class="delta-pill hidden"></span>` : ""}
            </div>
          </div>

          <div class="inline-controls">
            <div class="segmented" role="tablist" aria-label="${c.title} Timescale">
              ${c.scales.map(s => `
                <button data-scale="${s}" class="scale-tab ${s === c.defaultScale ? "active" : ""}">${s === "ALL" ? "All" : s}</button>
              `).join("")}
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

        ${c.key === "books" ? `<div id="booksCallout" class="books-callout hidden"><span id="booksCalloutMonth"></span><span id="booksCalloutValue"></span></div>` : ""}

        <div class="chart-wrap">
          <canvas id="${c.canvasId}"></canvas>
        </div>
      </div>
    `;

    this.container.innerHTML = `
      <div class="hlth-subtabs" role="tablist" aria-label="Health Sub-Tabs">
        <button data-health-tab="body" class="hlth-tab-btn ${this.activeTab === "body" ? "active" : ""}">Body</button>
        <button data-health-tab="mind" class="hlth-tab-btn ${this.activeTab === "mind" ? "active" : ""}">Mind</button>
      </div>

      <div id="healthBodyPanel" class="${this.activeTab === "body" ? "" : "hidden"}">
        ${bodyCards.map((c, idx) => renderCardShell(c, idx, bodyCards.length)).join("")}
      </div>

      <div id="healthMindPanel" class="${this.activeTab === "mind" ? "" : "hidden"}">
        ${mindCards.map((c, idx) => renderCardShell(c, idx, mindCards.length)).join("")}
      </div>
    `;

    // Body | Mind sub-tab toggle
    this.container.querySelectorAll("[data-health-tab]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.setActiveTab(btn.dataset.healthTab);
      });
    });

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

  setActiveTab(tab) {
    if (tab !== "body" && tab !== "mind") return;
    if (this.activeTab === tab) return;
    this.activeTab = tab;
    this.destroyCharts();
    this.syncTabVisibility();
    this.render();
  }

  syncTabVisibility() {
    if (!this.isMounted) return;
    this.container.querySelectorAll("[data-health-tab]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.healthTab === this.activeTab);
    });
    const bodyPanel = this.container.querySelector("#healthBodyPanel");
    const mindPanel = this.container.querySelector("#healthMindPanel");
    if (bodyPanel) bodyPanel.classList.toggle("hidden", this.activeTab !== "body");
    if (mindPanel) mindPanel.classList.toggle("hidden", this.activeTab !== "mind");
  }

  setCardScale(metric, scale) {
    if (!this.cardState[metric]) return;
    this.cardState[metric].scale = scale;
    this.cardState[metric].offset = 0;

    const cardEl = this.container.querySelector(`[data-metric="${metric}"]`);
    if (cardEl) {
      cardEl.querySelectorAll(".scale-tab").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.scale === scale);
      });
    }

    this.renderCard(metric);
  }

  shiftCardPeriod(metric, delta) {
    if (!this.cardState[metric] || this.cardState[metric].scale === "ALL") return;
    this.cardState[metric].offset = Math.min(0, this.cardState[metric].offset + delta);
    this.renderCard(metric);
  }

  render() {
    if (!this.isMounted) return;
    const metrics = this.tabMetrics[this.activeTab] || [];
    metrics.forEach(metric => this.renderCard(metric));
  }

  renderCard(metric) {
    if (!this.isMounted) return;
    const state = this.cardState[metric];
    if (!state) return;

    const { scale, offset } = state;
    const cardEl = this.container.querySelector(`[data-metric="${metric}"]`);
    if (!cardEl) return;

    const isAllTime = scale === "ALL";
    const prevBtn = cardEl.querySelector(".prev-period-btn");
    const nextBtn = cardEl.querySelector(".next-period-btn");
    if (prevBtn) prevBtn.disabled = isAllTime;
    if (nextBtn) nextBtn.disabled = isAllTime || offset === 0;

    const meta = {
      steps: { field: "steps", canvas: "stepsChartCanvas", type: "bar", color: "#ff9f0a", unit: "steps" },
      energy: { field: "activeEnergy", canvas: "energyChartCanvas", type: "bar", color: "#ff375f", unit: "kcal" },
      exercise: { field: "exerciseMinutes", canvas: "exerciseChartCanvas", type: "bar", color: "#30d158", unit: "min" },
      weight: { field: "weight", canvas: "weightChartCanvas", type: "line", color: "#bf5af2", unit: "lbs" },
      screenTime: { field: "screenTimeMinutes", canvas: "screenTimeChartCanvas", type: "bar", color: "#0a84ff", unit: "" },
      readingTime: { canvas: "readingTimeChartCanvas", type: "bar", color: "#ff9f0a", unit: "" },
      books: { canvas: "booksChartCanvas", type: "line", color: "#30d158", unit: "books" }
    }[metric];

    if (!meta) return;

    let series;
    if (metric === "weight") {
      series = this.buildWeightSeries(scale, offset);
    } else if (metric === "screenTime") {
      series = this.buildScreenTimeSeries(scale, offset);
    } else if (metric === "readingTime") {
      series = this.buildReadingTimeSeries(scale, offset);
    } else if (metric === "books") {
      series = this.buildBooksSeries(scale, offset);
    } else {
      series = this.buildMetricSeries(meta.field, scale, offset);
    }

    const formattedHeadline = typeof series.headlineValue === "number"
      ? series.headlineValue.toLocaleString()
      : series.headlineValue;

    this.container.querySelector(`#${metric}Qualifier`).textContent = series.qualifier;
    this.container.querySelector(`#${metric}PrimaryValue`).textContent = formattedHeadline;
    this.container.querySelector(`#${metric}DateRange`).textContent = series.dateRangeLabel;

    if (metric === "books") {
      const unitEl = this.container.querySelector("#booksPrimaryUnit");
      if (unitEl && series.unitLabel) {
        unitEl.textContent = series.unitLabel;
      }
    }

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

    if (metric === "readingTime") {
      const badgeEl = this.container.querySelector("#readingTimeTotalBadge");
      if (badgeEl) {
        if (series.totalText) {
          badgeEl.textContent = series.totalText;
          badgeEl.className = "delta-pill delta-neutral";
        } else {
          badgeEl.className = "delta-pill hidden";
        }
      }
    }

    const chartOpts = {
      isAllTime,
      tooltipTitles: series.tooltipTitles
    };

    if (metric === "screenTime" || metric === "readingTime") {
      chartOpts.yTickFormatter = v => this.formatDurationAxis(v);
      chartOpts.tooltipLabel = c => (
        c.parsed.y !== null ? this.formatDuration(c.parsed.y) : "No data"
      );
    } else if (metric === "books") {
      const calloutEl = this.container.querySelector("#booksCallout");
      const calloutMonthEl = this.container.querySelector("#booksCalloutMonth");
      const calloutValEl = this.container.querySelector("#booksCalloutValue");

      const updateBooksCallout = idx => {
        if (!calloutEl || !calloutMonthEl || !calloutValEl) return;
        const val = series.values[idx];
        if (val === null || val === undefined) return;
        const monthLbl = (series.tooltipTitles && series.tooltipTitles[idx]) || series.labels[idx] || "";
        const added = Array.isArray(series.monthlyAdded) ? series.monthlyAdded[idx] : null;
        const word = val === 1 ? "book" : "books";
        calloutMonthEl.textContent = monthLbl;
        calloutValEl.textContent = added !== null && added !== undefined
          ? `${val.toLocaleString()} ${word} (+${added})`
          : `${val.toLocaleString()} ${word}`;
        calloutEl.classList.remove("hidden");
      };

      const latestIdx = series.values.reduce((acc, v, i) => (v !== null && v !== undefined ? i : acc), -1);
      if (latestIdx !== -1) {
        updateBooksCallout(latestIdx);
      } else if (calloutEl) {
        calloutEl.classList.add("hidden");
      }

      chartOpts.fill = true;
      chartOpts.fillColor = "rgba(48, 209, 88, 0.16)";
      chartOpts.beginAtZero = true;
      chartOpts.yTickPrecision = 0;
      chartOpts.onPointFocus = updateBooksCallout;
      chartOpts.tooltipLabel = c => {
        if (c.parsed.y === null) return "No data";
        const total = c.parsed.y;
        const added = Array.isArray(series.monthlyAdded) ? series.monthlyAdded[c.dataIndex] : null;
        const word = total === 1 ? "book" : "books";
        return added !== null && added !== undefined
          ? `${total.toLocaleString()} ${word} (+${added})`
          : `${total.toLocaleString()} ${word}`;
      };
    }

    this.drawChart(metric, meta.canvas, meta.type, series.labels, series.values, meta.color, meta.unit, chartOpts);
  }

  buildMetricSeries(field, scale, offset) {
    const totalDays = this.records.length;
    if (!totalDays) {
      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: "--",
        dateRangeLabel: "--",
        labels: [],
        values: []
      };
    }

    const latestDate = this.parseLocalDate(this.records[totalDays - 1].date);

    if (scale === "W") {
      const end = Math.max(7, totalDays + offset * 7);
      const start = Math.max(0, end - 7);
      const slice = this.records.slice(start, end);
      const avg = slice.length
        ? Math.round(slice.reduce((s, r) => s + (r[field] || 0), 0) / slice.length)
        : 0;

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: slice.length
          ? `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`
          : "--",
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
      const avg = slice.length
        ? Math.round(slice.reduce((s, r) => s + (r[field] || 0), 0) / slice.length)
        : 0;

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: slice.length
          ? `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`
          : "--",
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

  buildScreenTimeSeries(scale, offset) {
    const totalDays = this.records.length;
    if (!totalDays) {
      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: "--",
        dateRangeLabel: "--",
        labels: [],
        values: []
      };
    }

    const latestDate = this.parseLocalDate(this.records[totalDays - 1].date);
    const getVal = r => (this.isValidNumber(r.screenTimeMinutes) ? Number(r.screenTimeMinutes) : null);

    if (scale === "W") {
      const end = Math.max(7, totalDays + offset * 7);
      const start = Math.max(0, end - 7);
      const slice = this.records.slice(start, end);
      const values = slice.map(getVal);
      const valid = values.filter(v => v !== null);
      const avg = valid.length
        ? this.formatDuration(Math.round(valid.reduce((a, b) => a + b, 0) / valid.length))
        : "--";

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: slice.length
          ? `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`
          : "--",
        labels: slice.map(r => this.getWeekdayLetter(r.date)),
        tooltipTitles: slice.map(r => this.formatShortDate(r.date)),
        values
      };
    }

    if (scale === "M") {
      const target = new Date(latestDate.getFullYear(), latestDate.getMonth() + offset, 1);
      const year = target.getFullYear();
      const month = target.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const ymPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;

      const byDate = new Map();
      const validVals = [];
      this.records.forEach(r => {
        if (r.date.startsWith(ymPrefix)) {
          const val = getVal(r);
          if (val !== null) {
            byDate.set(r.date, val);
            validVals.push(val);
          }
        }
      });

      const labels = [];
      const tooltipTitles = [];
      const values = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${ymPrefix}-${String(d).padStart(2, "0")}`;
        labels.push(d === 1 || d % 5 === 0 ? String(d) : "");
        tooltipTitles.push(this.formatShortDate(iso));
        values.push(byDate.has(iso) ? byDate.get(iso) : null);
      }

      const avg = validVals.length
        ? this.formatDuration(Math.round(validVals.reduce((a, b) => a + b, 0) / validVals.length))
        : "--";

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: target.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        labels,
        tooltipTitles,
        values
      };
    }

    if (scale === "6M") {
      const end = Math.max(182, totalDays + offset * 182);
      const start = Math.max(0, end - 182);
      const slice = this.records.slice(start, end);
      const weeks = [];
      const validAll = [];

      for (let i = 0; i < slice.length; i += 7) {
        const chunk = slice.slice(i, i + 7);
        const validChunk = chunk.map(getVal).filter(v => v !== null);
        validAll.push(...validChunk);
        weeks.push({
          startDate: chunk[0].date,
          endDate: chunk[chunk.length - 1].date,
          avg: validChunk.length
            ? Math.round(validChunk.reduce((a, b) => a + b, 0) / validChunk.length)
            : null
        });
      }

      const avg = validAll.length
        ? this.formatDuration(Math.round(validAll.reduce((a, b) => a + b, 0) / validAll.length))
        : "--";

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg,
        dateRangeLabel: slice.length
          ? `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`
          : "--",
        labels: weeks.map((w, i) => (i % 4 === 0 ? this.getMonthAbbrev(w.startDate) : "")),
        tooltipTitles: weeks.map(w => `${this.formatShortDate(w.startDate)} – ${this.formatShortDate(w.endDate)}`),
        values: weeks.map(w => w.avg)
      };
    }

    // Calendar Year view ("Y"): fixed 12 slots Jan..Dec, ignoring blank historical days
    const targetYear = latestDate.getFullYear() + offset;
    const yearStr = String(targetYear);
    const monthBuckets = Array.from({ length: 12 }, () => []);
    const validYear = [];

    this.records.forEach(r => {
      if (r.date.startsWith(yearStr)) {
        const val = getVal(r);
        if (val !== null) {
          const mIdx = Number(r.date.slice(5, 7)) - 1;
          if (mIdx >= 0 && mIdx < 12) {
            monthBuckets[mIdx].push(val);
            validYear.push(val);
          }
        }
      }
    });

    const monthLetters = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    const tooltipTitles = Array.from({ length: 12 }, (_, m) =>
      new Date(targetYear, m, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" })
    );
    const values = monthBuckets.map(vals =>
      vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null
    );
    const avg = validYear.length
      ? this.formatDuration(Math.round(validYear.reduce((a, b) => a + b, 0) / validYear.length))
      : "--";

    return {
      qualifier: "DAILY AVERAGE",
      headlineValue: avg,
      dateRangeLabel: yearStr,
      labels: monthLetters,
      tooltipTitles,
      values
    };
  }

  buildReadingTimeSeries(scale, offset) {
    const byMonth = new Map();
    this.reading.forEach(r => {
      if (r && r.month) byMonth.set(r.month, r);
    });

    const anchorYear = this.reading.length
      ? Number(this.reading[this.reading.length - 1].month.slice(0, 4))
      : new Date().getFullYear();

    if (scale === "ALL") {
      const validKeys = this.reading
        .filter(r => r && r.month && this.isValidNumber(r.readingMinutes))
        .map(r => r.month)
        .sort();

      if (!validKeys.length) {
        return {
          qualifier: "ALL-TIME AVG / MO",
          headlineValue: "--",
          totalText: "",
          dateRangeLabel: "All Time",
          labels: [],
          values: []
        };
      }

      const [startY, startM] = validKeys[0].split("-").map(Number);
      const [endY, endM] = validKeys[validKeys.length - 1].split("-").map(Number);

      const labels = [];
      const values = [];
      const validVals = [];

      let y = startY;
      let m = startM;
      while (y < endY || (y === endY && m <= endM)) {
        const ym = `${y}-${String(m).padStart(2, "0")}`;
        const d = new Date(y, m - 1, 1);
        labels.push(d.toLocaleDateString("en-US", { month: "short", year: "numeric" }));

        const row = byMonth.get(ym);
        if (row && this.isValidNumber(row.readingMinutes)) {
          const mins = Number(row.readingMinutes);
          values.push(mins);
          validVals.push(mins);
        } else {
          values.push(null);
        }

        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }

      const totalMins = validVals.reduce((a, b) => a + b, 0);
      const avg = validVals.length
        ? this.formatDuration(Math.round(totalMins / validVals.length))
        : "--";
      const fmtMonthYear = (yr, mo) =>
        new Date(yr, mo - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });

      return {
        qualifier: "ALL-TIME AVG / MO",
        headlineValue: avg,
        totalText: validVals.length ? `${this.formatDuration(totalMins)} total` : "",
        dateRangeLabel: `${fmtMonthYear(startY, startM)} – ${fmtMonthYear(endY, endM)}`,
        labels,
        values
      };
    }

    // Calendar Year view ("Y"): fixed 12 slots Jan..Dec
    const targetYear = anchorYear + offset;
    const yearStr = String(targetYear);
    const monthLetters = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    const tooltipTitles = [];
    const values = [];
    const validVals = [];

    for (let m = 1; m <= 12; m++) {
      const ym = `${yearStr}-${String(m).padStart(2, "0")}`;
      tooltipTitles.push(
        new Date(targetYear, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" })
      );
      const row = byMonth.get(ym);
      if (row && this.isValidNumber(row.readingMinutes)) {
        const mins = Number(row.readingMinutes);
        values.push(mins);
        validVals.push(mins);
      } else {
        values.push(null);
      }
    }

    const totalMins = validVals.reduce((a, b) => a + b, 0);
    const avg = validVals.length
      ? this.formatDuration(Math.round(totalMins / validVals.length))
      : "--";

    return {
      qualifier: "MONTHLY AVERAGE",
      headlineValue: avg,
      totalText: validVals.length ? `${this.formatDuration(totalMins)} total` : "",
      dateRangeLabel: yearStr,
      labels: monthLetters,
      tooltipTitles,
      values
    };
  }

  buildBooksSeries(scale, offset) {
    const byMonth = new Map();
    this.reading.forEach(r => {
      if (r && r.month) byMonth.set(r.month, r);
    });

    const anchorYear = this.reading.length
      ? Number(this.reading[this.reading.length - 1].month.slice(0, 4))
      : new Date().getFullYear();

    if (scale === "ALL") {
      const monthKeys = Array.from(byMonth.keys()).sort();
      if (!monthKeys.length) {
        return {
          qualifier: "ALL-TIME TOTAL",
          headlineValue: "--",
          unitLabel: "books",
          dateRangeLabel: "All Time",
          labels: [],
          values: [],
          monthlyAdded: []
        };
      }

      const [startY, startM] = monthKeys[0].split("-").map(Number);
      const [endY, endM] = monthKeys[monthKeys.length - 1].split("-").map(Number);

      const labels = [];
      const values = [];
      const monthlyAdded = [];
      let running = 0;

      let y = startY;
      let m = startM;
      while (y < endY || (y === endY && m <= endM)) {
        const ym = `${y}-${String(m).padStart(2, "0")}`;
        const d = new Date(y, m - 1, 1);
        labels.push(d.toLocaleDateString("en-US", { month: "short", year: "numeric" }));

        if (byMonth.has(ym)) {
          const added = Math.max(0, Math.round(Number(byMonth.get(ym).books) || 0));
          running += added;
          values.push(running);
          monthlyAdded.push(added);
        } else {
          values.push(null);
          monthlyAdded.push(null);
        }

        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }

      const fmtMonthYear = (yr, mo) =>
        new Date(yr, mo - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });

      return {
        qualifier: "ALL-TIME TOTAL",
        headlineValue: running,
        unitLabel: running === 1 ? "book" : "books",
        dateRangeLabel: `${fmtMonthYear(startY, startM)} – ${fmtMonthYear(endY, endM)}`,
        labels,
        values,
        monthlyAdded
      };
    }

    // Calendar Year view ("Y"): resets running total to 0 each calendar year
    const targetYear = anchorYear + offset;
    const yearStr = String(targetYear);
    const monthLetters = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    const tooltipTitles = [];
    const values = [];
    const monthlyAdded = [];
    let running = 0;
    let hasAny = false;

    for (let m = 1; m <= 12; m++) {
      const ym = `${yearStr}-${String(m).padStart(2, "0")}`;
      tooltipTitles.push(
        new Date(targetYear, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" })
      );
      if (byMonth.has(ym)) {
        const added = Math.max(0, Math.round(Number(byMonth.get(ym).books) || 0));
        running += added;
        hasAny = true;
        values.push(running);
        monthlyAdded.push(added);
      } else {
        values.push(null);
        monthlyAdded.push(null);
      }
    }

    return {
      qualifier: "YEAR TOTAL",
      headlineValue: hasAny ? running : "--",
      unitLabel: hasAny && running === 1 ? "book" : "books",
      dateRangeLabel: yearStr,
      labels: monthLetters,
      tooltipTitles,
      values,
      monthlyAdded
    };
  }

  buildWeightSeries(scale, offset) {
    const totalDays = this.records.length;
    if (!totalDays) {
      return {
        qualifier: "LATEST",
        headlineValue: "--",
        deltaText: "",
        deltaClass: "",
        dateRangeLabel: "--",
        labels: [],
        values: []
      };
    }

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
        dateRangeLabel: slice.length
          ? `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`
          : "--",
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
        dateRangeLabel: slice.length
          ? `${this.formatShortDate(slice[0].date)} – ${this.formatShortDate(slice[slice.length - 1].date)}`
          : "--",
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
    const isFilled = Boolean(opts.fill);
    const beginAtZero = opts.beginAtZero !== undefined ? opts.beginAtZero : !isLine;

    // Build clean X-axis tick formatter for All-Time monthly views
    let xTickCallback;
    if (isAllTime && labels.length) {
      const years = new Set(labels.map(l => String(l).slice(-4)));
      const yearStep = years.size > 7 ? 2 : 1;
      const firstYear = Number(String(labels[0]).slice(-4));
      xTickCallback = (val, idx) => {
        const lbl = labels[idx] || "";
        if (labels.length <= 6) {
          return lbl.replace(" 20", " '");
        }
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

    const pointRadius = isLine
      ? (isAllTime ? (isFilled && values.length <= 24 ? 2 : 0) : (values.length > 15 ? 2 : 3.5))
      : 0;

    const tooltipCallbacks = {
      label: opts.tooltipLabel || (c => (c.parsed.y !== null ? `${c.parsed.y.toLocaleString()} ${unit}`.trim() : "No data"))
    };

    if (Array.isArray(opts.tooltipTitles) && opts.tooltipTitles.length) {
      tooltipCallbacks.title = items => {
        const idx = items && items[0] ? items[0].dataIndex : -1;
        return idx >= 0 && opts.tooltipTitles[idx] ? opts.tooltipTitles[idx] : (items[0]?.label || "");
      };
    }

    const yTickOpts = {
      color: "#8e8e93",
      font: { size: 10, weight: "500" },
      maxTicksLimit: 3,
      callback: opts.yTickFormatter || (v => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : v))
    };
    if (opts.yTickPrecision !== undefined) {
      yTickOpts.precision = opts.yTickPrecision;
    }

    this.charts[key] = new Chart(ctx, {
      type,
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: isFilled ? (opts.fillColor || color) : color,
          borderColor: color,
          borderWidth: isLine ? 2.5 : 0,
          fill: isFilled,
          pointRadius,
          pointHitRadius: isAllTime ? 8 : 5,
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
        ...(typeof opts.onPointFocus === "function" ? {
          interaction: { mode: "index", intersect: false },
          onHover: (_ev, elements) => {
            if (elements && elements.length) opts.onPointFocus(elements[0].index);
          },
          onClick: (_ev, elements) => {
            if (elements && elements.length) opts.onPointFocus(elements[0].index);
          }
        } : {}),
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#2c2c2e",
            titleColor: "#8e8e93",
            bodyColor: "#ffffff",
            bodyFont: { weight: "700", size: 12 },
            displayColors: false,
            callbacks: tooltipCallbacks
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
            beginAtZero,
            border: { display: false },
            grid: { color: "#2c2c2e", lineWidth: 1 },
            ticks: yTickOpts
          }
        }
      }
    });
  }

  isValidNumber(val) {
    return val !== null && val !== undefined && val !== "" && !isNaN(Number(val));
  }

  formatDuration(minutes) {
    if (!this.isValidNumber(minutes)) return "--";
    const total = Math.max(0, Math.round(Number(minutes)));
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h 0m`;
    return `${h}h ${m}m`;
  }

  formatDurationAxis(minutes) {
    const num = Number(minutes);
    if (isNaN(num) || num <= 0) return "0";
    if (num < 60) return `${Math.round(num)}m`;
    const hrs = num / 60;
    return Number.isInteger(hrs) ? `${hrs}h` : `${hrs.toFixed(1)}h`;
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
