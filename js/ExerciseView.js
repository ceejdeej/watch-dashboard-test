/**
 * ExerciseView
 * Condensed gym-ready 5/3/1 Boring But Big card view.
 * Computes Week 1 (5s), Week 2 (3s), and Week 3 (5/3/1) sets & Res offsets
 * directly from each day's Training Max (TM) and Bodyweight (BW).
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
        label: "Week 1 · 5s",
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
        label: "Week 2 · 3s",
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
        label: "Week 3 · 5/3/1",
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
        setsReps: `${s.sets} × ${s.reps}`,
        tag: s.tag
      };
    });

    this.container.innerHTML = `
      <!-- Selector Card: Week & Training Day -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="ex-selector-group">
          <div class="ex-selector-label">CYCLE WEEK</div>
          <div class="ex-pill-row">
            ${[1, 2, 3].map(w => `
              <button data-week="${w}" class="ex-pill ${this.selectedWeek === w ? "active" : ""}">
                W${w} · ${w === 1 ? "5s" : w === 2 ? "3s" : "5/3/1"}
              </button>
            `).join("")}
          </div>
        </div>

        <div class="ex-selector-group" style="margin-top: 10px;">
          <div class="ex-selector-label">TRAINING DAY</div>
          <div class="ex-pill-row">
            ${this.days.map(d => `
              <button data-day="${d.day}" class="ex-pill ${activeDay.day === d.day ? "active" : ""}">
                D${d.day} · ${d.title}
              </button>
            `).join("")}
          </div>
        </div>
      </div>

      <!-- Main Lift Card -->
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--green);">${activeDay.mainLift}</div>
          <span class="period-badge">TM ${this.formatNum(activeDay.tm)}${activeDay.bw ? ` · BW ${this.formatNum(activeDay.bw)}` : ""}</span>
        </div>

        <div class="ex-table">
          ${computedSets.map(row => {
            const done = this.completedSets.has(row.id);
            const rowClass = row.tag === "amrap" ? "ex-row amrap-row" : (row.tag === "warmup" ? "ex-row warmup-row" : "ex-row");
            return `
              <button data-toggle-set="${row.id}" class="${rowClass} ${done ? "done" : ""}">
                <span class="ex-check">${done ? "✓" : ""}</span>
                <span class="ex-pct">${row.pctLabel}</span>
                <span class="ex-weight">
                  ${row.weightLabel}
                  ${row.resLabel !== null ? `<span class="ex-res">(${row.resLabel})</span>` : ""}
                </span>
                <span class="ex-reps">${row.setsReps}</span>
              </button>
            `;
          }).join("")}
        </div>
      </div>

      <!-- Assistance Card -->
      <div class="metric-card">
        <div class="card-top">
          <div class="card-title" style="color: var(--blue);">Assistance</div>
          <span class="period-badge">${scheme.label}</span>
        </div>

        <div class="ex-table">
          ${activeDay.assistance.map((item, idx) => {
            const id = `w${this.selectedWeek}-d${activeDay.day}-a${idx}`;
            const done = this.completedSets.has(id);
            return `
              <button data-toggle-set="${id}" class="ex-row ${done ? "done" : ""}">
                <span class="ex-check">${done ? "✓" : ""}</span>
                <span class="ex-assist-name">${item.name}</span>
                <span class="ex-assist-load">${item.weight}</span>
                <span class="ex-reps">${item.setsReps}</span>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    `;

    // Week selector listeners
    this.container.querySelectorAll("[data-week]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.selectedWeek = Number(btn.dataset.week);
        this.render();
      });
    });

    // Day selector listeners
    this.container.querySelectorAll("[data-day]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.selectedDay = Number(btn.dataset.day);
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