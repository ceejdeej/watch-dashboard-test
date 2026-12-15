/**
 * HealthView
 * Renders Apple Watch-optimized OLED Health charts across two sub-tabs:
 *  - Body: Sleek 3-metric monthly summary switcher (Steps | Energy | Active)
 *          driving a unified Activity bar chart (W / M / Y) + dedicated Weight card (W / M / Y / All)
 *  - Mind: Screen Time bar chart (W / M / Y) + unified Reading card (Books | Time toggle, Y / All)
 */
export class HealthView {
  constructor(containerEl) {
    this.container = containerEl;
    this.records = [];
    this.reading = [];
    this.activeTab = "body";            // "body" | "mind"
    this.activeActivity = "steps";      // "steps" | "energy" | "exercise"
    this.readingMode = "time";          // "time" | "books"
    this.cardState = {
      activity: { scale: "W", offset: 0 },
      weight: { scale: "W", offset: 0 },
      screenTime: { scale: "W", offset: 0 },
      reading: { scale: "Y", offset: 0 }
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
    const latestDateLabel = latestDate.toLocaleDateString("en-US", { month: "short", day: "numeric" });

    // Rolling 30-day daily step average
    const stepsCutoffMs = latestDate.getTime() - 29 * 86400000;
    const recentStepRecs = this.records.filter(r => {
      const d = this.parseLocalDate(r.date);
      return d.getTime() >= stepsCutoffMs && r.steps !== null && r.steps !== undefined && !isNaN(Number(r.steps));
    });
    const avgSteps = recentStepRecs.length
      ? Math.round(recentStepRecs.reduce((s, r) => s + (Number(r.steps) || 0), 0) / recentStepRecs.length)
      : Math.round(Number(latestRec.steps) || 0);

    // Latest weight + 30-day weight trend delta
    const validWeights = this.records
      .filter(r => r.weight !== null && r.weight !== undefined && !isNaN(Number(r.weight)))
      .map(r => ({ date: this.parseLocalDate(r.date), weight: Number(r.weight) }));

    let latestWeight = null;
    let weightDeltaText = "";
    let weightDeltaNum = "";
    let weightDeltaArrow = "";
    let weightDeltaClass = "";
    let weightSeries = [];

    if (validWeights.length) {
      const lastW = validWeights[validWeights.length - 1];
      latestWeight = lastW.weight.toFixed(1);
      const cutoffMs = lastW.date.getTime() - 30 * 86400000;
      const inWindow = validWeights.filter(w => w.date.getTime() >= cutoffMs);
      weightSeries = inWindow.map(w => w.weight);
      const baseW = inWindow.length >= 2 ? inWindow[0] : (validWeights.length >= 2 ? validWeights[0] : null);
      if (baseW && baseW !== lastW) {
        const diff = Number((lastW.weight - baseW.weight).toFixed(1));
        if (diff === 0) {
          weightDeltaNum = "0.0";
          weightDeltaArrow = "→";
          weightDeltaText = "0.0 lb";
          weightDeltaClass = "is-neutral";
        } else {
          weightDeltaNum = `${diff > 0 ? "+" : ""}${diff.toFixed(1)}`;
          weightDeltaArrow = diff < 0 ? "↘" : "↗";
          weightDeltaText = `${weightDeltaNum} lb`;
          weightDeltaClass = diff < 0 ? "is-good" : "is-warn";
        }
      }
    }

    return {
      monthAbbrev,
      latestDateLabel,
      avgSteps,
      latestWeight,
      weightDeltaText,
      weightDeltaNum,
      weightDeltaArrow,
      weightDeltaClass,
      weightSeries
    };
  }

  getCurrentMonthActivityAverages() {
    if (!this.records.length) {
      return { steps: "--", energy: "--", exercise: "--" };
    }
    const ymPrefix = this.records[this.records.length - 1].date.slice(0, 7);
    const monthRecs = this.records.filter(r => r.date.startsWith(ymPrefix));
    const src = monthRecs.length ? monthRecs : this.records.slice(-1);

    const avgSteps = Math.round(src.reduce((s, r) => s + (Number(r.steps) || 0), 0) / src.length);
    const avgEnergy = Math.round(src.reduce((s, r) => s + (Number(r.activeEnergy) || 0), 0) / src.length);
    const avgEx = Math.round(src.reduce((s, r) => s + (Number(r.exerciseMinutes) || 0), 0) / src.length);

    return {
      steps: avgSteps >= 10000 ? `${(avgSteps / 1000).toFixed(1)}k` : avgSteps.toLocaleString(),
      energy: avgEnergy.toLocaleString(),
      exercise: `${avgEx}m`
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
    const dateNavHtml = (dateId) => `
      <div class="hlth-date-nav">
        <button data-shift="-1" class="hlth-nav-btn prev-period-btn" aria-label="Previous period">
          <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <span id="${dateId}" class="period-badge">--</span>
        <button data-shift="1" class="hlth-nav-btn next-period-btn" aria-label="Next period" disabled>
          <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    `;

    const scalePillsHtml = (title, scales, defaultScale, compact = false) => `
      <div class="segmented ${compact ? "is-compact" : ""}" role="tablist" aria-label="${title} Timescale">
        ${scales.map(s => `
          <button data-scale="${s}" class="scale-tab ${s === defaultScale ? "active" : ""}">${s === "ALL" ? "All" : s}</button>
        `).join("")}
      </div>
    `;

    this.container.innerHTML = `
      <div class="hlth-subtabs" role="tablist" aria-label="Health Sub-Tabs">
        <button data-health-tab="body" class="hlth-tab-btn ${this.activeTab === "body" ? "active" : ""}">Body</button>
        <button data-health-tab="mind" class="hlth-tab-btn ${this.activeTab === "mind" ? "active" : ""}">Mind</button>
      </div>

      <!-- BODY TAB (Monthly Summary Switcher + Activity Card + Weight Card) -->
      <div id="healthBodyPanel" class="${this.activeTab === "body" ? "" : "hidden"}">
        <div class="metric-card hlth-summary-bar" role="tablist" aria-label="Activity Metric">
          <button type="button" data-activity="steps" class="hlth-sum-btn active" style="--sum-accent: var(--orange);">
            <span class="hlth-sum-lbl">STEPS</span>
            <span id="sumStepsVal" class="hlth-sum-val">--</span>
            <span class="hlth-sum-bar"></span>
          </button>
          <button type="button" data-activity="energy" class="hlth-sum-btn" style="--sum-accent: var(--rose);">
            <span class="hlth-sum-lbl">ENERGY</span>
            <span id="sumEnergyVal" class="hlth-sum-val">--</span>
            <span class="hlth-sum-bar"></span>
          </button>
          <button type="button" data-activity="exercise" class="hlth-sum-btn" style="--sum-accent: var(--lime);">
            <span class="hlth-sum-lbl">ACTIVE</span>
            <span id="sumExerciseVal" class="hlth-sum-val">--</span>
            <span class="hlth-sum-bar"></span>
          </button>
        </div>

        <!-- Unified Activity Card -->
        <div class="metric-card swipeable-card" data-metric="activity" style="margin-bottom: 10px;">
          <div class="card-top" style="margin-bottom: 6px;">
            <div id="activityTitle" class="card-title" style="color: var(--orange);">Steps</div>
            <span id="activityDeltaBadge" class="delta-pill hidden"></span>
          </div>

          <div class="hlth-card-head">
            <div class="hlth-head-left">
              <div id="activityQualifier" class="qualifier">DAILY AVERAGE</div>
              <div class="primary-row">
                <span id="activityPrimaryValue" class="primary-val">--</span>
                <span id="activityPrimaryUnit" class="primary-unit">steps</span>
              </div>
            </div>
            <div class="hlth-head-right">
              ${dateNavHtml("activityDateRange")}
              ${scalePillsHtml("Activity", ["W", "M", "Y"], "W")}
            </div>
          </div>

          <div class="chart-wrap">
            <canvas id="activityChartCanvas"></canvas>
          </div>
        </div>

        <!-- Dedicated Weight Card -->
        <div class="metric-card swipeable-card" data-metric="weight">
          <div class="card-top" style="margin-bottom: 6px;">
            <div class="card-title" style="color: var(--purple);">Weight</div>
            <span id="weightDeltaBadge" class="delta-pill hidden"></span>
          </div>

          <div class="hlth-card-head">
            <div class="hlth-head-left">
              <div id="weightQualifier" class="qualifier">LATEST</div>
              <div class="primary-row">
                <span id="weightPrimaryValue" class="primary-val">--</span>
                <span class="primary-unit">lbs</span>
              </div>
            </div>
            <div class="hlth-head-right">
              ${dateNavHtml("weightDateRange")}
              ${scalePillsHtml("Weight", ["W", "M", "Y", "ALL"], "W", true)}
            </div>
          </div>

          <div class="chart-wrap">
            <canvas id="weightChartCanvas"></canvas>
          </div>
        </div>
      </div>

      <!-- MIND TAB (Screen Time Card + Unified Reading Card) -->
      <div id="healthMindPanel" class="${this.activeTab === "mind" ? "" : "hidden"}">
        <!-- Screen Time Card -->
        <div class="metric-card swipeable-card" data-metric="screenTime" style="margin-bottom: 10px;">
          <div class="card-top" style="margin-bottom: 6px;">
            <div class="card-title" style="color: var(--blue);">Screen Time</div>
            <span id="screenTimeDeltaBadge" class="delta-pill hidden"></span>
          </div>

          <div class="hlth-card-head">
            <div class="hlth-head-left">
              <div id="screenTimeQualifier" class="qualifier">DAILY AVERAGE</div>
              <div class="primary-row">
                <span id="screenTimePrimaryValue" class="primary-val">--</span>
              </div>
            </div>
            <div class="hlth-head-right">
              ${dateNavHtml("screenTimeDateRange")}
              ${scalePillsHtml("Screen Time", ["W", "M", "Y"], "W")}
            </div>
          </div>

          <div class="chart-wrap">
            <canvas id="screenTimeChartCanvas"></canvas>
          </div>
        </div>

        <!-- Unified Reading Card (Time | Books) -->
        <div class="metric-card swipeable-card" data-metric="reading">
          <div class="card-top" style="margin-bottom: 6px;">
            <div id="readingTitle" class="card-title" style="color: var(--orange);">Reading</div>
            <div class="hlth-mini-toggle" role="tablist" aria-label="Reading Metric">
              <button type="button" data-reading-mode="time" class="hlth-mini-btn active-time">Time</button>
              <button type="button" data-reading-mode="books" class="hlth-mini-btn">Books</button>
            </div>
          </div>

          <div class="hlth-card-head">
            <div class="hlth-head-left">
              <div id="readingQualifier" class="qualifier">DAILY AVERAGE</div>
              <div class="primary-row">
                <span id="readingPrimaryValue" class="primary-val">--</span>
                <span id="readingPrimaryUnit" class="primary-unit"></span>
              </div>
              <span id="readingBadge" class="delta-pill hidden" style="display: inline-block; margin-top: 4px;"></span>
            </div>
            <div class="hlth-head-right">
              ${dateNavHtml("readingDateRange")}
              ${scalePillsHtml("Reading", ["Y", "ALL"], "Y")}
            </div>
          </div>

          <div class="chart-wrap">
            <canvas id="readingChartCanvas"></canvas>
          </div>
        </div>
      </div>
    `;

    // Body | Mind sub-tab toggle
    this.container.querySelectorAll("[data-health-tab]").forEach(btn => {
      btn.addEventListener("click", () => this.setActiveTab(btn.dataset.healthTab));
    });

    // Body 3-metric summary switcher
    this.container.querySelectorAll("[data-activity]").forEach(btn => {
      btn.addEventListener("click", () => this.setActiveActivity(btn.dataset.activity));
    });

    // Mind Reading Books | Time toggle
    this.container.querySelectorAll("[data-reading-mode]").forEach(btn => {
      btn.addEventListener("click", () => this.setReadingMode(btn.dataset.readingMode));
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

  setActiveActivity(activityKey) {
    if (!["steps", "energy", "exercise"].includes(activityKey)) return;
    this.activeActivity = activityKey;
    this.container.querySelectorAll("[data-activity]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.activity === activityKey);
    });
    this.renderCard("activity");
  }

  setReadingMode(mode) {
    if (mode !== "books" && mode !== "time") return;
    this.readingMode = mode;
    this.container.querySelectorAll("[data-reading-mode]").forEach(btn => {
      const isBtnBooks = btn.dataset.readingMode === "books";
      btn.className = `hlth-mini-btn ${
        btn.dataset.readingMode === mode ? (isBtnBooks ? "active-books" : "active-time") : ""
      }`.trim();
    });
    this.renderCard("reading");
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
    if (this.activeTab === "body") {
      this.renderBodySummaryBar();
      this.renderCard("activity");
      this.renderCard("weight");
    } else {
      this.renderCard("screenTime");
      this.renderCard("reading");
    }
  }

  renderBodySummaryBar() {
    const avgs = this.getCurrentMonthActivityAverages();
    const sEl = this.container.querySelector("#sumStepsVal");
    const eEl = this.container.querySelector("#sumEnergyVal");
    const xEl = this.container.querySelector("#sumExerciseVal");
    if (sEl) sEl.textContent = avgs.steps;
    if (eEl) eEl.textContent = avgs.energy;
    if (xEl) xEl.textContent = avgs.exercise;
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
    if (prevBtn) {
      prevBtn.disabled = isAllTime;
      prevBtn.classList.toggle("hidden", isAllTime);
    }
    if (nextBtn) {
      nextBtn.disabled = isAllTime || offset === 0;
      nextBtn.classList.toggle("hidden", isAllTime);
    }

    if (metric === "activity") {
      const actMeta = {
        steps: { field: "steps", title: "Steps", color: "#ff9f0a", unit: "steps" },
        energy: { field: "activeEnergy", title: "Active Energy", color: "#ff5c7c", unit: "kcal" },
        exercise: { field: "exerciseMinutes", title: "Exercise Minutes", color: "#9ee02e", unit: "min" }
      }[this.activeActivity];

      const series = this.buildMetricSeries(actMeta.field, scale, offset);
      const prevSeries = this.buildMetricSeries(actMeta.field, scale, offset - 1);

      const titleEl = this.container.querySelector("#activityTitle");
      if (titleEl) {
        titleEl.textContent = actMeta.title;
        titleEl.style.color = actMeta.color;
      }
      this.container.querySelector("#activityQualifier").textContent = series.qualifier;
      this.container.querySelector("#activityPrimaryValue").textContent =
        typeof series.headlineValue === "number" ? series.headlineValue.toLocaleString() : series.headlineValue;
      this.container.querySelector("#activityPrimaryUnit").textContent = actMeta.unit;
      this.container.querySelector("#activityDateRange").textContent = series.dateRangeLabel;

      const deltaEl = this.container.querySelector("#activityDeltaBadge");
      if (deltaEl) {
        if (typeof series.rawAvg === "number" && typeof prevSeries.rawAvg === "number" && prevSeries.rawAvg > 0 && series.rawAvg > 0) {
          const pctDiff = Math.round(((series.rawAvg - prevSeries.rawAvg) / prevSeries.rawAvg) * 100);
          if (pctDiff !== 0) {
            deltaEl.textContent = `${pctDiff > 0 ? "+" : ""}${pctDiff}%`;
            deltaEl.className = `delta-pill ${pctDiff > 0 ? "delta-good" : "delta-warn"}`;
          } else {
            deltaEl.className = "delta-pill hidden";
          }
        } else {
          deltaEl.className = "delta-pill hidden";
        }
      }

      this.drawChart("activity", "activityChartCanvas", "bar", series.labels, series.values, actMeta.color, actMeta.unit, {
        isAllTime: false,
        avgLine: series.rawAvg,
        tooltipTitles: series.tooltipTitles
      });
      return;
    }

    if (metric === "weight") {
      const series = this.buildWeightSeries(scale, offset);
      this.container.querySelector("#weightQualifier").textContent = series.qualifier;
      this.container.querySelector("#weightPrimaryValue").textContent = series.headlineValue;
      this.container.querySelector("#weightDateRange").textContent = series.dateRangeLabel;

      const deltaEl = this.container.querySelector("#weightDeltaBadge");
      if (deltaEl) {
        if (series.deltaText) {
          deltaEl.textContent = series.deltaText;
          deltaEl.className = `delta-pill ${series.deltaClass || ""}`.trim();
        } else {
          deltaEl.className = "delta-pill hidden";
        }
      }

      this.drawChart("weight", "weightChartCanvas", "line", series.labels, series.values, "#bf5af2", "lbs", {
        isAllTime,
        fill: true,
        tooltipTitles: series.tooltipTitles
      });
      return;
    }

    if (metric === "screenTime") {
      const series = this.buildScreenTimeSeries(scale, offset);
      const prevSeries = this.buildScreenTimeSeries(scale, offset - 1);

      this.container.querySelector("#screenTimeQualifier").textContent = series.qualifier;
      this.container.querySelector("#screenTimePrimaryValue").textContent = series.headlineValue;
      this.container.querySelector("#screenTimeDateRange").textContent = series.dateRangeLabel;

      const deltaEl = this.container.querySelector("#screenTimeDeltaBadge");
      if (deltaEl) {
        if (typeof series.rawAvg === "number" && typeof prevSeries.rawAvg === "number" && prevSeries.rawAvg > 0) {
          const diffMin = Math.round(series.rawAvg - prevSeries.rawAvg);
          if (diffMin !== 0) {
            const sign = diffMin > 0 ? "+" : "-";
            deltaEl.textContent = `${sign}${this.formatDuration(Math.abs(diffMin))}`;
            // Lower screen time is good (green); higher is warn (red)
            deltaEl.className = `delta-pill ${diffMin < 0 ? "delta-good" : "delta-warn"}`;
          } else {
            deltaEl.className = "delta-pill hidden";
          }
        } else {
          deltaEl.className = "delta-pill hidden";
        }
      }

      this.drawChart("screenTime", "screenTimeChartCanvas", "bar", series.labels, series.values, "#0a84ff", "", {
        isAllTime: false,
        avgLine: series.rawAvg,
        tooltipTitles: series.tooltipTitles,
        yTickFormatter: v => this.formatDurationAxis(v),
        tooltipLabel: c => (c.parsed.y !== null ? this.formatDuration(c.parsed.y) : "No data")
      });
      return;
    }

    if (metric === "reading") {
      const isBooks = this.readingMode === "books";
      const titleEl = this.container.querySelector("#readingTitle");
      const unitEl = this.container.querySelector("#readingPrimaryUnit");
      const badgeEl = this.container.querySelector("#readingBadge");

      if (isBooks) {
        const series = this.buildBooksSeries(scale, offset);
        if (titleEl) {
          titleEl.textContent = "Reading";
          titleEl.style.color = "#30d158";
        }
        this.container.querySelector("#readingQualifier").textContent = series.qualifier;
        this.container.querySelector("#readingPrimaryValue").textContent =
          typeof series.headlineValue === "number" ? series.headlineValue.toLocaleString() : series.headlineValue;
        this.container.querySelector("#readingDateRange").textContent = series.dateRangeLabel;
        if (unitEl) {
          unitEl.textContent = series.unitLabel || "books";
          unitEl.classList.remove("hidden");
        }
        if (badgeEl) {
          if (series.paceText) {
            badgeEl.textContent = series.paceText;
            badgeEl.className = "delta-pill delta-neutral";
          } else {
            badgeEl.className = "delta-pill hidden";
          }
        }

        this.drawChart("reading", "readingChartCanvas", "line", series.labels, series.values, "#30d158", "books", {
          isAllTime,
          fill: true,
          beginAtZero: true,
          yTickPrecision: 0,
          tooltipTitles: series.tooltipTitles,
          tooltipLabel: c => {
            if (c.parsed.y === null) return "No data";
            const total = c.parsed.y;
            const added = Array.isArray(series.monthlyAdded) ? series.monthlyAdded[c.dataIndex] : null;
            const word = total === 1 ? "book" : "books";
            return added !== null && added !== undefined
              ? `${total.toLocaleString()} ${word} (+${added})`
              : `${total.toLocaleString()} ${word}`;
          }
        });
      } else {
        const series = this.buildReadingTimeSeries(scale, offset);
        if (titleEl) {
          titleEl.textContent = "Reading";
          titleEl.style.color = "#ff9f0a";
        }
        this.container.querySelector("#readingQualifier").textContent = series.qualifier;
        this.container.querySelector("#readingPrimaryValue").textContent = series.headlineValue;
        this.container.querySelector("#readingDateRange").textContent = series.dateRangeLabel;
        if (unitEl) {
          unitEl.textContent = "";
          unitEl.classList.add("hidden");
        }
        if (badgeEl) {
          if (series.totalText) {
            badgeEl.textContent = series.totalText;
            badgeEl.className = "delta-pill delta-neutral";
          } else {
            badgeEl.className = "delta-pill hidden";
          }
        }

        this.drawChart("reading", "readingChartCanvas", "bar", series.labels, series.values, "#ff9f0a", "", {
          isAllTime,
          avgLine: series.rawAvg,
          tooltipTitles: series.tooltipTitles,
          yTickFormatter: v => this.formatDurationAxis(v),
          tooltipLabel: c => {
            if (c.parsed.y === null) return "No data";
            const meta = Array.isArray(series.monthlyMeta) ? series.monthlyMeta[c.dataIndex] : null;
            const dailyStr = `${this.formatDuration(c.parsed.y)}/d`;
            if (!meta) return dailyStr;
            const totalStr = this.formatDuration(meta.totalMins);
            return meta.isCurrent
              ? `${dailyStr} · ${totalStr} (${meta.days}d)`
              : `${dailyStr} · ${totalStr} total`;
          }
        });
      }
    }
  }

  buildMetricSeries(field, scale, offset) {
    const totalDays = this.records.length;
    if (!totalDays) {
      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: "--",
        rawAvg: null,
        dateRangeLabel: "--",
        labels: [],
        values: []
      };
    }

    const latestDate = this.parseLocalDate(this.records[totalDays - 1].date);

    if (scale === "W") {
      const end = totalDays + offset * 7;
      const start = end - 7;
      if (end <= 0) {
        return { qualifier: "DAILY AVERAGE", headlineValue: "--", rawAvg: null, dateRangeLabel: "--", labels: [], values: [] };
      }
      const slice = this.records.slice(Math.max(0, start), Math.max(0, end));
      const avg = slice.length
        ? Math.round(slice.reduce((s, r) => s + (r[field] || 0), 0) / slice.length)
        : 0;

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: slice.length ? avg : "--",
        rawAvg: slice.length ? avg : null,
        dateRangeLabel: slice.length
          ? this.formatCompactRange(slice[0].date, slice[slice.length - 1].date)
          : "--",
        labels: slice.map(r => this.getWeekdayLetter(r.date)),
        tooltipTitles: slice.map(r => this.formatShortDate(r.date)),
        values: slice.map(r => r[field] || 0)
      };
    }

    if (scale === "M") {
      // Full calendar month: fixed slots 1..daysInMonth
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
      const tooltipTitles = [];
      const values = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${ymPrefix}-${String(d).padStart(2, "0")}`;
        labels.push(d === 1 || d % 5 === 0 ? String(d) : "");
        tooltipTitles.push(this.formatShortDate(iso));
        values.push(byDate.has(iso) ? byDate.get(iso) : null);
      }

      const avg = monthRecords.length
        ? Math.round(monthRecords.reduce((s, r) => s + (r[field] || 0), 0) / monthRecords.length)
        : null;

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: avg !== null ? avg : "--",
        rawAvg: avg,
        dateRangeLabel: target.toLocaleDateString("en-US", { month: "short", year: "numeric" }),
        labels,
        tooltipTitles,
        values
      };
    }

    // Calendar Year view ("Y"): full fixed 12 slots Jan..Dec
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
    const tooltipTitles = Array.from({ length: 12 }, (_, m) =>
      new Date(targetYear, m, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" })
    );
    const values = monthBuckets.map(vals =>
      vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null
    );
    const avg = yearRecords.length
      ? Math.round(yearRecords.reduce((s, r) => s + (r[field] || 0), 0) / yearRecords.length)
      : null;

    return {
      qualifier: "DAILY AVERAGE",
      headlineValue: avg !== null ? avg : "--",
      rawAvg: avg,
      dateRangeLabel: yearStr,
      labels: monthLetters,
      tooltipTitles,
      values
    };
  }

  buildScreenTimeSeries(scale, offset) {
    const totalDays = this.records.length;
    if (!totalDays) {
      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: "--",
        rawAvg: null,
        dateRangeLabel: "--",
        labels: [],
        values: []
      };
    }

    const latestDate = this.parseLocalDate(this.records[totalDays - 1].date);
    const getVal = r => (this.isValidNumber(r.screenTimeMinutes) ? Number(r.screenTimeMinutes) : null);

    if (scale === "W") {
      const end = totalDays + offset * 7;
      const start = end - 7;
      if (end <= 0) {
        return { qualifier: "DAILY AVERAGE", headlineValue: "--", rawAvg: null, dateRangeLabel: "--", labels: [], values: [] };
      }
      const slice = this.records.slice(Math.max(0, start), Math.max(0, end));
      const values = slice.map(getVal);
      const valid = values.filter(v => v !== null);
      const rawAvg = valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : null;

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: rawAvg !== null ? this.formatDuration(rawAvg) : "--",
        rawAvg,
        dateRangeLabel: slice.length
          ? this.formatCompactRange(slice[0].date, slice[slice.length - 1].date)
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

      const rawAvg = validVals.length ? Math.round(validVals.reduce((a, b) => a + b, 0) / validVals.length) : null;

      return {
        qualifier: "DAILY AVERAGE",
        headlineValue: rawAvg !== null ? this.formatDuration(rawAvg) : "--",
        rawAvg,
        dateRangeLabel: target.toLocaleDateString("en-US", { month: "short", year: "numeric" }),
        labels,
        tooltipTitles,
        values
      };
    }

    // Calendar Year view ("Y"): full fixed 12 slots Jan..Dec, ignoring blank historical days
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
    const rawAvg = validYear.length ? Math.round(validYear.reduce((a, b) => a + b, 0) / validYear.length) : null;

    return {
      qualifier: "DAILY AVERAGE",
      headlineValue: rawAvg !== null ? this.formatDuration(rawAvg) : "--",
      rawAvg,
      dateRangeLabel: yearStr,
      labels: monthLetters,
      tooltipTitles,
      values
    };
  }

  getDaysForReadingMonth(year, month1To12) {
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth() + 1;
    const fullDays = new Date(year, month1To12, 0).getDate();
    if (year === curY && month1To12 === curM) {
      return { days: Math.max(1, now.getDate()), isCurrent: true };
    }
    return { days: fullDays, isCurrent: false };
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
          qualifier: "ALL-TIME DAILY AVG",
          headlineValue: "--",
          rawAvg: null,
          totalText: "",
          dateRangeLabel: "All Time",
          labels: [],
          values: [],
          monthlyMeta: []
        };
      }

      const [startY, startM] = validKeys[0].split("-").map(Number);
      const [endY, endM] = validKeys[validKeys.length - 1].split("-").map(Number);

      const labels = [];
      const values = [];
      const monthlyMeta = [];
      let sumTotalMins = 0;
      let sumTotalDays = 0;

      let y = startY;
      let m = startM;
      while (y < endY || (y === endY && m <= endM)) {
        const ym = `${y}-${String(m).padStart(2, "0")}`;
        const d = new Date(y, m - 1, 1);
        labels.push(d.toLocaleDateString("en-US", { month: "short", year: "numeric" }));

        const row = byMonth.get(ym);
        if (row && this.isValidNumber(row.readingMinutes)) {
          const totalMins = Number(row.readingMinutes);
          const { days, isCurrent } = this.getDaysForReadingMonth(y, m);
          const dailyAvg = Math.round(totalMins / days);
          values.push(dailyAvg);
          monthlyMeta.push({ totalMins, days, isCurrent });
          sumTotalMins += totalMins;
          sumTotalDays += days;
        } else {
          values.push(null);
          monthlyMeta.push(null);
        }

        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }

      const rawAvg = sumTotalDays > 0 ? Math.round(sumTotalMins / sumTotalDays) : null;
      const fmtMonthYear = (yr, mo) =>
        new Date(yr, mo - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });

      return {
        qualifier: "ALL-TIME DAILY AVG",
        headlineValue: rawAvg !== null ? this.formatDuration(rawAvg) : "--",
        rawAvg,
        totalText: sumTotalDays > 0 ? `${this.formatDuration(sumTotalMins)} total` : "",
        dateRangeLabel: `${fmtMonthYear(startY, startM)} – ${fmtMonthYear(endY, endM)}`,
        labels,
        values,
        monthlyMeta
      };
    }

    // Calendar Year view ("Y"): full fixed 12 slots Jan..Dec
    const targetYear = anchorYear + offset;
    const yearStr = String(targetYear);
    const monthLetters = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    const tooltipTitles = [];
    const values = [];
    const monthlyMeta = [];
    let sumTotalMins = 0;
    let sumTotalDays = 0;

    for (let m = 1; m <= 12; m++) {
      const ym = `${yearStr}-${String(m).padStart(2, "0")}`;
      tooltipTitles.push(
        new Date(targetYear, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" })
      );
      const row = byMonth.get(ym);
      if (row && this.isValidNumber(row.readingMinutes)) {
        const totalMins = Number(row.readingMinutes);
        const { days, isCurrent } = this.getDaysForReadingMonth(targetYear, m);
        const dailyAvg = Math.round(totalMins / days);
        values.push(dailyAvg);
        monthlyMeta.push({ totalMins, days, isCurrent });
        sumTotalMins += totalMins;
        sumTotalDays += days;
      } else {
        values.push(null);
        monthlyMeta.push(null);
      }
    }

    const rawAvg = sumTotalDays > 0 ? Math.round(sumTotalMins / sumTotalDays) : null;

    return {
      qualifier: "DAILY AVERAGE",
      headlineValue: rawAvg !== null ? this.formatDuration(rawAvg) : "--",
      rawAvg,
      totalText: sumTotalDays > 0 ? `${this.formatDuration(sumTotalMins)} total` : "",
      dateRangeLabel: yearStr,
      labels: monthLetters,
      tooltipTitles,
      values,
      monthlyMeta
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
          paceText: "",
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
      let loggedMonths = 0;

      let y = startY;
      let m = startM;
      while (y < endY || (y === endY && m <= endM)) {
        const ym = `${y}-${String(m).padStart(2, "0")}`;
        const d = new Date(y, m - 1, 1);
        labels.push(d.toLocaleDateString("en-US", { month: "short", year: "numeric" }));

        if (byMonth.has(ym)) {
          const added = Math.max(0, Math.round(Number(byMonth.get(ym).books) || 0));
          running += added;
          loggedMonths += 1;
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
        paceText: loggedMonths ? `${(running / loggedMonths).toFixed(1)} / mo` : "",
        dateRangeLabel: `${fmtMonthYear(startY, startM)} – ${fmtMonthYear(endY, endM)}`,
        labels,
        values,
        monthlyAdded
      };
    }

    // Calendar Year view ("Y"): full fixed 12 slots Jan..Dec, resets each calendar year
    const targetYear = anchorYear + offset;
    const yearStr = String(targetYear);
    const monthLetters = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    const tooltipTitles = [];
    const values = [];
    const monthlyAdded = [];
    let running = 0;
    let loggedMonths = 0;

    for (let m = 1; m <= 12; m++) {
      const ym = `${yearStr}-${String(m).padStart(2, "0")}`;
      tooltipTitles.push(
        new Date(targetYear, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" })
      );
      if (byMonth.has(ym)) {
        const added = Math.max(0, Math.round(Number(byMonth.get(ym).books) || 0));
        running += added;
        loggedMonths += 1;
        values.push(running);
        monthlyAdded.push(added);
      } else {
        values.push(null);
        monthlyAdded.push(null);
      }
    }

    return {
      qualifier: "YEAR TOTAL",
      headlineValue: loggedMonths ? running : "--",
      unitLabel: loggedMonths && running === 1 ? "book" : "books",
      paceText: loggedMonths ? `${(running / loggedMonths).toFixed(1)} / mo` : "",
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
          ? this.formatCompactRange(slice[0].date, slice[slice.length - 1].date)
          : "--",
        labels: slice.map(r => this.getWeekdayLetter(r.date)),
        tooltipTitles: slice.map(r => this.formatShortDate(r.date)),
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
      const tooltipTitles = [];
      const values = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${ymPrefix}-${String(d).padStart(2, "0")}`;
        labels.push(d === 1 || d % 5 === 0 ? String(d) : "");
        tooltipTitles.push(this.formatShortDate(iso));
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
        dateRangeLabel: target.toLocaleDateString("en-US", { month: "short", year: "numeric" }),
        labels,
        tooltipTitles,
        values
      };
    }

    if (scale === "ALL") {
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

    // Calendar Year view ("Y"): full fixed 12 slots Jan..Dec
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
    const tooltipTitles = Array.from({ length: 12 }, (_, m) =>
      new Date(targetYear, m, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" })
    );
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
      tooltipTitles,
      values
    };
  }

  hexToRgba(hex, alpha) {
    const clean = String(hex || "#ffffff").replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16) || 255;
    const g = parseInt(clean.slice(2, 4), 16) || 255;
    const b = parseInt(clean.slice(4, 6), 16) || 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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
    const lastNonNull = values.reduce((acc, v, i) => (v !== null && v !== undefined ? i : acc), -1);

    // OLED vertical gradient for bars and filled area lines
    const makeGradient = (chartCtx, topAlpha, botAlpha) => {
      const grad = chartCtx.createLinearGradient(0, 0, 0, canvas.clientHeight || 142);
      grad.addColorStop(0, this.hexToRgba(color, topAlpha));
      grad.addColorStop(1, this.hexToRgba(color, botAlpha));
      return grad;
    };

    let bgColor;
    if (isLine) {
      bgColor = isFilled ? makeGradient(ctx, 0.28, 0.02) : color;
    } else {
      const barGrad = makeGradient(ctx, 0.90, 0.28);
      bgColor = values.map((_, idx) => (idx === lastNonNull ? color : barGrad));
    }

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

    const basePointRadius = isAllTime ? (values.length <= 24 ? 2 : 0) : (values.length > 15 ? 2 : 3);
    const pointRadius = isLine
      ? values.map((v, idx) => (v === null || v === undefined ? 0 : (idx === lastNonNull ? 4.2 : basePointRadius)))
      : 0;
    const pointBackgroundColor = isLine
      ? values.map((_, idx) => (idx === lastNonNull ? "#ffffff" : color))
      : color;
    const pointBorderWidth = isLine
      ? values.map((_, idx) => (idx === lastNonNull ? 2 : 0))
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
      color: "#b8b8c4",
      font: { size: 11.5, weight: "600" },
      maxTicksLimit: 3,
      callback: opts.yTickFormatter || (v => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : v))
    };
    if (opts.yTickPrecision !== undefined) {
      yTickOpts.precision = opts.yTickPrecision;
    }

