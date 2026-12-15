/**
 * ExerciseView
 * Renders an Apple Watch-optimized 5/3/1 training view with two sub-tabs:
 *  - Workout: Week & Lift selectors, main 5/3/1 sets, and assistance cards
 *  - Progress: Pull-Ups TM, Dips TM, and Cycle Deviation charts from the Cycles tab
 */
export class ExerciseView {
  constructor(containerEl) {
    this.container = containerEl;
    this.days = [];
    this.cycles = [];
    this.activeTab = "workout"; // "workout" | "progress"
    this.progressRange = "10";  // "10" | "all"
    this.activeProgressLift = "pullUps"; // "pullUps" | "dips"
    this.showWarmups = false;
    this.charts = {};
    this.storageKey = "cmd_hub_exercise_selection_v1";

    const saved = this.loadSelection();
    this.selectedWeek = saved.week;
    this.selectedDay = saved.day;

    // Standard 5/3/1 wave percentages with warm-up sets, AMRAP top sets, and 5x5 FSL
    this.weekSchemes = {
      1: {
        shortLabel: "5s",
        label: "Week 1 · 5/5/5+",
        sets: [
          { pct: 0.40, sets: "1", reps: "5", tag: "warmup" },
          { pct: 0.50, sets: "1", reps: "5", tag: "warmup" },
          { pct: 0.60, sets: "1", reps: "3", tag: "warmup" },
          { pct: 0.65, sets: "1", reps: "5", tag: "work" },
          { pct: 0.75, sets: "1", reps: "5", tag: "work" },
          { pct: 0.85, sets: "1", reps: "5+", tag: "amrap" },
          { pct: 0.65, sets: "5", reps: "5", tag: "fsl" }
        ]
      },
      2: {
        shortLabel: "3s",
        label: "Week 2 · 3/3/3+",
        sets: [
          { pct: 0.40, sets: "1", reps: "5", tag: "warmup" },
          { pct: 0.50, sets: "1", reps: "5", tag: "warmup" },
          { pct: 0.60, sets: "1", reps: "3", tag: "warmup" },
          { pct: 0.70, sets: "1", reps: "3", tag: "work" },
          { pct: 0.80, sets: "1", reps: "3", tag: "work" },
          { pct: 0.90, sets: "1", reps: "3+", tag: "amrap" },
          { pct: 0.70, sets: "5", reps: "5", tag: "fsl" }
        ]
      },
      3: {
        shortLabel: "5/3/1",
        label: "Week 3 · 5/3/1+",
        sets: [
          { pct: 0.40, sets: "1", reps: "5", tag: "warmup" },
          { pct: 0.50, sets: "1", reps: "5", tag: "warmup" },
          { pct: 0.60, sets: "1", reps: "3", tag: "warmup" },
          { pct: 0.75, sets: "1", reps: "5", tag: "work" },
          { pct: 0.85, sets: "1", reps: "3", tag: "work" },
          { pct: 0.95, sets: "1", reps: "1+", tag: "amrap" },
          { pct: 0.75, sets: "5", reps: "5", tag: "fsl" }
        ]
      }
    };
  }

