/**
 * FantasyView
 * Renders an Apple Watch-optimized ESPN Fantasy Football scoreboard:
 * Hero live matchup card with win probability bar, starter lineups
 * with live NFL scores/kickoff times, league-wide scoreboard, and standings.
 */
export class FantasyView {
  constructor(containerEl) {
    this.container = containerEl;
    this.data = null;
    this.activeTab = "matchup";    // "matchup" | "league" | "scores" | "standings"
    this.lineupSide = "me";        // "me" | "opp"
    this.expandedPlayers = new Set();
  }

  setData(fantasyData) {
    this.data = fantasyData || null;
  }

  getHubTileData() {
    if (!this.data || !this.data.myMatchup || !this.data.myMatchup.me) return null;
    const matchup = this.data.myMatchup;
    const me = matchup.me;
    const opp = matchup.opp || null;
    const myScore = Number(me.score || 0);
    const oppScore = opp ? Number(opp.score || 0) : 0;
    const myProj = Number(me.projected > 0 ? me.projected : myScore);
    const oppProj = opp ? Number(opp.projected > 0 ? opp.projected : oppScore) : 0;
    const winProb = opp && matchup.winProb !== null && matchup.winProb !== undefined
      ? Math.round(Number(matchup.winProb))
      : 50;

    return {
      week: this.data.week || "",
      myScore,
      oppScore,
      myProj,
      oppProj,
      winProb,
      hasOpp: Boolean(opp)
    };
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

  formatInjuryTag(raw) {
    const s = String(raw || "").trim().toUpperCase();
    if (!s || s === "ACTIVE" || s === "NORMAL") return "";
    if (s === "Q" || s.startsWith("QUEST")) return "Q";
    if (s === "O" || s === "OUT") return "O";
    if (s === "D" || s.startsWith("DOUBT")) return "D";
    if (s === "IR" || s.includes("RESERVE")) return "IR";
    if (s === "P" || s.startsWith("PROB")) return "P";
    if (s.startsWith("SUSP")) return "SUSP";
    if (s.includes("DAY")) return "DTD";
    return s.slice(0, 3);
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

      const hasProb = opp && matchup.winProb !== null && matchup.winProb !== undefined;
      const myProb = hasProb ? matchup.winProb : 50;
      const oppProb = hasProb ? 100 - myProb : 50;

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
              <div class="ff-score-big ${opp && diff < 0 ? "is-trailing" : ""}">${this.fmtPts(myScore)}</div>
              <div class="ff-proj-sub">Proj ${this.fmtPts(me.projected)} · ${me.record}</div>
            </div>

            <div class="ff-vs-divider">VS</div>

            ${opp ? `
              <div class="ff-side ff-side-right">
                <div class="ff-team-abbrev is-opp">${opp.abbrev}</div>
                <div class="ff-team-name">${opp.name}</div>
                <div class="ff-score-big ${diff > 0 ? "is-trailing" : ""}">${this.fmtPts(oppScore)}</div>
                <div class="ff-proj-sub">Proj ${this.fmtPts(opp.projected)} · ${opp.record}</div>
              </div>
            ` : `
              <div class="ff-side ff-side-right">
                <div class="ff-team-abbrev is-opp">BYE</div>
                <div class="ff-team-name">Bye Week</div>
                <div class="ff-score-big">--</div>
              </div>
            `}
          </div>

          ${opp ? `
            <div class="ff-prob-wrap">
              <div class="ff-prob-row">
                <span class="ff-prob-val ${myProb >= 50 ? "is-fav is-good" : ""}">${myProb}%</span>
                <span class="ff-prob-lbl">WIN PROB</span>
                <span class="ff-prob-val ${oppProb > 50 ? "is-fav is-warn" : ""}">${oppProb}%</span>
              </div>
              <div class="ff-bar-track" aria-label="Win probability">
                <div class="ff-bar-me" style="width: ${Math.max(4, Math.min(96, myProb))}%;"></div>
                <div class="ff-bar-opp" style="width: ${Math.max(4, Math.min(96, oppProb))}%;"></div>
              </div>
            </div>
          ` : ""}
        </div>
      `;
    }

    const tabsHtml = `
      <div class="ff-subtabs" role="tablist">
        <button data-ff-tab="matchup" class="ff-tab-btn ${this.activeTab === "matchup" ? "active" : ""}">Lineup</button>
        <button data-ff-tab="league" class="ff-tab-btn ${this.activeTab === "league" ? "active" : ""}">League</button>
        <button data-ff-tab="scores" class="ff-tab-btn ${this.activeTab === "scores" ? "active" : ""}">NFL</button>
        <button data-ff-tab="standings" class="ff-tab-btn ${this.activeTab === "standings" ? "active" : ""}">Rank</button>
      </div>
    `;

    let bodyHtml = "";
    if (this.activeTab === "matchup") {
      bodyHtml = this.renderLineupTab(me, opp);
    } else if (this.activeTab === "league") {
      bodyHtml = this.renderLeagueTab(this.data.scoreboard || []);
    } else if (this.activeTab === "scores") {
      bodyHtml = this.renderNflScoresTab(this.data.nflGames || []);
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

    this.container.querySelectorAll("[data-toggle-player]").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.togglePlayer;
        if (this.expandedPlayers.has(key)) {
          this.expandedPlayers.delete(key);
        } else {
          this.expandedPlayers.add(key);
        }
        this.render();
      });
    });
  }

  renderLineupTab(me, opp) {
    const team = this.lineupSide === "opp" && opp ? opp : me;
    const starters = (team && team.starters) || [];
    const teamId = team ? team.id : "t";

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
          ${starters.length ? starters.map((p, idx) => {
            const isLive = p.gameState === "in";
            const isPost = p.gameState === "post";
            const gameClass = isLive ? "ff-game-live" : (isPost ? "ff-game-post" : "ff-game-pre");
            const pKey = `${teamId}_${idx}_${p.name}`;
            const isOpen = this.expandedPlayers.has(pKey);
            const statText = p.statLine || (p.gameState === "pre" ? "Game has not started yet" : "No stats recorded yet");

            const injTag = this.formatInjuryTag(p.injury);
            return `
              <div class="ff-player-card ${isLive ? "is-live-game" : ""}">
                <div class="ff-player-main">
                  <div class="ff-player-left">
                    <span class="ff-slot-badge ff-slot-${p.slot.replace(/[^A-Z]/g, "").toLowerCase()}">${p.slot}</span>
                    <div class="ff-player-info">
                      <div class="ff-player-name-row">
                        <span class="ff-player-name">${p.name}</span>
                        ${injTag ? `<span class="ff-inj-tag ${injTag === "Q" ? "is-q" : ""}">${injTag}</span>` : ""}
                      </div>
                      ${p.gameText ? `
                        <div class="ff-game-line ${gameClass}">
                          ${isLive ? `<span class="ff-live-dot ${p.inRedZone ? "is-rz" : ""}"></span>` : ""}
                          <span>${p.gameText}</span>
                        </div>
                      ` : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-toggle-player="${pKey}"
                    class="ff-player-right ff-score-btn ${isOpen ? "is-open" : ""}"
                    aria-expanded="${isOpen}"
                    aria-label="Toggle stat line for ${p.name}"
                  >
                    <div class="ff-player-pts">${this.fmtPts(p.points)}</div>
                    <div class="ff-player-proj">Proj ${this.fmtPts(p.projected)}</div>
                  </button>
                </div>
                ${isOpen ? `
                  <div class="ff-stat-drawer">
                    ${statText}
                  </div>
                ` : ""}
              </div>
            `;
          }).join("") : `<div class="scaffold-desc">No starter data available yet.</div>`}
        </div>
      </div>
    `;
  }

  renderNflScoresTab(nflGames) {
    return `
      <div class="metric-card">
        <div class="card-top">
          <div class="card-title" style="color: var(--orange);">NFL Scores</div>
          <span class="period-badge">${nflGames.length} Games</span>
        </div>
        <div class="ff-list">
          ${nflGames.length ? nflGames.map(g => {
            const isLive = g.state === "in";
            const isPre = g.state === "pre";
            const awayScoreNum = Number(g.away.score || 0);
            const homeScoreNum = Number(g.home.score || 0);
            const awayLead = !isPre && awayScoreNum > homeScoreNum;
            const homeLead = !isPre && homeScoreNum > awayScoreNum;
            const awayPoss = isLive && g.possessionId && g.possessionId === g.away.id;
            const homePoss = isLive && g.possessionId && g.possessionId === g.home.id;

            return `
              <div class="ff-nfl-card ${isLive ? "is-live-game" : ""}">
                <div class="ff-nfl-meta">
                  <span class="ff-nfl-status ${isLive ? "is-live" : ""}">
                    ${isLive ? `<span class="ff-live-dot ${g.isRedZone ? "is-rz" : ""}"></span>` : ""}
                    ${g.detail}
                  </span>
                  ${g.downDist ? `<span class="ff-nfl-down">${g.downDist}</span>` : ""}
                </div>

                <div class="ff-match-line">
                  <span class="ff-match-team ${awayLead ? "is-lead" : ""}">
                    ${g.away.abbrev}
                    ${awayPoss ? `<span class="ff-poss-dot" title="Possession">●</span>` : ""}
                    <span class="ff-match-rec">${g.away.record}</span>
                  </span>
                  <span class="ff-match-pts ${awayLead ? "is-lead" : ""}">${isPre ? "--" : g.away.score}</span>
                </div>

                <div class="ff-match-line">
                  <span class="ff-match-team ${homeLead ? "is-lead" : ""}">
                    ${g.home.abbrev}
                    ${homePoss ? `<span class="ff-poss-dot" title="Possession">●</span>` : ""}
                    <span class="ff-match-rec">${g.home.record}</span>
                  </span>
                  <span class="ff-match-pts ${homeLead ? "is-lead" : ""}">${isPre ? "--" : g.home.score}</span>
                </div>
              </div>
            `;
          }).join("") : `<div class="scaffold-desc">No NFL scoreboard games found for this week.</div>`}
        </div>
      </div>
    `;
  }

  renderLeagueTab(scoreboard) {
    const renderTeamLine = (team, isLead) => {
      const hasProb = team.winProb !== null && team.winProb !== undefined;
      const isFav = hasProb && team.winProb >= 50;
      const hasProj = team.projected !== null && team.projected !== undefined && Number(team.projected) > 0;
      return `
        <div class="ff-match-line">
          <div class="ff-match-team-col">
            <span class="ff-match-team ${isLead ? "is-lead" : ""}">${team.name}</span>
            <span class="ff-match-rec-sub">${team.record}</span>
          </div>
          <div class="ff-match-right">
            ${hasProb ? `<span class="ff-match-prob ${isFav ? "is-fav" : ""}">${team.winProb}%</span>` : ""}
            <div class="ff-match-score-col">
              <span class="ff-match-pts ${isLead ? "is-lead" : ""}">${this.fmtPts(team.score)}</span>
              ${hasProj ? `<span class="ff-match-proj">Proj ${this.fmtPts(team.projected)}</span>` : ""}
            </div>
          </div>
        </div>
      `;
    };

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
                ${a ? renderTeamLine(a, aLead) : ""}
                ${h ? renderTeamLine(h, hLead) : ""}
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