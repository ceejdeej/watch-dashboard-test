/**
 * ExerciseView
 * Condensed, gym-ready 5/3/1 card view.
 * Features a 3-column lift matrix (each with Week 1 / 2 / 3 buttons)
 * and a clean structured table with Exercise, Weight (+ Res), Sets, and Reps.
 */
export class ExerciseView {
  constructor(containerEl) {
    this.container = containerEl;
    this.days = [];
    this.selectedWeek = 1;
    this.selectedDay = 1;
    this.completedSets = new Set();

    // Standard 5/3/1 + 5x5 FSL percentage schemes
    this.weekSchemes = {
      1: {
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

  formatNum(n) {
    return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, "");
  }

  parseSetsReps(setsRepsStr) {
    const parts = String(setsRepsStr || "3×10").split(/[x×]/i);
    return {
      sets: (parts[0] || "3").trim(),
      reps: (parts[1] || "10").trim()
    };
  }

  render() {
    if (!this.days.length) {
      this.container.innerHTML = `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--green);">Exercise — 5/3/1</div>
          <p class="scaffold-desc">No rows found in the <strong>Exercise</strong> tab yet.</p>
        </div>
      `;
      return;
    }

    const activeDay = this.days.find(d => d.day === this.selectedDay) || this.days[0];
    const scheme = this.weekSchemes[this.selectedWeek];

    const computedSets = scheme.sets.map((s, idx) => {
      const weight = this.roundTo2Point5(activeDay.tm * s.pct);
      const res = activeDay.bw !== null && activeDay.bw !== undefined
        ? this.roundTo2Point5(weight - activeDay.bw)
        : null;

      return {
        id: `w${this.selectedWeek}-d${activeDay.day}-m${idx}`,
        pctLabel: `${Math.round(s.pct * 100)}%`,
        weightLabel: this.formatNum(weight),
        resLabel: res !== null ? (res > 0 ? `+${this.formatNum(res)}` : this.formatNum(res)) : null,
        sets: s.sets,
        reps: s.reps,
        tag: s.tag
      };
    });

    this.container.innerHTML = `
      <!-- 3-Column Lift & Week Selector Matrix -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="ex-matrix" style="grid-template-columns: repeat(${this.days.length}, 1fr);">
          ${this.days.map(d => {
            const isDayActive = d.day === activeDay.day;
            return `
              <div class="ex-matrix-col ${isDayActive ? "active-col" : ""}">
                <div class="ex-matrix-title">${d.title}</div>
                <div class="ex-week-btns">
                  ${[1, 2, 3].map(w => {
                    const isSelected = isDayActive && this.selectedWeek === w;
                    return `
                      <button
                        data-select-day="${d.day}"
                        data-select-week="${w}"
                        class="ex-wk-btn ${isSelected ? "active" : ""}"
                        aria-label="${d.title} Week ${w}"
                      >${w}</button>
                    `;
                  }).join("")}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <!-- Main Lift Workout Card -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="ex-card-header">
          <div>
            <div class="ex-card-title">${activeDay.mainLift}</div>
            <div class="ex-card-sub">${scheme.label} · TM ${this.formatNum(activeDay.tm)}${activeDay.bw ? ` · BW ${this.formatNum(activeDay.bw)}` : ""}</div>
          </div>
          <span class="ex-tag-pill">MAIN</span>
        </div>

        <div class="ex-grid-head">
          <span>EXERCISE / %</span>
          <span class="ex-col-right">WEIGHT</span>
          <span class="ex-col-center">SETS</span>
          <span class="ex-col-center">REPS</span>
        </div>

        <div class="ex-list">
          ${computedSets.map(row => {
            const done = this.completedSets.has(row.id);
            const isAmrap = row.tag === "amrap";
            const isWarmup = row.tag === "warmup";
            const isFsl = row.tag === "fsl";
            const stageName = isWarmup ? "Warm-up" : (isFsl ? "Supplemental" : (isAmrap ? "Top Set" : "Working"));

            return `
              <button data-toggle-set="${row.id}" class="ex-grid-row ${isWarmup ? "is-warmup" : ""} ${isAmrap ? "is-amrap" : ""} ${done ? "done" : ""}">
                <div class="ex-cell-name">
                  <span class="ex-check">${done ? "✓" : ""}</span>
                  <span class="ex-pct-badge">${row.pctLabel}</span>
                  <span class="ex-stage-label">${stageName}</span>
                </div>
                <div class="ex-cell-weight">
                  <span class="ex-wt-num">${row.weightLabel}</span>
                  ${row.resLabel !== null ? `<span class="ex-res-pill">${row.resLabel}</span>` : ""}
                </div>
                <div class="ex-cell-num">${row.sets}</div>
                <div class="ex-cell-num ${isAmrap ? "ex-amrap-reps" : ""}">${row.reps}</div>
              </button>
            `;
          }).join("")}
        </div>
      </div>

      <!-- Assistance Card -->
      <div class="metric-card">
        <div class="ex-card-header">
          <div>
            <div class="ex-card-title" style="color: var(--blue);">Assistance</div>
            <div class="ex-card-sub">Accessory volume</div>
          </div>
          <span class="ex-tag-pill ex-tag-blue">ACCESSORY</span>
        </div>

        <div class="ex-grid-head">
          <span>EXERCISE</span>
          <span class="ex-col-right">WEIGHT</span>
          <span class="ex-col-center">SETS</span>
          <span class="ex-col-center">REPS</span>
        </div>

        <div class="ex-list">
          ${activeDay.assistance.map((item, idx) => {
            const id = `w${this.selectedWeek}-d${activeDay.day}-a${idx}`;
            const done = this.completedSets.has(id);
            const sr = this.parseSetsReps(item.setsReps);
            return `
              <button data-toggle-set="${id}" class="ex-grid-row ${done ? "done" : ""}">
                <div class="ex-cell-name">
                  <span class="ex-check">${done ? "✓" : ""}</span>
                  <span class="ex-ex-title">${item.name}</span>
                </div>
                <div class="ex-cell-weight">
                  <span class="ex-wt-num ex-wt-accent">${item.weight}</span>
                </div>
                <div class="ex-cell-num">${sr.sets}</div>
                <div class="ex-cell-num">${sr.reps}</div>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    `;

    // Combined Lift + Week selector buttons
    this.container.querySelectorAll("[data-select-day]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.selectedDay = Number(btn.dataset.selectDay);
        this.selectedWeek = Number(btn.dataset.selectWeek);
        this.render();
      });
    });

    // Tap-to-check set completion at the gym
    this.container.querySelectorAll("[data-toggle-set]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.toggleSet;
        if (this.completedSets.has(id)) {
          this.completedSets.delete(id);
        } else {
          this.completedSets.add(id);
        }
        this.render();
      });
    });
  }
}