  loadSelection() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          week: [1, 2, 3].includes(Number(parsed.week)) ? Number(parsed.week) : 1,
          day: Number(parsed.day) > 0 ? Number(parsed.day) : 1
        };
      }
    } catch (e) {
      // Ignore storage errors
    }
    return { week: 1, day: 1 };
  }

  saveSelection() {
    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify({ week: this.selectedWeek, day: this.selectedDay })
      );
    } catch (e) {
      // Ignore storage errors
    }
  }

  setData(exercisePayload) {
    if (Array.isArray(exercisePayload)) {
      // Backward compatibility with legacy cached array format
      this.days = exercisePayload;
      this.cycles = [];
    } else if (exercisePayload && typeof exercisePayload === "object") {
      this.days = Array.isArray(exercisePayload.days) ? exercisePayload.days : [];
      this.cycles = Array.isArray(exercisePayload.cycles)
        ? [...exercisePayload.cycles].sort((a, b) => a.date.localeCompare(b.date))
        : [];
    } else {
      this.days = [];
      this.cycles = [];
    }

    if (this.days.length && !this.days.some(d => d.day === this.selectedDay)) {
      this.selectedDay = this.days[0].day;
    }
  }

  getHubSummary() {
    if (!this.days.length) return null;
    return `5/3/1 · ${this.days.map(d => d.title).join(", ")}`;
  }

  getHubTileData() {
    if (!this.cycles.length) return null;
    const latestCycle = this.cycles[this.cycles.length - 1];
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const dayNum = Math.max(1, this.daysBetween(latestCycle.date, todayIso) + 1);
    const targetDays = latestCycle.targetDays || 21;
    const overDays = dayNum - targetDays;
    const pct = Math.min(100, Math.round((dayNum / targetDays) * 100));

    let state = "onpace";
    let badgeText = "ON PACE";
    if (overDays > 4) {
      state = "late";
      badgeText = `+${overDays}d`;
    } else if (overDays > 0) {
      state = "warn";
      badgeText = `+${overDays}d`;
    }

    const devItems = this.buildDeviationItems(this.cycles);
    let avgDevText = "5/3/1 cycle";
    if (devItems.length) {
      const avgDev = devItems.reduce((s, d) => s + d.deviation, 0) / devItems.length;
      avgDevText = `Avg ${avgDev > 0 ? "+" : ""}${avgDev.toFixed(1)}d dev`;
    }

    return {
      dayNum,
      targetDays,
      pct,
      state,
      badgeText,
      avgDevText
    };
  }

  show() {
    this.container.classList.remove("hidden");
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

  roundTo2Point5(val) {
    return Math.round(val / 2.5) * 2.5;
  }

  formatNum(val) {
    return Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, "");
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

  daysBetween(isoA, isoB) {
    const a = this.parseLocalDate(isoA);
    const b = this.parseLocalDate(isoB);
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  parseSetsReps(sr) {
    const parts = String(sr || "").split(/[x×]/i);
    if (parts.length === 2) {
      return { sets: parts[0].trim(), reps: parts[1].trim() };
    }
    return { sets: "--", reps: sr || "--" };
  }

  render() {
    this.destroyCharts();

    const subtabsHtml = `
      <div class="ex-subtabs" role="tablist">
        <button data-ex-tab="workout" class="ex-tab-btn ${this.activeTab === "workout" ? "active" : ""}">Workout</button>
        <button data-ex-tab="progress" class="ex-tab-btn ${this.activeTab === "progress" ? "active" : ""}">Progress</button>
      </div>
    `;

    const bodyHtml = this.activeTab === "progress"
      ? this.renderProgressView()
      : this.renderWorkoutView();

    this.container.innerHTML = subtabsHtml + bodyHtml;

    this.container.querySelectorAll("[data-ex-tab]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.activeTab = btn.dataset.exTab;
        this.render();
      });
    });

    if (this.activeTab === "workout") {
      this.bindWorkoutEvents();
    } else {
      this.bindProgressEvents();
      this.drawProgressCharts();
    }
  }

  renderWorkoutView() {
    if (!this.days.length) {
      return `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--lime);">5/3/1 Training</div>
          <p class="scaffold-desc">No workout rows found in the "Exercise" tab yet.</p>
        </div>
      `;
    }

    const activeDay = this.days.find(d => d.day === this.selectedDay) || this.days[0];
    const scheme = this.weekSchemes[this.selectedWeek] || this.weekSchemes[1];
    // Sheet stores 1RM; compute 90% Training Max rounded to nearest 2.5 lbs (MROUND 2.5)
    const effectiveTM = this.roundTo2Point5(activeDay.tm * 0.90);
    // Only subtract bodyweight on bodyweight-based lifts (e.g., Pull-Ups, Dips, Chin-Ups)
    const isBodyweightLift = activeDay.bw !== null &&
      activeDay.bw !== undefined &&
      activeDay.bw > 0 &&
      /(pull|chin|dip|muscle|bodyweight|\bbw\b)/i.test(`${activeDay.mainLift || ""} ${activeDay.title || ""}`);

    const computedSets = scheme.sets.map((s) => {
      const weight = this.roundTo2Point5(effectiveTM * s.pct);
      const res = isBodyweightLift
        ? this.roundTo2Point5(weight - activeDay.bw)
        : null;

      // Negative values indicate assisted counterweight; positive/zero show clean load without '+'
      const isAssisted = res !== null && res < 0;
      const displayWeight = res !== null
        ? this.formatNum(res)
        : this.formatNum(weight);

      return {
        displayWeight,
        isAssisted,
        sets: s.sets,
        reps: s.reps,
        tag: s.tag
      };
    });

    const warmupSets = computedSets.filter(s => s.tag === "warmup");
    const workSets = computedSets.filter(s => s.tag !== "warmup");

    const assistanceCardHtml = activeDay.assistance.length ? `
      <!-- Compact Unified Assistance Card -->
      <div class="metric-card">
        <div class="card-top">
          <div class="card-title" style="color: var(--blue);">Assistance</div>
          <span class="period-badge">${activeDay.assistance.length} lift${activeDay.assistance.length === 1 ? "" : "s"}</span>
        </div>
        <div class="ex-assist-list">
          ${activeDay.assistance.map(item => `
            <div class="ex-assist-row">
              <div class="ex-assist-left">
                <div class="ex-assist-name">${item.name}</div>
                <div class="ex-assist-sr">${item.setsReps || "--"}</div>
              </div>
              <span class="ex-assist-wt">${item.weight}</span>
            </div>
          `).join("")}
        </div>
      </div>
    ` : "";

    return `
      <!-- Watch-Friendly Week & Lift Selector -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="ex-selector-group" style="margin-bottom: 8px;">
          <div class="ex-selector-label">WEEK</div>
          <div class="ex-pill-row" style="grid-template-columns: repeat(3, 1fr);">
            ${[1, 2, 3].map(w => `
              <button
                data-select-week="${w}"
                class="ex-sel-pill ${this.selectedWeek === w ? "active" : ""}"
              >${this.weekSchemes[w].shortLabel}</button>
            `).join("")}
          </div>
        </div>

        <div class="ex-selector-group">
          <div class="ex-selector-label">LIFT</div>
          <div class="ex-pill-row" style="grid-template-columns: repeat(${this.days.length}, 1fr);">
            ${this.days.map(d => `
              <button
                data-select-day="${d.day}"
                class="ex-sel-pill ${d.day === activeDay.day ? "active" : ""}"
              >${d.title}</button>
            `).join("")}
          </div>
        </div>
      </div>

      <!-- Main Lift Workout Card -->
      <div class="metric-card" style="margin-bottom: ${activeDay.assistance.length ? "10px" : "0"};">
        <div class="ex-card-header">
          <div>
            <div class="ex-card-title">${activeDay.mainLift}</div>
            <div class="ex-card-sub">${scheme.label} · <strong style="color: var(--text);">TM ${this.formatNum(effectiveTM)}</strong>${isBodyweightLift ? ` · BW ${this.formatNum(activeDay.bw)}` : ""}</div>
          </div>
        </div>

        ${warmupSets.length ? `
          <button type="button" data-toggle-warmups class="ex-warmup-toggle">
            <span>Warm-up Sets (${warmupSets.length})</span>
            <span>${this.showWarmups ? "▴" : "▾"}</span>
          </button>
        ` : ""}

        <div class="ex-watch-head">
          <span class="ex-col-center">SETS</span>
          <span class="ex-col-center">REPS</span>
          <span class="ex-col-right">WEIGHT</span>
        </div>

        ${warmupSets.length && this.showWarmups ? `
          <div class="ex-list" style="margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid rgba(255, 255, 255, 0.08);">
            ${warmupSets.map(row => `
              <div class="ex-watch-row is-warmup">
                <span class="ex-num-big">${row.sets}</span>
                <span class="ex-num-big">${row.reps}</span>
                <span class="ex-wt-big ${row.isAssisted ? "is-assisted" : ""}">${row.displayWeight}</span>
              </div>
            `).join("")}
          </div>
        ` : ""}

        <div class="ex-list">
          ${workSets.map(row => {
            const isAmrap = row.tag === "amrap";
            return `
              <div class="ex-watch-row ${isAmrap ? "is-amrap" : ""}">
                <span class="ex-num-big">${row.sets}</span>
                <span class="ex-num-big ${isAmrap ? "ex-amrap-reps" : ""}">${row.reps}</span>
                <span class="ex-wt-big ${row.isAssisted ? "is-assisted" : ""}">${row.displayWeight}</span>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      ${assistanceCardHtml}
    `;
  }

  bindWorkoutEvents() {
    this.container.querySelectorAll("[data-select-day]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.selectedDay = Number(btn.dataset.selectDay);
        this.saveSelection();
        this.render();
      });
    });

    this.container.querySelectorAll("[data-select-week]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.selectedWeek = Number(btn.dataset.selectWeek);
        this.saveSelection();
        this.render();
      });
    });

    const warmBtn = this.container.querySelector("[data-toggle-warmups]");
    if (warmBtn) {
      warmBtn.addEventListener("click", () => {
        this.showWarmups = !this.showWarmups;
        this.render();
      });
    }
  }

  getVisibleCycles() {
    if (this.progressRange === "10" && this.cycles.length > 10) {
      return this.cycles.slice(-10);
    }
    return this.cycles;
  }

  buildDeviationItems(visibleCycles) {
    const items = [];
    for (let i = 0; i < visibleCycles.length - 1; i++) {
      const cur = visibleCycles[i];
      const next = visibleCycles[i + 1];
      const actualDays = this.daysBetween(cur.date, next.date);
      const targetDays = cur.targetDays || 21;
      const deviation = actualDays - targetDays;
      items.push({
        date: cur.date,
        label: this.formatShortDate(cur.date),
        actualDays,
        targetDays,
        deviation
      });
    }
    return items;
  }

  calcLiftSummary(visibleCycles, field) {
    const valid = visibleCycles
      .map(c => c[field])
      .filter(v => v !== null && v !== undefined && !isNaN(v));
    if (!valid.length) {
      return { latest: "--", deltaText: "", deltaClass: "" };
    }
    const latest = this.formatNum(valid[valid.length - 1]);
    if (valid.length < 2) {
      return { latest, deltaText: "", deltaClass: "" };
    }
    const diff = Number((valid[valid.length - 1] - valid[0]).toFixed(1));
    if (diff === 0) {
      return { latest, deltaText: "0 lbs", deltaClass: "delta-neutral" };
    }
    return {
      latest,
      deltaText: `${diff > 0 ? "+" : ""}${this.formatNum(diff)} lbs`,
      deltaClass: diff > 0 ? "delta-good" : "delta-warn"
    };
  }

  renderProgressView() {
    if (!this.cycles.length) {
      return `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--lime);">Cycle Progress</div>
          <p class="scaffold-desc">
            Add a "Cycles" tab to your Google Sheet with columns:<br />
            <strong>Date | PullUpsTM | DipsTM | TargetDays</strong>
          </p>
        </div>
      `;
    }

    const visible = this.getVisibleCycles();
    const pullSummary = this.calcLiftSummary(visible, "pullUpsTM");
    const dipsSummary = this.calcLiftSummary(visible, "dipsTM");
    const devItems = this.buildDeviationItems(visible);

    // Active (current) cycle status
    const latestCycle = this.cycles[this.cycles.length - 1];
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const activeDayNum = Math.max(1, this.daysBetween(latestCycle.date, todayIso) + 1);
    const activeTarget = latestCycle.targetDays || 21;
    const overDays = activeDayNum - activeTarget;
    const cyclePct = Math.min(100, Math.round((activeDayNum / activeTarget) * 100));
    const cycleBarColor = overDays > 4 ? "var(--red)" : (overDays > 0 ? "var(--orange)" : "var(--lime)");
    const currentCyclePill = `<span class="delta-pill ${overDays > 0 ? "delta-warn" : "delta-good"}">Day ${activeDayNum} / ${activeTarget}</span>`;

    // Average deviation & cycle length across visible completed cycles
    let avgDevText = "--";
    let avgLenText = "";
    if (devItems.length) {
      const avgDev = devItems.reduce((s, d) => s + d.deviation, 0) / devItems.length;
      const avgLen = devItems.reduce((s, d) => s + d.actualDays, 0) / devItems.length;
      avgDevText = `${avgDev > 0 ? "+" : ""}${avgDev.toFixed(1)}`;
      avgLenText = `Avg ${avgLen.toFixed(1)}d · ${devItems.length} cycle${devItems.length === 1 ? "" : "s"}`;
    }

    const rangeLabel = visible.length > 1
      ? `${this.formatShortDate(visible[0].date)} – ${this.formatShortDate(visible[visible.length - 1].date)}`
      : this.formatShortDate(visible[0].date);

    const isPull = this.activeProgressLift === "pullUps";
    const activeSummary = isPull ? pullSummary : dipsSummary;
    const activeColor = isPull ? "var(--lime)" : "var(--blue)";
    const activeTitle = isPull ? "Pull-Ups TM" : "Dips TM";

    return `
      <!-- 2-Column TM Summary Switcher -->
      <div class="metric-card ex-tm-switcher" role="tablist" aria-label="Training Max Lift">
        <button type="button" data-prog-lift="pullUps" class="hlth-sum-btn ${isPull ? "active" : ""}" style="--sum-accent: var(--lime);">
          <span class="hlth-sum-lbl">PULL-UPS</span>
          <span class="hlth-sum-val">${pullSummary.latest}${pullSummary.latest !== "--" ? " lb" : ""}</span>
          <span class="hlth-sum-bar"></span>
        </button>
        <button type="button" data-prog-lift="dips" class="hlth-sum-btn ${!isPull ? "active" : ""}" style="--sum-accent: var(--blue);">
          <span class="hlth-sum-lbl">DIPS</span>
          <span class="hlth-sum-val">${dipsSummary.latest}${dipsSummary.latest !== "--" ? " lb" : ""}</span>
          <span class="hlth-sum-bar"></span>
        </button>
      </div>

      <!-- Last 10 | All Range Toolbar -->
      <div class="ex-prog-toolbar">
        <span class="ex-selector-label">${visible.length} / ${this.cycles.length} CYCLES</span>
        <div class="segmented" role="tablist" aria-label="Cycle Range">
          <button data-prog-range="10" class="scale-tab ${this.progressRange === "10" ? "active" : ""}">Last 10</button>
          <button data-prog-range="all" class="scale-tab ${this.progressRange === "all" ? "active" : ""}">All</button>
        </div>
      </div>

      <!-- Unified Training Max Card -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="card-top">
          <div class="hlth-title-row">
            <div class="card-title" style="color: ${activeColor};">${activeTitle}</div>
            ${activeSummary.deltaText ? `<span class="delta-pill ${activeSummary.deltaClass}">${activeSummary.deltaText}</span>` : ""}
          </div>
          <span class="period-badge">${rangeLabel}</span>
        </div>
        <div class="summary-block" style="margin-bottom: 8px;">
          <div class="qualifier">CURRENT TRAINING MAX</div>
          <div class="primary-row">
            <span class="primary-val">${activeSummary.latest}</span>
            <span class="primary-unit">lbs</span>
          </div>
        </div>
        <div class="chart-wrap">
          <canvas id="exTmChart"></canvas>
        </div>
      </div>

      <!-- Cycle Deviation Card -->
      <div class="metric-card">
        <div class="card-top">
          <div class="card-title" style="color: var(--orange);">Cycle Deviation</div>
          ${currentCyclePill}
        </div>
        <div class="ex-cycle-prog-track">
          <div class="ex-cycle-prog-fill" style="width: ${cyclePct}%; background: ${cycleBarColor};"></div>
        </div>
        <div class="summary-block" style="margin-bottom: 8px;">
          <div class="qualifier">AVG VS TARGET</div>
          <div class="primary-row">
            <span class="primary-val">${avgDevText}</span>
            <span class="primary-unit">days</span>
            ${avgLenText ? `<span class="ex-prog-meta">${avgLenText}</span>` : ""}
          </div>
        </div>
        ${devItems.length ? `
          <div class="chart-wrap">
            <canvas id="exDeviationChart"></canvas>
          </div>
        ` : `<div class="scaffold-desc" style="text-align: left; padding: 6px 0;">Log a second cycle start date to track cycle length deviations.</div>`}
      </div>
    `;
  }

  bindProgressEvents() {
    this.container.querySelectorAll("[data-prog-lift]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.activeProgressLift = btn.dataset.progLift;
        this.render();
      });
    });

    this.container.querySelectorAll("[data-prog-range]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.progressRange = btn.dataset.progRange;
        this.render();
      });
    });
  }

  drawProgressCharts() {
    if (!this.cycles.length || typeof Chart === "undefined") return;

    const visible = this.getVisibleCycles();
    const labels = visible.map(c => this.formatShortDate(c.date));
    const isPull = this.activeProgressLift === "pullUps";

    this.drawTmLineChart(
      "tm",
      "exTmChart",
      labels,
      visible.map(c => (isPull ? c.pullUpsTM : c.dipsTM)),
      isPull ? "#9ee02e" : "#0a84ff"
    );

    const devItems = this.buildDeviationItems(visible);
    if (devItems.length) {
      this.drawDeviationChart("exDeviationChart", devItems);
    }
  }

  drawTmLineChart(key, canvasId, labels, values, color) {
    const canvas = this.container.querySelector(`#${canvasId}`);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    const clean = color.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16) || 48;
    const g = parseInt(clean.slice(2, 4), 16) || 209;
    const b = parseInt(clean.slice(4, 6), 16) || 88;
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.clientHeight || 142);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.28)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.02)`);

    const lastNonNull = values.reduce((acc, v, i) => (v !== null && v !== undefined ? i : acc), -1);
    const baseR = values.length > 12 ? 2.5 : 3;

    this.charts[key] = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [{
          data: values,
          borderColor: color,
          backgroundColor: grad,
          fill: true,
          borderWidth: 2.5,
          pointRadius: values.map((v, i) => (v === null || v === undefined ? 0 : (i === lastNonNull ? 4.2 : baseR))),
          pointHitRadius: 10,
          pointBackgroundColor: values.map((_, i) => (i === lastNonNull ? "#ffffff" : color)),
          pointBorderColor: color,
          pointBorderWidth: values.map((_, i) => (i === lastNonNull ? 2 : 0)),
          tension: 0.25,
          spanGaps: true
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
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
            callbacks: {
              label: c => (c.parsed.y !== null ? `${c.parsed.y} lbs TM` : "No data")
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            border: { color: "#44444c" },
            ticks: {
              color: "#b8b8c4",
              font: { size: 11, weight: "700" },
              maxRotation: 0,
              autoSkip: true,
              maxTicksLimit: 5
            }
          },
          y: {
            position: "right",
            beginAtZero: false,
            border: { display: false },
            grid: { color: "#2c2c2e", lineWidth: 1 },
            ticks: {
              color: "#b8b8c4",
              font: { size: 11.5, weight: "600" },
              maxTicksLimit: 4
            }
          }
        }
      }
    });
  }

  drawDeviationChart(canvasId, devItems) {
    const canvas = this.container.querySelector(`#${canvasId}`);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    const labels = devItems.map(d => d.label);
    const barValues = devItems.map(d => d.deviation);
    const barColors = devItems.map(d => {
      if (d.deviation <= 0) return "#9ee02e";
      if (d.deviation <= 4) return "#ff9f0a";
      return "#ff375f";
    });
    // Green dot marker on the 0 baseline for exact on-time cycles
    const onTimeMarkers = devItems.map(d => (d.deviation === 0 ? 0 : null));

    const maxAbs = Math.max(3, ...barValues.map(v => Math.abs(v)));
    const suggestedPad = Math.ceil(maxAbs * 1.15);

    this.charts.deviation = new Chart(ctx, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            type: "bar",
            data: barValues,
            backgroundColor: barColors,
            borderRadius: 4,
            barPercentage: devItems.length > 10 ? 0.72 : 0.58,
            categoryPercentage: 0.85
          },
          {
            type: "line",
            data: onTimeMarkers,
            showLine: false,
            pointRadius: 4.5,
            pointHoverRadius: 6,
            pointBackgroundColor: "#9ee02e",
            pointBorderColor: "#000000",
            pointBorderWidth: 1.5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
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
            filter: item => item.datasetIndex === 0,
            callbacks: {
              label: c => {
                const d = devItems[c.dataIndex];
                if (!d) return "";
                const devStr = d.deviation === 0
                  ? "On time (0d)"
                  : `${d.deviation > 0 ? "+" : ""}${d.deviation}d`;
                return `${devStr} · ${d.actualDays}d / ${d.targetDays}d target`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            border: { color: "#44444c" },
            ticks: {
              color: "#b8b8c4",
              font: { size: 11, weight: "700" },
              maxRotation: 0,
              autoSkip: true,
              maxTicksLimit: 5
            }
          },
          y: {
            position: "right",
            suggestedMin: -Math.min(3, suggestedPad),
            suggestedMax: suggestedPad,
            border: { display: false },
            grid: {
              color: c => (c.tick && c.tick.value === 0 ? "#8e8e93" : "#2c2c2e"),
              lineWidth: c => (c.tick && c.tick.value === 0 ? 1.5 : 1)
            },
            ticks: {
              color: "#b8b8c4",
              font: { size: 11.5, weight: "600" },
              maxTicksLimit: 4,
              callback: v => (v > 0 ? `+${v}d` : `${v}d`)
            }
          }
        }
      }
    });
  }
}