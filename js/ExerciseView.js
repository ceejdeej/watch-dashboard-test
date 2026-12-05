/**
 * ExerciseView
 * Scaffold for the 9-workout Push/Pull/Legs tracker (Push 1-3, Pull 1-3, Legs 1-3)
 * and lift progression chart pulled from your workout Google Sheet.
 */
export class ExerciseView {
  constructor(containerEl) {
    this.container = containerEl;
    this.workouts = null;
    this.splits = [
      "Push 1", "Pull 1", "Legs 1",
      "Push 2", "Pull 2", "Legs 2",
      "Push 3", "Pull 3", "Legs 3"
    ];
  }

  setData(exerciseData) {
    this.workouts = exerciseData;
  }

  show() {
    this.container.classList.remove("hidden");
    this.render();
  }

  hide() {
    this.container.classList.add("hidden");
  }

  render() {
    this.container.innerHTML = `
      <div class="scaffold-card">
        <div class="scaffold-title" style="color: var(--green);">Exercise — 9-Split PPL</div>
        <p class="scaffold-desc">
          Ready for your workout sheet integration:<br/>
          <strong>${this.splits.join(" · ")}</strong><br/><br/>
          We will add a split selector, recent set/rep logs, and a lift progression chart here next.
        </p>
      </div>
    `;
  }
}