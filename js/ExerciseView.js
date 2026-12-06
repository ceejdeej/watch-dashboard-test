/**
 * ExerciseView
 * Renders a condensed, Apple Watch-optimized 5/3/1 workout view with
 * separate Lift & Week selector bars, clean %/Weight/Sets/Reps rows,
 * and stacked 2-line assistance cards.
 */
export class ExerciseView {
  constructor(containerEl) {
    this.container = containerEl;
    this.days = [];
    this.storageKey = "cmd_hub_exercise_selection_v1";

    const saved = this.loadSelection();
    this.selectedWeek = saved.week;
    this.selectedDay = saved.day;

    // Standard 5/3/1 + 5x5 FSL percentage schemes
    this.weekSchemes = {
      1: {
        shortLabel: "Wk 1 · 5s",
        label: "Week 1 (5s)",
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
        shortLabel: "Wk 2 · 3s",
        label: "Week 2 (3s)",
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
        shortLabel: "Wk 3 · 5/3/1",
        label: "Week 3 (5/3/1)",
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
          day: Number(parsed.day) || 1
        };
      }
    } catch (e) {
      // Ignore storage read errors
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
      // Ignore storage write errors
    }
  }

  setData(exerciseDays) {
    this.days = Array.isArray(exerciseDays) ? exerciseDays : [];
    if (this.days.length && !this.days.some(d => d.day === this.selectedDay)) {
      this.selectedDay = this.days[0].day;
    }
  }

  getHubSummary() {
    if (!this.days.length) return null;
    return `5/3/1 · ${this.days.map(d => d.title).join(", ")}`;
  }

  show() {
    this.container.classList.remove("hidden");
    this.render();
  }

  hide() {
    this.container.classList.add("hidden");
  }

  roundTo2Point5(val) {
    return Math.round(val / 2.5) * 2.5;
  }

  formatNum(val) {
    return Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, "");
  }

  parseSetsReps(sr) {
    const parts = String(sr || "").split(/[x×]/i);
    if (parts.length === 2) {
      return { sets: parts[0].trim(), reps: parts[1].trim() };
    }
    return { sets: "--", reps: sr || "--" };
  }

  render() {
    if (!this.days.length) {
      this.container.innerHTML = `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--green);">5/3/1 Training</div>
          <p class="scaffold-desc">No workout rows found in the "Exercise" tab yet.</p>
        </div>
      `;
      return;
    }

    const activeDay = this.days.find(d => d.day === this.selectedDay) || this.days[0];
    const scheme = this.weekSchemes[this.selectedWeek] || this.weekSchemes[1];

    const computedSets = scheme.sets.map((s) => {
      const weight = this.roundTo2Point5(activeDay.tm * s.pct);
      const res = activeDay.bw !== null && activeDay.bw !== undefined
        ? this.roundTo2Point5(weight - activeDay.bw)
        : null;

      // Show only the assistance counterweight when assisted (res <= 0); otherwise show load / added weight
      const isAssisted = res !== null && res <= 0;
      const displayWeight = isAssisted
        ? this.formatNum(res)
        : (res !== null && res > 0 ? `+${this.formatNum(res)}` : this.formatNum(weight));

      return {
        displayWeight,
        isAssisted,
        sets: s.sets,
        reps: s.reps,
        tag: s.tag
      };
    });

    this.container.innerHTML = `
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
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="ex-card-header">
          <div>
            <div class="ex-card-title">${activeDay.mainLift}</div>
            <div class="ex-card-sub">${scheme.label} · TM ${this.formatNum(activeDay.tm)}${activeDay.bw ? ` · BW ${this.formatNum(activeDay.bw)}` : ""}</div>
          </div>
        </div>

        <div class="ex-watch-head">
          <span class="ex-col-center">SETS</span>
          <span class="ex-col-center">REPS</span>
          <span class="ex-col-right">WEIGHT</span>
        </div>

        <div class="ex-list">
          ${computedSets.map(row => {
            const isAmrap = row.tag === "amrap";
            const isWarmup = row.tag === "warmup";

            return `
              <div class="ex-watch-row ${isWarmup ? "is-warmup" : ""} ${isAmrap ? "is-amrap" : ""}">
                <span class="ex-num-big">${row.sets}</span>
                <span class="ex-num-big ${isAmrap ? "ex-amrap-reps" : ""}">${row.reps}</span>
                <span class="ex-wt-big ${row.isAssisted ? "is-assisted" : ""}">${row.displayWeight}</span>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <!-- Individual Cards for Each Assistance Exercise (Same SETS | REPS | WEIGHT structure) -->
      ${activeDay.assistance.map((item, idx) => {
        const sr = this.parseSetsReps(item.setsReps);
        const marginBottom = idx < activeDay.assistance.length - 1 ? "margin-bottom: 10px;" : "";
        return `
          <div class="metric-card" style="${marginBottom}">
            <div class="ex-card-header">
              <div class="ex-card-title" style="color: var(--blue);">${item.name}</div>
            </div>

            <div class="ex-watch-head">
              <span class="ex-col-center">SETS</span>
              <span class="ex-col-center">REPS</span>
              <span class="ex-col-right">WEIGHT</span>
            </div>

            <div class="ex-list">
              <div class="ex-watch-row">
                <span class="ex-num-big">${sr.sets}</span>
                <span class="ex-num-big">${sr.reps}</span>
                <span class="ex-wt-big">${item.weight}</span>
              </div>
            </div>
          </div>
        `;
      }).join("")}
    `;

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
  }
}