    // Inline Chart.js plugin for a subtle dashed average reference line on bar charts
    const plugins = [];
    if (!isLine && typeof opts.avgLine === "number" && opts.avgLine > 0) {
      const avgVal = opts.avgLine;
      const lineColor = this.hexToRgba(color, 0.60);
      plugins.push({
        id: "avgRefLine",
        afterDatasetsDraw(chart) {
          const { ctx: c, chartArea, scales } = chart;
          if (!chartArea || !scales.y) return;
          const yPos = scales.y.getPixelForValue(avgVal);
          if (yPos < chartArea.top || yPos > chartArea.bottom) return;
          c.save();
          c.beginPath();
          c.setLineDash([4, 3]);
          c.strokeStyle = lineColor;
          c.lineWidth = 1.4;
          c.moveTo(chartArea.left, yPos);
          c.lineTo(chartArea.right, yPos);
          c.stroke();
          c.restore();
        }
      });
    }

    this.charts[key] = new Chart(ctx, {
      type,
      plugins,
      data: {
        labels,
        datasets: [{
          data: values,
          backgroundColor: bgColor,
          borderColor: color,
          borderWidth: isLine ? 2.5 : 0,
          fill: isFilled,
          pointRadius,
          pointHitRadius: 10,
          pointBackgroundColor,
          pointBorderColor: color,
          pointBorderWidth,
          tension: isAllTime ? 0.35 : 0.3,
          spanGaps: true,
          borderRadius: isLine ? 0 : { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0 },
          borderSkipped: false,
          barPercentage: values.length > 20 ? 0.72 : 0.56,
          categoryPercentage: 0.85
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: {
          mode: "index",
          intersect: false
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#2c2c2e",
            borderColor: "rgba(255, 255, 255, 0.14)",
            borderWidth: 1,
            titleColor: "#b8b8c4",
            titleFont: { weight: "600", size: 11.5 },
            bodyColor: "#ffffff",
            bodyFont: { weight: "700", size: 13.5 },
            padding: 9,
            displayColors: false,
            callbacks: tooltipCallbacks
          }
        },
        scales: {
          x: {
            grid: { display: false },
            border: { color: "#44444c" },
            ticks: {
              color: "#b8b8c4",
              font: { size: 11.5, weight: "700" },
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

  formatCompactRange(startIso, endIso) {
    const s = this.parseLocalDate(startIso);
    const e = this.parseLocalDate(endIso);
    if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()) {
      const mon = s.toLocaleDateString("en-US", { month: "short" });
      return `${mon} ${s.getDate()}–${e.getDate()}`;
    }
    return `${this.formatShortDate(startIso)}–${this.formatShortDate(endIso)}`;
  }

  getWeekdayLetter(iso) {
    return ["S", "M", "T", "W", "T", "F", "S"][this.parseLocalDate(iso).getDay()];
  }

  getMonthAbbrev(iso) {
    return this.parseLocalDate(iso).toLocaleDateString("en-US", { month: "short" });
  }
}
