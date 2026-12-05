/**
 * FantasyView
 * Scaffold for Fantasy Football team roster and weekly matchup scoreboards.
 */
export class FantasyView {
  constructor(containerEl) {
    this.container = containerEl;
    this.matchupData = null;
  }

  setData(fantasyData) {
    this.matchupData = fantasyData;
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
        <div class="scaffold-title" style="color: var(--blue);">Fantasy Football</div>
        <p class="scaffold-desc">
          Scaffold ready for your team score, opponent comparison, and weekly matchup tracking.
        </p>
      </div>
    `;
  }
}