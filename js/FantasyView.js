/**
 * FantasyView
 * Renders an Apple Watch-optimized ESPN Fantasy Football scoreboard:
 * Hero live matchup card, starter lineups (mine / opponent),
 * league-wide scoreboard, and standings.
 */
export class FantasyView {
  constructor(containerEl) {
    this.container = containerEl;
    this.data = null;
    this.activeTab = "lineup";     // "lineup" | "league" | "standings"
    this.lineupSide = "me";        // "me" | "opp"
  }

  setData(fantasyData) {
    this.data = fantasyData || null;
  }

  show() {
    this.container.classList.remove("hidden");
    this.render();
  }

  hide() {
    this.container.classList.add("hidden");
  }

  fmtPts(val) {
    return Number(val || 0).toFixed(1);
  }

  render() {
    if (!this.data || (!this.data.myMatchup && !(this.data.scoreboard && this.data.scoreboard.length))) {
      this.container.innerHTML = `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--blue);">ESPN Fantasy Football</div>
          <p class="scaffold-desc">
            Add your ESPN_LEAGUE_ID, ESPN_S2, and ESPN_SWID to Code.gs and redeploy to load live Sunday matchups.
          </p>
        </div>
      `;
      return;
    }

    const week = this.data.week || "";
    const matchup = this.data.myMatchup;
    const me = matchup ? matchup.me : null;
    const opp = matchup ? matchup.opp : null;

    let heroHtml = "";
    if (me) {
      const myScore = Number(me.score || 0);
      const oppScore = opp ? Number(opp.score || 0) : 0;
      const diff = myScore - oppScore;
      const statusClass = diff > 0 ? "ff-hero-win" : (diff < 0 ? "ff-hero-loss" : "");
      const statusLabel = !opp ? "BYE WEEK" : (diff > 0 ? `UP +${diff.toFixed(1)}` : (diff < 0 ? `DOWN ${diff.toFixed(1)}` : "TIED"));
      const pillClass = !opp ? "delta-neutral" : (diff > 0 ? "delta-good" : (diff < 0 ? "delta-warn" : "delta-neutral"));

      const totalCombined = myScore + oppScore;
      const myBarPct = totalCombined > 0 ? Math.min(92, Math.max(8, (myScore / totalCombined) * 100)) : 50;

      heroHtml = `
        <div class="metric-card ff-hero-card ${statusClass}" style="margin-bottom: 12px;">
          <div class="card-top">
            <div class="card-title" style="color: var(--blue);">Week ${week} Matchup</div>
            <span class="delta-pill ${pillClass}">${statusLabel}</span>
          </div>

          <div class="ff-scoreboard-hero">
            <div class="ff-side">
              <div class="ff-team-abbrev">${me.abbrev}</div>
              <div class="ff-team-name">${me.name}</div>
              <div class="ff-score-big">${this.fmtPts(myScore)}</div>
              <div class="ff-proj-sub">Proj ${this.fmtPts(me.projected)} · ${me.record}</div>
            </div>

            <div class="ff-vs-divider">VS</div>

            ${opp ? `
              <div class="ff-side ff-side-right">
                <div class="ff-team-abbrev">${opp.abbrev}</div>
                <div class="ff-team-name">${opp.name}</div>
                <div class="ff-score-big">${this.fmtPts(oppScore)}</div>
                <div class="ff-proj-sub">Proj ${this.fmtPts(opp.projected)} · ${opp.record}</div>
              </div>
            ` : `
              <div class="ff-side ff-side-right">
                <div class="ff-team-abbrev">BYE</div>
                <div class="ff-team-name">Bye Week</div>
                <div class="ff-score-big">--</div>
              </div>
            `}
          </div>

          ${opp ? `
            <div class="ff-bar-track" aria-label="Score margin">
              <div class="ff-bar-me" style="width: ${myBarPct}%;"></div>
              <div class="ff-bar-opp" style="width: ${100 - myBarPct}%;"></div>
            </div>
          ` : ""}
        </div>
      `;
    }

    const tabsHtml = `
      <div class="ff-subtabs" role="tablist">
        <button data-ff-tab="lineup" class="ff-tab-btn ${this.activeTab === "lineup" ? "active" : ""}">Lineup</button>
        <button data-ff-tab="league" class="ff-tab-btn ${this.activeTab === "league" ? "active" : ""}">League</button>
        <button data-ff-tab="standings" class="ff-tab-btn ${this.activeTab === "standings" ? "active" : ""}">Standings</button>
      </div>
    `;

    let bodyHtml = "";
    if (this.activeTab === "lineup") {
      bodyHtml = this.renderLineupTab(me, opp);
    } else if (this.activeTab === "league") {
      bodyHtml = this.renderLeagueTab(this.data.scoreboard || []);
    } else {
      bodyHtml = this.renderStandingsTab(this.data.standings || []);
    }

    this.container.innerHTML = heroHtml + tabsHtml + bodyHtml;

    this.container.querySelectorAll("[data-ff-tab]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.activeTab = btn.dataset.ffTab;
        this.render();
      });
    });

    this.container.querySelectorAll("[data-ff-side]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.lineupSide = btn.dataset.ffSide;
        this.render();
      });
    });
  }

  renderLineupTab(me, opp) {
    const team = this.lineupSide === "opp" && opp ? opp : me;
    const starters = (team && team.starters) || [];

    return `
      <div class="metric-card">
        <div class="card-top" style="margin-bottom: 10px;">
          <div class="card-title" style="color: var(--text);">${team ? team.name : "Starters"}</div>
          ${opp ? `
            <div class="ff-side-toggle">
              <button data-ff-side="me" class="ff-mini-pill ${this.lineupSide === "me" ? "active" : ""}">Me</button>
              <button data-ff-side="opp" class="ff-mini-pill ${this.lineupSide === "opp" ? "active" : ""}">Opp</button>
            </div>
          ` : ""}
        </div>

        <div class="ff-list">
          ${starters.length ? starters.map(p => `
            <div class="ff-player-row">
              <div class="ff-player-left">
                <span class="ff-slot-badge ff-slot-${p.slot.replace(/[^A-Z]/g, "").toLowerCase()}">${p.slot}</span>
                <div class="ff-player-info">
                  <div class="ff-player-name">${p.name}</div>
                  ${p.injury ? `<span class="ff-inj-tag">${p.injury}</span>` : ""}
                </div>
              </div>
              <div class="ff-player-right">
                <div class="ff-player-pts">${this.fmtPts(p.points)}</div>
                <div class="ff-player-proj">Proj ${this.fmtPts(p.projected)}</div>
              </div>
            </div>
          `).join("") : `<div class="scaffold-desc">No starter data available yet.</div>`}
        </div>
      </div>
    `;
  }

  renderLeagueTab(scoreboard) {
    return `
      <div class="metric-card">
        <div class="card-top">
          <div class="card-title" style="color: var(--blue);">League Scoreboard</div>
          <span class="period-badge">${scoreboard.length} Games</span>
        </div>
        <div class="ff-list">
          ${scoreboard.map(g => {
            const h = g.home;
            const a = g.away;
            const hLead = h && a && h.score > a.score;
            const aLead = h && a && a.score > h.score;
            return `
              <div class="ff-match-row ${g.isMine ? "is-mine" : ""}">
                ${a ? `
                  <div class="ff-match-line">
                    <span class="ff-match-team ${aLead ? "is-lead" : ""}">${a.name} <span class="ff-match-rec">${a.record}</span></span>
                    <span class="ff-match-pts ${aLead ? "is-lead" : ""}">${this.fmtPts(a.score)}</span>
                  </div>
                ` : ""}
                ${h ? `
                  <div class="ff-match-line">
                    <span class="ff-match-team ${hLead ? "is-lead" : ""}">${h.name} <span class="ff-match-rec">${h.record}</span></span>
                    <span class="ff-match-pts ${hLead ? "is-lead" : ""}">${this.fmtPts(h.score)}</span>
                  </div>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  renderStandingsTab(standings) {
    return `
      <div class="metric-card">
        <div class="card-top">
          <div class="card-title" style="color: var(--green);">Standings</div>
          <span class="period-badge">${standings.length} Teams</span>
        </div>
        <div class="ff-list">
          ${standings.map((t, idx) => `
            <div class="ff-stand-row ${t.isMine ? "is-mine" : ""}">
              <div class="ff-stand-left">
                <span class="ff-rank-num">${t.rank || idx + 1}</span>
                <div class="ff-stand-info">
                  <div class="ff-stand-name">${t.name}</div>
                  <div class="ff-stand-pf">${t.pf.toFixed(1)} PF</div>
                </div>
              </div>
              <div class="ff-stand-rec">${t.record}</div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }
}