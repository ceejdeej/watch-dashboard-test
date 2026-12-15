/**
 * DiscordView
 * Renders live Discord server presence from the read-only Server Widget API:
 *  - Server hero summary (online count & active voice count)
 *  - Active Voice Channels with currently connected members
 *  - Online / Idle / DND friends with current game/activity
 */
export class DiscordView {
  constructor(containerEl) {
    this.container = containerEl;
    this.data = null;
  }

  setData(discordPayload) {
    this.data = discordPayload && typeof discordPayload === "object" ? discordPayload : null;
  }

  getHubSummary() {
    if (!this.data) return "Tap to check";
    if (this.data.configured === false) return "Setup needed";
    const online = Number(this.data.presenceCount) || 0;
    const inVc = Number(this.data.inVoiceCount) || 0;
    if (online === 0) return "No one online";
    return inVc > 0 ? `${online} online · ${inVc} in VC` : `${online} online`;
  }

  getHubTileData() {
    if (!this.data) return null;
    if (this.data.configured === false) return { configured: false };
    const presenceCount = Number(this.data.presenceCount) || 0;
    const inVoiceCount = Number(this.data.inVoiceCount) || 0;
    const voiceChannels = Array.isArray(this.data.voiceChannels) ? this.data.voiceChannels : [];
    const onlineMembers = Array.isArray(this.data.onlineMembers) ? this.data.onlineMembers : [];

    const vcNames = voiceChannels.flatMap(ch => (ch.members || []).map(m => m.username)).filter(Boolean);
    let subText = this.data.serverName || "Discord";
    if (vcNames.length) {
      subText = vcNames.slice(0, 3).join(", ");
    } else if (onlineMembers.length) {
      subText = onlineMembers.slice(0, 2).map(m => m.username).join(", ");
    }

    return {
      configured: true,
      serverName: this.data.serverName || "Discord",
      presenceCount,
      inVoiceCount,
      vcNames: vcNames.slice(0, 3).join(", "),
      subText
    };
  }

  show() {
    this.container.classList.remove("hidden");
    this.render();
  }

  hide() {
    this.container.classList.add("hidden");
  }

  escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  getStatusClass(status) {
    const s = String(status || "").toLowerCase();
    if (s === "idle") return "dc-idle";
    if (s === "dnd") return "dc-dnd";
    return "dc-online";
  }

  getStatusLabel(status) {
    const s = String(status || "").toLowerCase();
    if (s === "idle") return "Idle";
    if (s === "dnd") return "DND";
    return "Online";
  }

