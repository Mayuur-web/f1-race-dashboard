/* =========================================================
   F1 Weekend 2026 — UI, interactions, reminders
   ========================================================= */

(function () {
  'use strict';

  const F1 = window.F1;
  const IST_MIN = F1.IST_OFFSET_MIN;
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ------------------------------------------------------------------
  // DEV simulation — open the app with ?sim=<ISO time or epoch ms>.
  // Example: ?sim=2026-05-23T19:45:00Z (15 min before Canadian GP Qualifying).
  // The app clock starts at that time and keeps moving forward in real time,
  // so countdown, "Next up" badges, rollover and reminders can be tested.
  // Dev reminders use their own localStorage keys and never touch real ones.
  // ------------------------------------------------------------------
  const DEV = (function () {
    let raw = null;
    try { raw = new URLSearchParams(window.location.search).get('sim'); } catch (e) { /* ignore */ }
    if (!raw) return { active: false };
    const ms = /^\d+$/.test(raw) ? Number(raw) : Date.parse(raw);
    if (!isFinite(ms)) {
      console.warn('[F1 dev] Bad ?sim value:', raw, '— use an ISO time like 2026-05-23T19:45:00Z or epoch ms.');
      return { active: false };
    }
    return { active: true, raw, base: ms };
  })();

  const realNow = Date.now.bind(Date);
  let simBase = DEV.active ? DEV.base : 0;
  let simRealStart = realNow();
  if (DEV.active) Date.now = () => simBase + (realNow() - simRealStart);

  const DEV_TOOLS = {
    active: DEV.active,
    simStart: DEV.active ? DEV.base : null,
    notifications: [],
    jump: function (t) {
      const ms = typeof t === 'number' ? t : Date.parse(String(t));
      if (!isFinite(ms)) return null;
      simBase = ms;
      simRealStart = realNow();
      if (DEV.active && STATE) {
        tickClock();
        tickDevClock();
        refreshTimeDerived();
        renderAll();
        checkReminders();
      }
      return Date.now();
    }
  };
  if (DEV.active) {
    window.F1_DEV = DEV_TOOLS;
    console.info('[F1 dev] Simulated clock starts at ' + new Date(DEV.base).toISOString() +
      ' and moves forward in real time. Use F1_DEV.jump(ms or ISO time) to move it.');
  }

  // ------------------------------------------------------------------
  // App state (UI side)
  // ------------------------------------------------------------------
  let STATE = null;
  let source = 'snapshot';       // 'live' | 'snapshot'
  let lastLiveAt = null;
  let liveError = null;
  let isLoading = false;

  let currentView = 'dashboard';
  let calendarFilter = 'all';
  let calendarQuery = '';
  let timeMode = 'ist';          // 'ist' | 'track'
  let standingsMode = 'drivers';
  let standingsQuery = '';

  let mutedReminders = loadSet('f1_muted_reminders');
  let notifiedSessions = loadSet('f1_notified_sessions');
  let activeModal = null;        // { type: 'race'|'driver', id: number }
  let heroTargetUtc = null;
  let heroIsLive = false;
  let heroEndUtc = null;
  let heroRolloverScheduled = false;

  function storageKey(key) { return DEV.active ? 'f1_dev_' + key : key; }
  function loadSet(key) {
    try { return new Set(JSON.parse(localStorage.getItem(storageKey(key)) || '[]')); }
    catch (e) { return new Set(); }
  }
  function saveSet(key, set) {
    try { localStorage.setItem(storageKey(key), JSON.stringify([...set])); } catch (e) { /* ignore */ }
  }

  // ------------------------------------------------------------------
  // Small helpers
  // ------------------------------------------------------------------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const pad = (n) => String(n).padStart(2, '0');

  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function dParts(ms) {
    const d = new Date(ms);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), day: d.getUTCDate(), wd: d.getUTCDay(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
  }
  function fmtDate(ms) { const p = dParts(ms); return `${WD[p.wd]}, ${p.day} ${MO[p.mo]}`; }
  function fmtDateShort(ms) { const p = dParts(ms); return `${p.day} ${MO[p.mo]}`; }
  function fmtTime(ms) { const p = dParts(ms); return `${pad(p.h)}:${pad(p.mi)}`; }
  function fmtDateTime(ms) { return `${fmtDate(ms)} · ${fmtTime(ms)}`; }

  function fmtOffset(min) {
    const sign = min < 0 ? '-' : '+';
    const abs = Math.abs(min);
    return `UTC${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  }

  function istMsOf(utc) { return utc + IST_MIN * 60000; }

  function meetingDateRange(m) {
    if (!m.sessions.length) return '—';
    const a = m.sessions[0].utc + IST_MIN * 60000;
    const b = m.sessions[m.sessions.length - 1].utc + IST_MIN * 60000;
    const pa = dParts(a), pb = dParts(b);
    if (pa.mo === pb.mo && pa.day === pb.day) return `${pa.day} ${MO[pa.mo]}`;
    if (pa.mo === pb.mo) return `${pa.day}–${pb.day} ${MO[pb.mo]}`;
    return `${pa.day} ${MO[pa.mo]} – ${pb.day} ${MO[pb.mo]}`;
  }

  function timeAgo(ts) {
    if (!ts) return '';
    const diff = Math.max(0, Date.now() - ts);
    const min = Math.floor(diff / 60000);
    if (min < 1) return 'just now';
    if (min === 1) return '1 min ago';
    if (min < 60) return `${min} min ago`;
    const h = Math.floor(min / 60);
    return `${h} h ago`;
  }

  function sessionCodeClass(code) {
    if (code === 'Q' || code === 'SQ') return 'qual';
    if (code === 'R') return 'race';
    if (code === 'SPR') return 'sprint';
    return 'practice';
  }

  function sessionStatus(s) {
    const now = Date.now();
    if (s.endUtc <= now) return 'done';
    if (s.utc <= now) return 'live';
    if (STATE.nextSession && STATE.nextSession.key === s.key) return 'next';
    return 'soon';
  }

  function statusBadge(status) {
    if (status === 'live') return '<span class="badge live"><span class="pulse-dot"></span>Live</span>';
    if (status === 'next') return '<span class="badge next">Next up</span>';
    if (status === 'done') return '<span class="badge done">Done</span>';
    return '<span class="badge soon">Upcoming</span>';
  }

  // ------------------------------------------------------------------
  // Image helpers (real driver photos from F1 media CDN)
  // ------------------------------------------------------------------
  function avatarHtml(p) {
    const initials = esc(p.acronym || (p.name || '?').slice(0, 2).toUpperCase());
    const colour = esc(p.colour || '#3a4350');
    if (!p.headshot) return `<span class="avatar-fallback" style="background:${colour}">${initials}</span>`;
    return `<img class="avatar" src="${esc(p.headshot)}" alt="${esc(p.name || '')}" loading="lazy" ` +
      `onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex'">` +
      `<span class="avatar-fallback" style="background:${colour};display:none">${initials}</span>`;
  }

  function bigPhotoHtml(p, imgClass) {
    const initials = esc(p.acronym || (p.name || '?').slice(0, 2).toUpperCase());
    const colour = esc(p.colour || '#ff2a3a');
    if (!p.headshot) return `<span class="photo-fallback" style="color:${colour}">${initials}</span>`;
    return `<img class="${imgClass}" src="${esc(p.headshot)}" alt="${esc(p.name || '')}" ` +
      `onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">` +
      `<span class="photo-fallback" style="display:none;width:100%;height:100%;align-items:center;justify-content:center;color:${colour}">${initials}</span>`;
  }

  // ------------------------------------------------------------------
  // Time-derived state (runs every tick so transitions happen live)
  // ------------------------------------------------------------------
  function refreshTimeDerived() {
    const now = Date.now();
    STATE.meetings.forEach((m) => {
      m.isPast = m.endUtc < now;
      m.isLive = m.startUtc <= now && now <= m.endUtc;
    });
    STATE.currentSession = STATE.sessionsFlat.find((s) => s.utc <= now && now < s.endUtc) || null;
    STATE.nextSession = STATE.sessionsFlat.find((s) => s.utc > now) || null;
    STATE.lastSession = STATE.sessionsFlat.filter((s) => s.endUtc <= now).slice(-1)[0] || null;
    STATE.completedMeetings = STATE.meetings.filter((m) => m.isPast).length;
    STATE.seasonComplete = !STATE.nextSession && !STATE.currentSession;
  }

  // ------------------------------------------------------------------
  // HERO
  // ------------------------------------------------------------------
  function renderHero() {
    const mount = $('#heroMount');
    const S = STATE;
    if (!S) return;
    const live = S.currentSession;
    const next = S.nextSession;
    const target = live || next;

    if (target) {
      const m = target.meeting;
      const isLive = !!live;
      heroTargetUtc = target.utc;
      heroIsLive = isLive;
      heroEndUtc = live ? live.endUtc : null;
      heroRolloverScheduled = false;

      const flag = m.flag ? `<img src="${esc(m.flag)}" alt="">` : '';
      const circuitVisual = m.circuitImage
        ? `<img class="hero-circuit" src="${esc(m.circuitImage)}" alt="${esc(m.circuit)} track map" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><i class="fa-solid fa-flag-checkered hero-circuit-fallback" style="display:none"></i>`
        : '<i class="fa-solid fa-flag-checkered hero-circuit-fallback"></i>';

      mount.innerHTML = `
        <div class="hero">
          <div class="hero-main">
            <div class="hero-eyebrow">${flag}<span>Round ${m.round} · ${esc(m.name)}</span></div>
            <div class="hero-kicker"${isLive ? ' style="color:var(--accent)"' : ''}>${isLive ? '<i class="fa-solid fa-tower-broadcast"></i> Live session · ends in' : 'Next session starts in'}</div>
            <div class="hero-title">${esc(target.label)} · ${esc(m.circuit)}</div>
            <div class="hero-sub">${esc(m.location)}, ${esc(m.country)} · ${esc(m.circuitType || 'Circuit')}${m.corners ? ` · ${m.corners} corners` : ''}</div>
            <div class="countdown" id="heroCountdown" aria-live="off">
              <div class="cd-block"><div class="cd-num" data-cd="d">00</div><div class="cd-cap">Days</div></div>
              <span class="cd-colon">:</span>
              <div class="cd-block"><div class="cd-num" data-cd="h">00</div><div class="cd-cap">Hours</div></div>
              <span class="cd-colon">:</span>
              <div class="cd-block"><div class="cd-num" data-cd="m">00</div><div class="cd-cap">Minutes</div></div>
              <span class="cd-colon">:</span>
              <div class="cd-block"><div class="cd-num" data-cd="s">00</div><div class="cd-cap">Seconds</div></div>
            </div>
            <div class="hero-meta-list">
              <div class="hero-meta-item"><i class="fa-regular fa-clock"></i><span><b>${fmtDate(target.ist)} · ${fmtTime(target.ist)} IST</b> &nbsp;Indian Standard Time</span></div>
              <div class="hero-meta-item"><i class="fa-solid fa-location-dot"></i><span><b>${fmtDate(target.trackUtc)} · ${fmtTime(target.trackUtc)}</b> &nbsp;track local time (${fmtOffset(target.trackOffsetMin)})</span></div>
            </div>
            <div class="hero-actions">
              <button class="btn-primary" data-open-race="${m.key}"><i class="fa-solid fa-calendar-day"></i> Weekend schedule</button>
              <button class="btn-ghost" data-view="calendar"><i class="fa-solid fa-list-ul"></i> Full calendar</button>
            </div>
          </div>
          <div class="hero-side">
            <div class="hero-trophy">${circuitVisual}</div>
          </div>
        </div>`;
      tickCountdown();
      return;
    }

    // Season complete (or no sessions at all)
    heroTargetUtc = null; heroIsLive = false; heroEndUtc = null;
    const champ = S.standings[0];
    const teamChamp = S.teams[0];

    if (!champ) {
      mount.innerHTML = `
        <div class="hero">
          <div class="hero-main">
            <div class="hero-kicker">Season 2026</div>
            <div class="hero-title">No session data yet</div>
            <div class="hero-sub">OpenF1 has not published the 2026 schedule to this app yet. Try the refresh button.</div>
          </div>
        </div>`;
      return;
    }

    mount.innerHTML = `
      <div class="hero" style="--hero-glow: rgba(245,197,21,0.20)">
        <div class="hero-main">
          <div class="hero-eyebrow"><i class="fa-solid fa-trophy" style="color:var(--gold)"></i><span>All ${S.meetings.length} rounds complete · ${esc(S.year)} season</span></div>
          <div class="hero-kicker" style="color:var(--gold)">World Drivers' Champion</div>
          <div class="champion-name">${esc(champ.name)}</div>
          <div class="champion-team"><span class="dot" style="background:${esc(champ.colour)}"></span>${esc(champ.team)} &nbsp;·&nbsp; #${champ.number} &nbsp;·&nbsp; ${champ.points} pts</div>
          <div class="hero-meta-list">
            <div class="hero-meta-item"><i class="fa-solid fa-flag-checkered"></i><span><b>${esc(teamChamp ? teamChamp.name : '—')}</b> &nbsp;Constructors' Champion · ${teamChamp ? teamChamp.points : 0} pts</span></div>
            <div class="hero-meta-item"><i class="fa-solid fa-circle-check"></i><span>Final standings are locked in. The 2027 season opens with the Bahrain Grand Prix on 12–14 March 2027.</span></div>
          </div>
          <div class="hero-actions">
            <button class="btn-primary" data-view="standings"><i class="fa-solid fa-ranking-star"></i> Final standings</button>
            <button class="btn-ghost" data-scroll="nextSeasonMount"><i class="fa-solid fa-forward"></i> 2027 season</button>
            <button class="btn-ghost" data-view="calendar"><i class="fa-solid fa-calendar-days"></i> Review the season</button>
          </div>
        </div>
        <div class="hero-side">
          <div class="hero-trophy" style="border-color:rgba(245,197,21,0.45)">${bigPhotoHtml(champ, 'hero-photo')}</div>
        </div>
      </div>`;
  }

  function tickCountdown() {
    const el = $('#heroCountdown');
    if (!el) return;
    const now = Date.now();
    let diff;
    if (heroIsLive && heroEndUtc) diff = heroEndUtc - now;
    else if (heroTargetUtc) diff = heroTargetUtc - now;
    else return;

    if (diff <= 0) {
      if (!heroRolloverScheduled) {
        heroRolloverScheduled = true;
        setTimeout(() => {
          refreshTimeDerived();
          renderAll();
        }, 1200);
      }
      diff = 0;
    }
    const totalSec = Math.floor(diff / 1000);
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    const mi = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const map = { d: pad(d), h: pad(h), m: pad(mi), s: pad(s) };
    Object.keys(map).forEach((k) => {
      const node = el.querySelector(`[data-cd="${k}"]`);
      if (node) node.textContent = map[k];
    });
  }

  // ------------------------------------------------------------------
  // DASHBOARD
  // ------------------------------------------------------------------
  function featuredMeeting() {
    const S = STATE;
    if (S.currentSession) return S.currentSession.meeting;
    if (S.nextSession) return S.nextSession.meeting;
    return S.meetings[S.meetings.length - 1] || null;
  }

  function renderDashboard() {
    const S = STATE;
    const statsEl = $('#dashStats');
    const gridEl = $('#dashGrid');
    if (!S) return;

    const champ = S.standings[0];
    const teamChamp = S.teams[0];
    const totalRounds = S.meetings.length || 1;
    const pct = Math.round((S.completedMeetings / totalRounds) * 100);

    statsEl.innerHTML = `
      <div class="stat-card">
        ${champ ? avatarHtml(champ) : '<span class="stat-ico"><i class="fa-solid fa-user"></i></span>'}
        <div class="stat-body">
          <div class="stat-label">Drivers' leader</div>
          <div class="stat-value">${champ ? esc(champ.name) : '—'}</div>
          <div class="stat-sub">${champ ? `${esc(champ.team)} · ${champ.points} pts` : 'No standings yet'}</div>
        </div>
      </div>
      <div class="stat-card">
        <span class="stat-ico cyan"><i class="fa-solid fa-users-gear"></i></span>
        <div class="stat-body">
          <div class="stat-label">Constructors' leader</div>
          <div class="stat-value">${teamChamp ? esc(teamChamp.name) : '—'}</div>
          <div class="stat-sub">${teamChamp ? `${teamChamp.points} pts${teamChamp.gapToNext ? ` · +${teamChamp.gapToNext} over P2` : ''}` : 'No standings yet'}</div>
        </div>
      </div>
      <div class="stat-card">
        <span class="stat-ico yellow"><i class="fa-solid fa-flag-checkered"></i></span>
        <div class="stat-body">
          <div class="stat-label">Season progress</div>
          <div class="stat-value">${S.completedMeetings} of ${S.meetings.length} rounds</div>
          <div class="points-bar" style="margin-top:7px"><span style="width:${pct}%;background:var(--yellow)"></span></div>
        </div>
      </div>`;

    // Left: featured weekend sessions
    const m = featuredMeeting();
    let weekendHtml = '';
    if (m) {
      const mStatus = m.isLive ? 'live' : (S.nextSession && S.nextSession.meeting.key === m.key ? 'next' : (m.isPast ? 'done' : 'soon'));
      const rows = m.sessions.map((s) => {
        const st = m.isPast ? 'done' : sessionStatus(s);
        return `
          <div class="session-row${st === 'next' ? ' is-next' : ''}">
            <span class="session-code ${sessionCodeClass(s.code)}">${esc(s.code)}</span>
            <span class="session-name">${esc(s.label)}</span>
            <span class="session-time ist"><small>IST</small>${fmtDate(s.ist)} · ${fmtTime(s.ist)}</span>
            <span class="session-time track"><small>Track</small>${fmtDate(s.trackUtc)} · ${fmtTime(s.trackUtc)}</span>
            <span>${statusBadge(st)}</span>
          </div>`;
      }).join('');

      weekendHtml = `
        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">Weekend schedule</div>
              <div style="display:flex;align-items:center;gap:9px;margin-top:6px;flex-wrap:wrap">
                <span style="font-size:1.02rem;font-weight:700">Round ${m.round} · ${esc(m.name)}</span>
                ${statusBadge(mStatus)}
                ${m.hasSprint ? '<span class="badge sprint">Sprint</span>' : ''}
              </div>
              <div style="font-size:0.76rem;color:var(--muted);margin-top:4px">${esc(m.circuit)} · ${esc(m.location)}, ${esc(m.country)}</div>
            </div>
            <button class="link-btn" data-open-race="${m.key}">Details <i class="fa-solid fa-arrow-right"></i></button>
          </div>
          <div class="session-list">${rows}</div>
        </div>`;
    }

    // Right: top 5 drivers + top 5 teams
    const topDrivers = S.standings.slice(0, 5).map((d) => `
      <button class="mini-row" data-open-driver="${d.number}">
        <span class="mini-pos p${d.position <= 3 ? d.position : ''}">${d.position}</span>
        ${avatarHtml(d)}
        <span class="mini-info">
          <span class="mini-name">${esc(d.name)}</span>
          <span class="mini-team"><span class="team-dot" style="background:${esc(d.colour)}"></span>${esc(d.team)}</span>
        </span>
        <span class="mini-pts"><b>${d.points}</b><small>PTS</small></span>
      </button>`).join('');

    const maxTeamPts = S.teams.length ? S.teams[0].points : 1;
    const teamBars = S.teams.slice(0, 5).map((t) => `
      <div class="team-bar-row">
        <span class="mini-pos p${t.position <= 3 ? t.position : ''}">${t.position}</span>
        <span class="team-bar-name"><span class="team-dot" style="background:${esc(t.colour)}"></span>${esc(t.name)}</span>
        <span class="team-bar-track"><span class="team-bar-fill" style="width:${Math.max(4, Math.round((t.points / maxTeamPts) * 100))}%;background:${esc(t.colour)}"></span></span>
        <span class="team-bar-pts">${t.points}</span>
      </div>`).join('');

    gridEl.innerHTML = `
      <div class="dash-col">
        ${weekendHtml}
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Constructors' championship · top 5</span>
            <button class="link-btn" data-view="standings" data-standings-goto="teams">All teams <i class="fa-solid fa-arrow-right"></i></button>
          </div>
          <div class="team-bars">${teamBars || '<p style="color:var(--muted);font-size:.82rem">No team data.</p>'}</div>
        </div>
      </div>
      <div class="dash-col">
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Drivers' championship · top 5</span>
            <button class="link-btn" data-view="standings" data-standings-goto="drivers">All drivers <i class="fa-solid fa-arrow-right"></i></button>
          </div>
          <div class="mini-list">${topDrivers || '<p style="color:var(--muted);font-size:.82rem">No driver data.</p>'}</div>
        </div>
      </div>`;
  }

  // ------------------------------------------------------------------
  // UPCOMING SEASON 2027 (static schedule, not from OpenF1)
  // ------------------------------------------------------------------
  function shiftLabel(ms, offsetMin) {
    const t = ms + offsetMin * 60000;
    return `${fmtDate(t)} · ${fmtTime(t)}`;
  }

  function tickNextSeason() {
    const el = $('#s27Countdown');
    const S27 = F1.NEXT_SEASON;
    if (!el || !S27) return;
    const firstUtc = Date.parse(S27.opener.sessions[0].utc);
    const diff = firstUtc - Date.now();
    if (diff <= 0) {
      const raceUtc = Date.parse(S27.opener.sessions[S27.opener.sessions.length - 1].utc);
      el.textContent = raceUtc - Date.now() > 0 ? 'Season is live' : 'Season 2027 is complete';
      return;
    }
    const totalSec = Math.floor(diff / 1000);
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    const mi = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    el.textContent = `${d}d ${pad(h)}:${pad(mi)}:${pad(s)}`;
  }

  function renderNextSeason() {
    const mount = $('#nextSeasonMount');
    const S27 = F1.NEXT_SEASON;
    if (!mount || !S27) return;
    const opener = S27.opener;

    const sessionRows = opener.sessions.map((s) => {
      const utc = Date.parse(s.utc);
      return `
        <div class="session-row s27-session-row">
          <span class="session-code ${sessionCodeClass(s.code)}">${esc(s.code)}</span>
          <span class="session-name">${esc(s.label)}</span>
          <span class="session-time ist"><small>IST</small>${shiftLabel(utc, IST_MIN)}</span>
          <span class="session-time track"><small>Track</small>${shiftLabel(utc, opener.offsetMin)}</span>
        </div>`;
    }).join('');

    const calendarRows = S27.calendar.map((r) => {
      const raceIst = Date.parse(r.raceUtc) + IST_MIN * 60000;
      return `
        <div class="s27-row${r.round === 1 ? ' is-opener' : ''}">
          <span class="s27-round">${pad(r.round)}</span>
          <span class="s27-race">
            <span class="s27-race-name">${esc(r.name)}${r.sprint ? ' <span class="badge sprint">Sprint</span>' : ''}</span>
            <span class="s27-race-loc">${esc(r.location)}, ${esc(r.country)} · ${esc(r.dates)}</span>
          </span>
          <span class="s27-time"><small>Race · IST</small>${fmtDate(raceIst)} · ${fmtTime(raceIst)}</span>
        </div>`;
    }).join('');

    mount.innerHTML = `
      <div class="season-next">
        <div class="season-next-head">
          <div>
            <div class="season-next-eyebrow"><span class="badge soon">Upcoming season</span><span>2027 FIA Formula One World Championship</span></div>
            <div class="season-next-title">2027 season · ${S27.rounds} rounds · ${S27.sprintRounds} Sprint weekends</div>
            <div class="season-next-sub">Season opener: Bahrain Grand Prix · 12–14 March 2027 · ${esc(S27.preSeason)}</div>
          </div>
          <div class="season-next-count">
            <small>First session (FP1) starts in</small>
            <div class="s27-countdown" id="s27Countdown">—</div>
          </div>
        </div>
        <div class="s27-grid">
          <div class="panel s27-opener">
            <div class="panel-head">
              <div>
                <div class="panel-title">First race · Round 1</div>
                <div class="s27-race-title">${esc(opener.name)}</div>
                <div class="s27-loc">${esc(opener.circuit)} · ${esc(opener.location)}, ${esc(opener.country)} · 12–14 March 2027 <span class="badge sprint">Sprint weekend</span></div>
              </div>
            </div>
            <div class="session-list">${sessionRows}</div>
            <div class="s27-note">
              <i class="fa-regular fa-clock"></i> IST is UTC+5:30. Track local time is ${fmtOffset(opener.offsetMin)}. Start times from Formula 1.
            </div>
          </div>
          <div class="panel s27-cal">
            <div class="panel-head">
              <span class="panel-title">2027 calendar · 24 rounds</span>
              <span class="badge sprint">10 Sprints</span>
            </div>
            <div class="s27-list">${calendarRows}</div>
            <div class="s27-note">
              <i class="fa-regular fa-calendar"></i> Race start times in IST. Dates are circuit weekend dates. Calendar and start times from Formula 1.
            </div>
          </div>
        </div>
      </div>`;
    tickNextSeason();
  }

  // ------------------------------------------------------------------
  // CALENDAR
  // ------------------------------------------------------------------
  function renderCalendar() {
    const grid = $('#calendarGrid');
    if (!grid || !STATE) return;
    const q = calendarQuery.trim().toLowerCase();

    let list = STATE.meetings.slice().sort((a, b) => a.round - b.round);
    if (calendarFilter === 'sprint') list = list.filter((m) => m.hasSprint);
    else if (calendarFilter === 'upcoming') list = list.filter((m) => !m.isPast);
    else if (calendarFilter === 'past') list = list.filter((m) => m.isPast);

    if (q) {
      list = list.filter((m) =>
        [m.name, m.country, m.circuit, m.location, m.officialName || ''].join(' ').toLowerCase().includes(q)
      );
    }

    if (!list.length) {
      grid.innerHTML = `
        <div class="empty-state">
          <i class="fa-solid fa-calendar-xmark"></i>
          <p>No race weekends match this filter.</p>
          <small>${STATE.seasonComplete && calendarFilter === 'upcoming' ? 'The 2026 season is complete. Switch to "All rounds" or "Completed".' : 'Try another filter or search term.'}</small>
        </div>`;
      return;
    }

    grid.innerHTML = list.map((m) => {
      const race = m.raceSession;
      const status = m.isLive ? 'live' : (STATE.nextSession && STATE.nextSession.meeting.key === m.key ? 'next' : (m.isPast ? 'done' : 'soon'));
      const statusLabel = status === 'live' ? '<span class="badge live"><span class="pulse-dot"></span>Live</span>'
        : status === 'next' ? '<span class="badge next">Next up</span>'
        : status === 'done' ? '<span class="badge done">Completed</span>'
        : '<span class="badge soon">Upcoming</span>';
      const flagEl = m.flag
        ? `<img class="race-flag" src="${esc(m.flag)}" alt="${esc(m.country)} flag" loading="lazy" onerror="this.style.display='none'">`
        : '';

      let timesHtml = '<div class="race-time-cell primary"><small>Race time</small><b>—</b></div>';
      if (race) {
        const istCell = `<div class="race-time-cell"><small>Race · IST</small><b>${fmtDate(race.ist)} · ${fmtTime(race.ist)}</b></div>`;
        const trackCell = `<div class="race-time-cell"><small>Race · Track time</small><b>${fmtDate(race.trackUtc)} · ${fmtTime(race.trackUtc)}</b></div>`;
        timesHtml = timeMode === 'ist'
          ? `<div class="race-time-cell primary"><small>Race · IST</small><b>${fmtDate(race.ist)} · ${fmtTime(race.ist)}</b></div>${trackCell}`
          : `<div class="race-time-cell primary"><small>Race · Track time</small><b>${fmtDate(race.trackUtc)} · ${fmtTime(race.trackUtc)}</b></div>${istCell}`;
      }

      return `
        <button class="race-card${status === 'next' || status === 'live' ? ' is-next' : ''}" data-open-race="${m.key}">
          <div class="race-card-top">
            <div>
              <span class="race-round">Round ${m.round}${m.hasSprint ? ' · Sprint weekend' : ''}</span>
              <div class="race-title">${esc(m.name)}</div>
              <div class="race-loc">${esc(m.circuit)} · ${esc(m.location)}, ${esc(m.country)}</div>
            </div>
            ${flagEl}
          </div>
          <div class="race-card-meta">
            <span><i class="fa-regular fa-calendar"></i>${meetingDateRange(m)}</span>
            <span><i class="fa-solid fa-stopwatch"></i>${m.sessions.length} sessions</span>
            ${m.hasSprint ? '<span class="badge sprint">Sprint</span>' : ''}
          </div>
          <div class="race-card-times">${timesHtml}</div>
          <div class="race-card-foot">
            ${statusLabel}
            <span class="open-hint">Weekend details <i class="fa-solid fa-arrow-right"></i></span>
          </div>
        </button>`;
    }).join('');
  }

  // ------------------------------------------------------------------
  // STANDINGS
  // ------------------------------------------------------------------
  function deltaHtml(delta) {
    if (delta > 0) return `<span class="pos-delta up" title="Gained ${delta} place${delta > 1 ? 's' : ''} at the last race">▲ ${delta}</span>`;
    if (delta < 0) return `<span class="pos-delta down" title="Lost ${-delta} place${-delta > 1 ? 's' : ''} at the last race">▼ ${-delta}</span>`;
    return '<span class="pos-delta flat" title="No position change at the last race">—</span>';
  }
  function gainHtml(delta) {
    if (delta > 0) return `<span class="gain up">+${delta}</span>`;
    if (delta < 0) return `<span class="gain down">${delta}</span>`;
    return '<span class="gain flat">—</span>';
  }

  function renderStandings() {
    const mount = $('#standingsMount');
    if (!mount || !STATE) return;
    const q = standingsQuery.trim().toLowerCase();

    if (standingsMode === 'drivers') {
      const all = STATE.standings;
      const filtered = q
        ? all.filter((d) => [d.name, d.team, d.acronym, String(d.number)].join(' ').toLowerCase().includes(q))
        : all;

      const podium = (!q ? all.slice(0, 3) : []).map((d) => `
        <button class="podium-card p${d.position}" data-open-driver="${d.number}" style="--team-colour:${esc(d.colour)};--team-glow:${esc(d.colour)}40">
          <div class="podium-photo">
            <span class="podium-rank">${d.position}</span>
            ${bigPhotoHtml(d, '')}
          </div>
          <div class="podium-info">
            <div class="podium-name">${esc(d.name)}</div>
            <div class="podium-team"><span class="team-dot" style="background:${esc(d.colour)}"></span>${esc(d.team)} · #${d.number}</div>
            <div class="podium-pts"><b>${d.points}</b><span>pts</span></div>
            <div class="podium-foot">
              ${d.position === 1 ? (STATE.seasonComplete ? '<span class="badge" style="color:var(--gold);border-color:rgba(245,197,21,.4)"><i class="fa-solid fa-trophy"></i> Champion</span>' : '<span class="badge next">Leads by ' + d.gapToNext + '</span>') : `-${d.gapToLeader} to leader ${deltaHtml(d.positionDelta)}`}
            </div>
          </div>
        </button>`).join('');

      const leaderPts = all.length ? Math.max(1, all[0].points) : 1;
      const rows = filtered.map((d) => `
        <tr class="clickable" data-open-driver="${d.number}" tabindex="0">
          <td class="pos-cell">${d.position} ${deltaHtml(d.positionDelta)}</td>
          <td>
            <div class="driver-cell">
              ${avatarHtml(d)}
              <div class="driver-cell-text">
                <div class="driver-cell-name">${esc(d.name)}</div>
                <div class="driver-cell-sub">#${d.number} · ${esc(d.acronym)}</div>
              </div>
            </div>
          </td>
          <td><span class="team-cell"><span class="team-dot" style="background:${esc(d.colour)}"></span>${esc(d.team)}</span></td>
          <td class="bar-cell"><div class="points-bar"><span style="width:${Math.max(3, Math.round((d.points / leaderPts) * 100))}%;background:${esc(d.colour)}"></span></div></td>
          <td class="num">${d.gapToLeader === 0 ? '<span style="color:var(--gold);font-weight:700">Leader</span>' : '-' + d.gapToLeader}</td>
          <td class="num">${gainHtml(d.pointsDelta)}</td>
          <td class="num pts-cell">${d.points}</td>
        </tr>`).join('');

      mount.innerHTML = `
        ${podium ? `<div class="podium-grid">${podium}</div>` : ''}
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Pos</th>
                <th>Driver</th>
                <th>Team</th>
                <th class="bar-cell">Points share</th>
                <th class="num">Gap</th>
                <th class="num" title="Points scored at the latest race">Last race</th>
                <th class="num">Pts</th>
              </tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="7"><div class="empty-state"><i class="fa-solid fa-user-slash"></i><p>No driver matches "${esc(standingsQuery)}".</p></div></td></tr>`}
            </tbody>
          </table>
        </div>
        <div class="foot-note">
          <i class="fa-solid fa-circle-info"></i>
          <span>Arrow and "Last race" columns show each driver's position change and points scored since the start of the latest race. Click a row for driver details.</span>
        </div>`;
      return;
    }

    // Constructors
    const allTeams = STATE.teams;
    const filteredTeams = q
      ? allTeams.filter((t) => [t.name, ...t.drivers.map((d) => d.name)].join(' ').toLowerCase().includes(q))
      : allTeams;
    const leaderPts = allTeams.length ? Math.max(1, allTeams[0].points) : 1;

    const rows = filteredTeams.map((t) => `
      <tr>
        <td class="pos-cell">${t.position} ${deltaHtml(t.positionDelta)}</td>
        <td>
          <div class="driver-cell">
            <span style="width:5px;height:34px;border-radius:3px;background:${esc(t.colour)};flex-shrink:0"></span>
            <div class="driver-cell-text">
              <div class="driver-cell-name">${esc(t.name)}</div>
              <div class="driver-cell-sub">${t.drivers.length} driver${t.drivers.length === 1 ? '' : 's'}</div>
            </div>
          </div>
        </td>
        <td>
          <div class="team-drivers-cell">
            ${t.drivers.map((d) => `<button class="team-driver-chip" data-open-driver="${d.number}">${avatarHtml(d)}${esc(d.lastName)}</button>`).join('')}
          </div>
        </td>
        <td class="bar-cell"><div class="points-bar"><span style="width:${Math.max(3, Math.round((t.points / leaderPts) * 100))}%;background:${esc(t.colour)}"></span></div></td>
        <td class="num">${t.gapToLeader === 0 ? '<span style="color:var(--gold);font-weight:700">Leader</span>' : '-' + t.gapToLeader}</td>
        <td class="num">${gainHtml(t.pointsDelta)}</td>
        <td class="num pts-cell">${t.points}</td>
      </tr>`).join('');

    mount.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Pos</th>
              <th>Constructor</th>
              <th>Drivers</th>
              <th class="bar-cell">Points share</th>
              <th class="num">Gap</th>
              <th class="num" title="Points scored at the latest race">Last race</th>
              <th class="num">Pts</th>
            </tr>
          </thead>
          <tbody>
            ${rows || `<tr><td colspan="7"><div class="empty-state"><i class="fa-solid fa-users-slash"></i><p>No team matches "${esc(standingsQuery)}".</p></div></td></tr>`}
          </tbody>
        </table>
      </div>
      <div class="foot-note">
        <i class="fa-solid fa-circle-info"></i>
        <span>Constructor points come live from OpenF1. Click a driver chip to open the driver profile.</span>
      </div>`;
  }

  // ------------------------------------------------------------------
  // MODALS
  // ------------------------------------------------------------------
  function openModal(html) {
    const root = $('#modalRoot');
    root.innerHTML = html;
    root.classList.add('open');
    root.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    const closeBtn = root.querySelector('.modal-close');
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    const root = $('#modalRoot');
    root.classList.remove('open');
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
    document.body.style.overflow = '';
    activeModal = null;
  }

  function reminderToggleHtml(session) {
    if (session.code !== 'Q' && session.code !== 'R') return '';
    const now = Date.now();
    if (session.utc - F1.NOTIFY_LEAD_MIN * 60000 <= now) return '';
    const muted = mutedReminders.has(Number(session.key)) || mutedReminders.has(session.key);
    return `<button class="remind-toggle ${muted ? 'muted' : 'on'}" data-reminder-session="${session.key}" title="${muted ? 'Reminder is muted. Click to turn it on.' : 'You will get a browser notification 15 minutes before this session.'}">
      <i class="fa-solid ${muted ? 'fa-bell-slash' : 'fa-bell'}"></i>${muted ? 'Muted' : 'Remind me'}
    </button>`;
  }

  function openRaceModal(key) {
    const m = STATE.meetingByKey.get(Number(key));
    if (!m) return;
    activeModal = { type: 'race', id: m.key };
    const mStatus = m.isLive ? 'live' : (STATE.nextSession && STATE.nextSession.meeting.key === m.key ? 'next' : (m.isPast ? 'done' : 'soon'));
    const flagEl = m.flag ? `<img class="modal-flag" src="${esc(m.flag)}" alt="">` : '';

    const rows = m.sessions.map((s) => {
      const st = m.isPast ? 'done' : sessionStatus(s);
      return `
        <tr>
          <td><div class="wk-session"><span class="session-code ${sessionCodeClass(s.code)}">${esc(s.code)}</span>${esc(s.label)}</div></td>
          <td class="wk-time ist">${fmtDate(s.ist)} · ${fmtTime(s.ist)}</td>
          <td class="wk-time">${fmtDate(s.trackUtc)} · ${fmtTime(s.trackUtc)}</td>
          <td class="wk-action">
            <div style="display:inline-flex;align-items:center;gap:7px;justify-content:flex-end">
              ${reminderToggleHtml(s)}
              ${statusBadge(st)}
            </div>
          </td>
        </tr>`;
    }).join('');

    const banner = m.circuitImage
      ? `<img class="banner-circuit" src="${esc(m.circuitImage)}" alt="${esc(m.circuit)} track map" onerror="this.style.display='none'"><div class="banner-glow"></div>`
      : '<div class="banner-glow"></div>';

    openModal(`
      <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(m.name)} details">
        <button class="modal-close" data-close-modal aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
        <div class="modal-banner">${banner}</div>
        <div class="modal-body">
          <div class="modal-head">
            ${flagEl}
            <div>
              <div class="modal-title">${esc(m.name)}</div>
              <div class="modal-sub">
                <span>Round ${m.round} of ${STATE.meetings.length}</span>
                <span>·</span>
                <span>${esc(m.location)}, ${esc(m.country)}</span>
                ${m.hasSprint ? '<span class="badge sprint">Sprint weekend</span>' : ''}
                ${statusBadge(mStatus)}
              </div>
            </div>
          </div>
          <div class="modal-chips">
            <span class="chip"><i class="fa-solid fa-road"></i>Circuit <b>${esc(m.circuit)}</b></span>
            ${m.circuitType ? `<span class="chip"><i class="fa-solid fa-flag"></i>Type <b>${esc(m.circuitType)}</b></span>` : ''}
            ${m.corners ? `<span class="chip"><i class="fa-solid fa-turn-up"></i>Corners <b>${m.corners}</b></span>` : ''}
            <span class="chip"><i class="fa-solid fa-clock"></i>Track time <b>${fmtOffset(m.offsetMin)}</b></span>
            <span class="chip"><i class="fa-regular fa-calendar"></i>Weekend <b>${meetingDateRange(m)}</b></span>
          </div>
          <div class="modal-section-title">Weekend schedule</div>
          <table class="weekend-table">
            <thead>
              <tr>
                <td>Session</td>
                <td>IST (UTC+5:30)</td>
                <td>Track local time</td>
                <td></td>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="foot-note" style="margin-top:18px">
            <i class="fa-solid fa-bell"></i>
            <span>Turn on "Remind me" and allow browser notifications. You get an alert 15 minutes before the session starts.</span>
          </div>
        </div>
      </div>`);
  }

  function openDriverModal(number) {
    const d = STATE.standings.find((x) => x.number === Number(number));
    if (!d) return;
    activeModal = { type: 'driver', id: d.number };
    const isChampion = d.position === 1 && STATE.seasonComplete;
    const teammates = STATE.standings.filter((x) => x.team === d.team && x.number !== d.number);

    const posStatClass = d.positionDelta > 0 ? 'positive' : (d.positionDelta < 0 ? 'negative' : '');
    const ptsStatClass = d.pointsDelta > 0 ? 'positive' : '';

    openModal(`
      <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(d.name)} profile">
        <button class="modal-close" data-close-modal aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
        <div class="driver-hero" style="--team-colour:${esc(d.colour)}">
          <div class="driver-hero-photo">${bigPhotoHtml(d, '')}</div>
          <div class="driver-hero-info">
            <div class="driver-hero-pos">
              <span class="rank-pill">P${d.position}</span>
              ${isChampion ? '<span class="rank-pill" style="color:var(--gold)"><i class="fa-solid fa-trophy"></i> 2026 World Champion</span>' : ''}
            </div>
            <div class="driver-hero-name">${esc(d.name)}</div>
            <div class="driver-hero-team">
              <span class="team-dot" style="background:${esc(d.colour)};width:10px;height:10px"></span>
              ${esc(d.team)}
              <span class="num">#${d.number} · ${esc(d.acronym)}</span>
            </div>
          </div>
        </div>
        <div class="modal-body">
          <div class="driver-stats">
            <div class="driver-stat">
              <small>Points</small>
              <b>${d.points}</b>
              <span>${STATE.seasonComplete ? 'Final total' : 'Season total'}</span>
            </div>
            <div class="driver-stat">
              <small>Gap to leader</small>
              <b>${d.gapToLeader === 0 ? 'Leader' : '-' + d.gapToLeader}</b>
              <span>${d.position === 1 && STATE.standings[1] ? 'Leads by ' + d.gapToNext : 'to P1'}</span>
            </div>
            <div class="driver-stat ${posStatClass}">
              <small>Positions · last race</small>
              <b>${d.positionDelta > 0 ? '▲ ' + d.positionDelta : (d.positionDelta < 0 ? '▼ ' + Math.abs(d.positionDelta) : '—')}</b>
              <span>P${d.positionStart} → P${d.position}</span>
            </div>
            <div class="driver-stat ${ptsStatClass}">
              <small>Points · last race</small>
              <b>${d.pointsDelta > 0 ? '+' + d.pointsDelta : (d.pointsDelta < 0 ? d.pointsDelta : '—')}</b>
              <span>${STATE.seasonComplete ? 'Abu Dhabi Grand Prix' : 'Latest Grand Prix'}</span>
            </div>
          </div>
          ${teammates.length ? `
            <div class="modal-section-title">Team mates at ${esc(d.team)}</div>
            ${teammates.map((t) => `
              <button class="teammate-row" data-open-driver="${t.number}" style="width:100%;text-align:left">
                ${avatarHtml(t)}
                <span class="mini-info">
                  <span class="mini-name" style="display:block">${esc(t.name)}</span>
                  <span class="mini-team"><span class="team-dot" style="background:${esc(t.colour)}"></span>P${t.position} · #${t.number}</span>
                </span>
                <span class="tm-pts">${t.points} pts</span>
                <i class="fa-solid fa-chevron-right" style="color:var(--muted);font-size:.72rem"></i>
              </button>`).join('')}` : ''}
        </div>
      </div>`);
  }

  // ------------------------------------------------------------------
  // TOASTS
  // ------------------------------------------------------------------
  let toastId = 0;
  function toast(message, kind = 'info', ms = 3600) {
    const root = $('#toastRoot');
    if (!root) return;
    const id = 'toast-' + (++toastId);
    const icons = { info: 'fa-circle-info', ok: 'fa-circle-check', warn: 'fa-triangle-exclamation', err: 'fa-circle-xmark' };
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.id = id;
    el.innerHTML = `<i class="fa-solid ${icons[kind] || icons.info}"></i><span>${esc(message)}</span>`;
    root.appendChild(el);
    setTimeout(() => {
      el.classList.add('hide');
      setTimeout(() => el.remove(), 220);
    }, ms);
  }

  // ------------------------------------------------------------------
  // DATA STATUS + LIVE REFRESH
  // ------------------------------------------------------------------
  function renderStatus() {
    const dot = $('#statusDot');
    const title = $('#statusTitle');
    const sub = $('#statusSub');
    if (!dot) return;
    dot.className = 'status-dot ' + (isLoading ? 'loading' : (source === 'live' ? 'live' : 'offline'));
    if (isLoading) {
      title.textContent = 'Syncing live data…';
      sub.textContent = 'Asking OpenF1 for the latest 2026 season data.';
    } else if (source === 'live') {
      title.textContent = 'Live · OpenF1';
      sub.textContent = `Updated ${timeAgo(lastLiveAt)}. Refreshes every 5 minutes.`;
    } else {
      title.textContent = 'Saved season data';
      sub.textContent = liveError ? 'Live API unreachable. Showing the last saved snapshot.' : 'Loading live data from OpenF1…';
    }
  }

  async function refreshLive(manual) {
    if (isLoading) return;
    isLoading = true;
    const spinIcon = $('#refreshBtn i');
    if (spinIcon) spinIcon.classList.add('spin');
    renderStatus();
    try {
      const raw = await F1.fetchLiveSnapshot();
      STATE = F1.buildState(raw);
      source = 'live';
      lastLiveAt = Date.now();
      liveError = null;
      renderAll();
      checkReminders();
      if (manual) toast('Live data updated from OpenF1.', 'ok');
    } catch (err) {
      liveError = (err && err.message) || String(err);
      console.warn('[F1] Live refresh failed:', err);
      if (manual) toast('OpenF1 is unreachable right now. Showing saved season data.', 'warn');
    } finally {
      isLoading = false;
      if (spinIcon) spinIcon.classList.remove('spin');
      renderStatus();
    }
  }

  // ------------------------------------------------------------------
  // REMINDERS (browser Notifications API)
  // ------------------------------------------------------------------
  function notificationsSupported() { return 'Notification' in window; }
  function notificationsAllowed() {
    if (DEV.active) return true; // simulated run: let reminders fire so they can be checked
    return notificationsSupported() && Notification.permission === 'granted';
  }

  function updateRemindersBtn() {
    const btn = $('#remindersBtn');
    const label = $('#remindersBtnLabel');
    if (!btn) return;
    const supported = notificationsSupported();
    const granted = notificationsAllowed();
    btn.classList.toggle('on', granted);
    const icon = btn.querySelector('i');
    if (icon) icon.className = granted ? 'fa-solid fa-bell' : 'fa-regular fa-bell';
    if (label) label.textContent = DEV.active ? 'Reminders on · dev' : (!supported ? 'No support' : (granted ? 'Reminders on' : 'Reminders'));
    btn.title = granted
      ? 'Reminders are on: alerts 15 minutes before every Qualifying and Race.'
      : 'Turn on browser reminders for Qualifying and Race (15 minutes before start).';
  }

  function upcomingReminderSessions() {
    if (!STATE) return [];
    const now = Date.now();
    return STATE.sessionsFlat.filter((s) =>
      (s.code === 'Q' || s.code === 'R') &&
      s.utc - F1.NOTIFY_LEAD_MIN * 60000 > now &&
      !mutedReminders.has(s.key)
    );
  }

  async function enableReminders() {
    if (DEV.active) {
      const up = upcomingReminderSessions();
      const first = up[0];
      toast(first
        ? 'Dev simulation: reminders are on. Next alert: ' + first.label + ' at ' + first.meeting.name + ', ' + fmtTime(first.ist) + ' IST on ' + fmtDate(first.ist) + '.'
        : 'Dev simulation: reminders are on. There is no upcoming Qualifying or Race in this simulated window.', 'ok', 5200);
      checkReminders();
      return;
    }
    if (!notificationsSupported()) {
      toast('This browser does not support notifications.', 'warn');
      return;
    }
    if (Notification.permission === 'granted') {
      const up = upcomingReminderSessions();
      if (up.length) {
        const first = up[0];
        toast(`Reminders are on. Next alert: ${first.label} at ${first.meeting.name}, ${fmtTime(first.ist)} IST on ${fmtDate(first.ist)}.`, 'ok', 5200);
      } else {
        toast('Reminders are on. There is no upcoming Qualifying or Race to alert for right now.', 'ok', 4600);
      }
      return;
    }
    if (Notification.permission === 'denied') {
      toast('Notifications are blocked. Allow them for this site in your browser settings.', 'warn', 5000);
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      updateRemindersBtn();
      if (perm === 'granted') {
        toast('Reminders on. You will get an alert 15 minutes before Qualifying and Race.', 'ok', 4500);
        checkReminders();
      } else {
        toast('Notifications were not allowed.', 'warn');
      }
    } catch (err) {
      toast('Could not ask for notification permission.', 'warn');
    }
  }

  function checkReminders() {
    if (!notificationsAllowed() || !STATE) return;
    const now = Date.now();
    const leadMs = F1.NOTIFY_LEAD_MIN * 60000;
    STATE.sessionsFlat.forEach((s) => {
      if (s.code !== 'Q' && s.code !== 'R') return;
      if (mutedReminders.has(s.key)) return;
      const notifyAt = s.utc - leadMs;
      if (now >= notifyAt && now < s.utc && !notifiedSessions.has(s.key)) {
        notifiedSessions.add(s.key);
        saveSet('f1_notified_sessions', notifiedSessions);
        showSessionNotification(s);
      }
    });
  }

  function showSessionNotification(s) {
    const m = s.meeting;
    const title = `${s.label} at ${m.name} starts in ${F1.NOTIFY_LEAD_MIN} minutes`;
    const body = `${m.name} ${s.label} begins at ${fmtTime(s.ist)} IST (${fmtDate(s.ist)}). ${m.circuit}, ${m.location}.`;
    const icon = 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#0b0d10"/><circle cx="16" cy="16" r="11" stroke="#ff2a3a" stroke-width="2.5" fill="none"/><path d="M16 7c-3 2.2-5 5-5 8.5 0 2.2 1.8 4.3 5 5.7 3.2-1.4 5-3.5 5-5.7 0-3.5-2-6.3-5-8.5z" fill="#ff2a3a"/></svg>'
    );
    if (DEV.active) {
      DEV_TOOLS.notifications.push({ title: title, body: body, tag: 'f1-session-' + s.key, sessionKey: s.key, at: Date.now() });
      showDevAlert(title, body);
      console.info('[F1 dev] Reminder notification fired:', title, '|', body);
    }
    if (!notificationsSupported() || Notification.permission !== 'granted') {
      if (!DEV.active) console.warn('[F1] Notification skipped: permission is not granted.');
      return;
    }
    try {
      const n = new Notification(title, { body, icon, tag: 'f1-session-' + s.key, requireInteraction: false });
      n.onclick = () => {
        try { window.focus(); openRaceModal(m.key); } catch (e) { /* ignore */ }
        n.close();
      };
      setTimeout(() => n.close(), 12000);
    } catch (err) {
      console.warn('[F1] Notification failed:', err);
    }
  }

  // ------------------------------------------------------------------
  // DEV simulation UI (clock bar + in-page notification alerts)
  // ------------------------------------------------------------------
  function mountDevBar() {
    if (!DEV.active) return;
    const bar = document.createElement('div');
    bar.id = 'devBar';
    bar.className = 'dev-bar';
    bar.innerHTML = '<span class="dev-tag">Dev · simulated clock</span>' +
      '<span class="dev-clock" id="devClock"></span>' +
      '<button class="dev-exit" id="devExit" title="Remove ?sim from the URL and reload">Exit</button>';
    document.body.appendChild(bar);
    const alerts = document.createElement('div');
    alerts.id = 'devAlerts';
    alerts.className = 'dev-alerts';
    document.body.appendChild(alerts);
    const exit = $('#devExit');
    if (exit) exit.addEventListener('click', () => {
      const url = new URL(window.location.href);
      url.searchParams.delete('sim');
      window.location.href = url.toString();
    });
    tickDevClock();
  }

  function tickDevClock() {
    const el = $('#devClock');
    if (!el || !DEV.active) return;
    const p = dParts(istMsOf(Date.now()));
    el.textContent = fmtDate(istMsOf(Date.now())) + ' · ' + pad(p.h) + ':' + pad(p.mi) + ':' + pad(p.s) + ' IST';
  }

  function showDevAlert(title, body) {
    const host = $('#devAlerts');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'dev-alert';
    el.innerHTML = '<div class="dev-alert-head"><i class="fa-solid fa-bell"></i> Reminder notification fired</div>' +
      '<div class="dev-alert-title">' + esc(title) + '</div>' +
      '<div class="dev-alert-body">' + esc(body) + '</div>';
    host.appendChild(el);
    while (host.children.length > 4) host.removeChild(host.firstChild);
  }

  function toggleReminder(sessionKey) {
    const key = Number(sessionKey) || sessionKey;
    let keyInSet = mutedReminders.has(sessionKey) ? sessionKey : (mutedReminders.has(key) ? key : null);
    if (keyInSet !== null) {
      mutedReminders.delete(keyInSet);
      saveSet('f1_muted_reminders', mutedReminders);
      if (notificationsSupported() && Notification.permission !== 'granted') {
        enableReminders();
      } else {
        toast('Reminder turned on for this session.', 'ok');
      }
    } else {
      mutedReminders.add(sessionKey);
      saveSet('f1_muted_reminders', mutedReminders);
      toast('Reminder muted for this session.', 'info');
    }
    if (activeModal && activeModal.type === 'race') openRaceModal(activeModal.id);
  }

  // ------------------------------------------------------------------
  // VIEW SWITCHING + EVENTS
  // ------------------------------------------------------------------
  const VIEW_META = {
    dashboard: { title: 'Dashboard', subtitle: '2026 FIA Formula One World Championship' },
    calendar: { title: 'Race Calendar', subtitle: 'Every session, converted to IST and track local time' },
    standings: { title: 'Championship Standings', subtitle: 'Live driver and constructor points from OpenF1' }
  };

  function switchView(view, opts = {}) {
    if (!VIEW_META[view]) return;
    if (activeModal) closeModal();
    currentView = view;
    $$('.view').forEach((el) => el.classList.toggle('active', el.id === 'view-' + view));
    $$('.nav-item').forEach((btn) => {
      const on = btn.dataset.view === view;
      btn.classList.toggle('active', on);
      if (on) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
    });
    $('#viewTitle').textContent = VIEW_META[view].title;
    $('#viewSubtitle').textContent = VIEW_META[view].subtitle;
    if (opts.standingsMode) {
      standingsMode = opts.standingsMode;
      syncSegmented('#standingsTabs', 'standingsMode', standingsMode);
    }
    if (view === 'calendar') renderCalendar();
    if (view === 'standings') renderStandings();
    if (view === 'dashboard') renderDashboard();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function syncSegmented(containerSel, dataKey, value) {
    $$(`${containerSel} .seg-btn`).forEach((btn) => btn.classList.toggle('active', btn.dataset[dataKey] === value));
  }

  function bindEvents() {
    document.addEventListener('click', (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;

      const closeBtn = target.closest('[data-close-modal]');
      if (closeBtn) { closeModal(); return; }

      const modalRoot = $('#modalRoot');
      if (target === modalRoot) { closeModal(); return; }

      const remindBtn = target.closest('[data-reminder-session]');
      if (remindBtn) { toggleReminder(remindBtn.dataset.reminderSession); return; }

      const raceBtn = target.closest('[data-open-race]');
      if (raceBtn) { openRaceModal(raceBtn.dataset.openRace); return; }

      const driverBtn = target.closest('[data-open-driver]');
      if (driverBtn) { openDriverModal(driverBtn.dataset.openDriver); return; }

      const scrollBtn = target.closest('[data-scroll]');
      if (scrollBtn) {
        const hit = document.getElementById(scrollBtn.dataset.scroll);
        if (hit) hit.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      const viewBtn = target.closest('[data-view]');
      if (viewBtn) {
        switchView(viewBtn.dataset.view, { standingsMode: viewBtn.dataset.standingsGoto });
        return;
      }

      const filterBtn = target.closest('[data-filter]');
      if (filterBtn) {
        calendarFilter = filterBtn.dataset.filter;
        syncSegmented('#calendarFilters', 'filter', calendarFilter);
        renderCalendar();
        return;
      }

      const timeBtn = target.closest('[data-time-mode]');
      if (timeBtn) {
        timeMode = timeBtn.dataset.timeMode;
        syncSegmented('#timeToggle', 'timeMode', timeMode);
        renderCalendar();
        return;
      }

      const standingsBtn = target.closest('[data-standings-mode]');
      if (standingsBtn) {
        standingsMode = standingsBtn.dataset.standingsMode;
        syncSegmented('#standingsTabs', 'standingsMode', standingsMode);
        renderStandings();
        return;
      }

      if (target.closest('#refreshBtn')) { refreshLive(true); return; }
      if (target.closest('#remindersBtn')) { enableReminders(); return; }
    });

    // Keyboard activation for clickable table rows
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && activeModal) { closeModal(); return; }
      if (e.key === '/' && !/input|textarea/i.test(document.activeElement.tagName)) {
        const search = currentView === 'calendar' ? $('#calendarSearch') : (currentView === 'standings' ? $('#standingsSearch') : null);
        if (search) { e.preventDefault(); search.focus(); }
        return;
      }
      if (/input|textarea/i.test(document.activeElement.tagName)) return;
      if (e.key === '1') switchView('dashboard');
      else if (e.key === '2') switchView('calendar');
      else if (e.key === '3') switchView('standings');
      if (e.key === 'Enter') {
        const row = document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-open-driver]');
        if (row) openDriverModal(row.dataset.openDriver);
      }
    });

    const calSearch = $('#calendarSearch');
    if (calSearch) calSearch.addEventListener('input', () => { calendarQuery = calSearch.value; renderCalendar(); });

    const stSearch = $('#standingsSearch');
    if (stSearch) stSearch.addEventListener('input', () => { standingsQuery = stSearch.value; renderStandings(); });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && source === 'live' && lastLiveAt && Date.now() - lastLiveAt > 120000) refreshLive(false);
    });
  }

  // ------------------------------------------------------------------
  // RENDER ALL + INIT
  // ------------------------------------------------------------------
  function renderAll() {
    if (!STATE) return;
    refreshTimeDerived();
    renderHero();
    renderDashboard();
    renderNextSeason();
    renderCalendar();
    renderStandings();
    renderStatus();
    updateRemindersBtn();
  }

  function tickClock() {
    const p = dParts(Date.now() + IST_MIN * 60000);
    const el = $('#istClock');
    if (el) el.textContent = `${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`;
  }

  function onSecond() {
    tickClock();
    tickCountdown();
    tickNextSeason();
    tickDevClock();
  }

  // ------------------------------------------------------------------
  // INTRO ANIMATION (start lights, plays once per page load)
  // ------------------------------------------------------------------
  function runIntro() {
    const intro = $('#intro');
    if (!intro) return;
    let skip = false;
    try {
      skip = new URLSearchParams(window.location.search).has('sim') ||
        (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { /* ignore */ }
    if (skip) { intro.remove(); return; }

    document.body.classList.add('intro-lock');
    let done = false;
    let timers = [];
    function endIntro() {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      document.body.classList.remove('intro-lock');
      window.removeEventListener('keydown', onKey);
      intro.classList.add('is-leaving');
      setTimeout(() => intro.remove(), 500);
    }
    function onKey() { endIntro(); }
    // Lights come on one column at a time (CSS delays), then go out at 2.35 s.
    timers.push(setTimeout(() => intro.classList.add('is-out'), 2350));
    timers.push(setTimeout(() => {
      done = true;
      document.body.classList.remove('intro-lock');
      window.removeEventListener('keydown', onKey);
      intro.classList.add('is-leaving');
      setTimeout(() => intro.remove(), 500);
    }, 2750));
    intro.addEventListener('click', endIntro);
    window.addEventListener('keydown', onKey);
  }

  function init() {
    runIntro();
    mountDevBar();
    STATE = F1.buildState(window.F1_SNAPSHOT || {});
    bindEvents();
    renderAll();
    checkReminders();
    tickClock();
    $('#viewTitle').textContent = VIEW_META.dashboard.title;
    $('#viewSubtitle').textContent = VIEW_META.dashboard.subtitle;

    setInterval(onSecond, 1000);
    setInterval(() => { checkReminders(); renderStatus(); }, 20000);
    setInterval(() => { if (!document.hidden) refreshLive(false); }, 300000);

    // Ask OpenF1 for live data right away (first paint already used the snapshot).
    setTimeout(() => refreshLive(false), 120);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