  render() {
    if (!this.data) {
      this.container.innerHTML = `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--discord);">Discord</div>
          <p class="scaffold-desc">Tap Refresh to check who's online.</p>
        </div>
      `;
      return;
    }

    if (this.data.configured === false) {
      this.container.innerHTML = `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--discord);">Connect Discord Server</div>
          <p class="scaffold-desc">
            1. In Discord: <strong>Server Settings → Engagement → Enable Server Widget</strong> (leave Invite Channel on <strong>No Invite</strong>).<br /><br />
            2. Paste the 18-digit Server ID into <strong>DISCORD_GUILD_ID</strong> in <code>backend/Code.gs</code> and deploy a new version.
          </p>
        </div>
      `;
      return;
    }

    const serverName = this.escapeHtml(this.data.serverName || "Discord");
    const presenceCount = Number(this.data.presenceCount) || 0;
    const inVoiceCount = Number(this.data.inVoiceCount) || 0;
    const voiceChannels = Array.isArray(this.data.voiceChannels) ? this.data.voiceChannels : [];
    const onlineMembers = Array.isArray(this.data.onlineMembers) ? this.data.onlineMembers : [];

    // Status breakdown counts across online members
    let activeCount = 0;
    let idleCount = 0;
    let dndCount = 0;
    onlineMembers.forEach(m => {
      const s = String(m.status || "online").toLowerCase();
      if (s === "idle") idleCount += 1;
      else if (s === "dnd") dndCount += 1;
      else activeCount += 1;
    });

    // Deduplicate: exclude members already shown in "In Voice" from the list below
    const nonVcMembers = voiceChannels.length
      ? onlineMembers.filter(m => !m.channelName)
      : onlineMembers;

    const voiceHtml = voiceChannels.length ? `
      <div class="metric-card" style="margin-bottom: 10px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--green);">In Voice</div>
          <span class="period-badge">${inVoiceCount} connected</span>
        </div>

        <div class="dc-vc-list">
          ${voiceChannels.map(ch => `
            <div class="dc-vc-group">
              <div class="dc-vc-head">
                <span class="dc-vc-name">
                  <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M11 5L6 9H2v6h4l5 4V5z" />
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15.54 8.46a5 5 0 010 7.07" />
                  </svg>
                  ${this.escapeHtml(ch.name)}
                </span>
                <span class="dc-vc-count">${ch.members.length}</span>
              </div>
              <div class="dc-member-list">
                ${ch.members.map(m => `
                  <div class="dc-member-row is-vc">
                    <div class="dc-member-left">
                      <span class="dc-status-dot ${this.getStatusClass(m.status)}"></span>
                      <div class="dc-member-info">
                        <div class="dc-member-name">${this.escapeHtml(m.username)}</div>
                        ${m.game ? `<div class="dc-member-sub">${this.escapeHtml(m.game)}</div>` : ""}
                      </div>
                    </div>
                    ${(m.deafened || m.muted) ? `
                      <span class="dc-audio-tag">${m.deafened ? "Deaf" : "Muted"}</span>
                    ` : ""}
                  </div>
                `).join("")}
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    ` : "";

    let onlineHtml = "";
    if (nonVcMembers.length) {
      onlineHtml = `
        <div class="metric-card">
          <div class="card-top">
            <div class="card-title" style="color: var(--discord);">${voiceChannels.length ? "Also Online" : "Online Friends"}</div>
            <span class="period-badge">${nonVcMembers.length} shown</span>
          </div>

          <div class="dc-member-list">
            ${nonVcMembers.map(m => `
              <div class="dc-member-row">
                <div class="dc-member-left">
                  <span class="dc-status-dot ${this.getStatusClass(m.status)}"></span>
                  <div class="dc-member-info">
                    <div class="dc-member-name">${this.escapeHtml(m.username)}</div>
                    <div class="dc-member-sub">
                      ${m.game ? this.escapeHtml(m.game) : this.getStatusLabel(m.status)}
                    </div>
                  </div>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    } else if (!voiceChannels.length) {
      onlineHtml = `
        <div class="scaffold-card">
          <div class="scaffold-title" style="color: var(--muted);">Quiet Server</div>
          <p class="scaffold-desc">No one is online in ${serverName} right now.</p>
        </div>
      `;
    }

    const statusStripHtml = onlineMembers.length ? `
      <div class="dc-status-strip">
        <span class="dc-stat-item"><span class="dc-status-dot dc-online"></span><strong class="dc-stat-num">${activeCount}</strong> Active</span>
        <span class="dc-stat-item"><span class="dc-status-dot dc-idle"></span><strong class="dc-stat-num">${idleCount}</strong> Idle</span>
        <span class="dc-stat-item"><span class="dc-status-dot dc-dnd"></span><strong class="dc-stat-num">${dndCount}</strong> DND</span>
      </div>
    ` : "";

    this.container.innerHTML = `
      <!-- Hero Server Status Card -->
      <div class="metric-card dc-hero" style="margin-bottom: 10px;">
        <div class="card-top">
          <div class="card-title" style="color: var(--discord);">${serverName}</div>
          <span class="dc-live-pill">
            <span class="dc-status-dot dc-online"></span>
            LIVE
          </span>
        </div>
        <div class="primary-row" style="margin-top: 2px;">
          <span class="primary-val">${presenceCount}</span>
          <span class="primary-unit">online</span>
          ${inVoiceCount > 0 ? `<span class="delta-pill delta-good">${inVoiceCount} in VC</span>` : `<span class="delta-pill delta-neutral">0 in VC</span>`}
        </div>
        ${statusStripHtml}
      </div>

      ${voiceHtml}
      ${onlineHtml}
    `;
  }
}
