/* =========================================================
   F1 Weekend — OpenF1 live data client + app state builder
   API docs: https://openf1.org/docs
   Base URL: https://api.openf1.org/v1  (public, no key, CORS *)
   ========================================================= */

(function (global) {
  'use strict';

  const OPENF1_BASE = 'https://api.openf1.org/v1';
  const SEASON_YEAR = 2026;
  const IST_OFFSET_MIN = 5 * 60 + 30;
  const NOTIFY_LEAD_MIN = 15;

  // Corner counts from the F1 2026 circuit data (api.multiviewer.app).
  const CIRCUIT_CORNERS = {
    2: 18, 4: 16, 7: 19, 9: 20, 10: 14, 14: 15, 15: 14, 19: 10, 22: 19, 23: 14,
    39: 11, 46: 18, 49: 16, 55: 14, 61: 19, 65: 17, 70: 16, 144: 20, 150: 16,
    151: 19, 152: 17
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function queryString(params) {
    const parts = Object.entries(params || {})
      .filter(([, v]) => v != null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    return parts.length ? '?' + parts.join('&') : '';
  }

  async function fetchOpenF1(path, params = {}) {
    const url = OPENF1_BASE + path + queryString(params);
    for (let attempt = 0; attempt < 3; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      try {
        const res = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: ctrl.signal,
          mode: 'cors'
        });
        clearTimeout(timer);
        if (res.status === 429 || res.status >= 500) {
          await sleep(1200 * (attempt + 1));
          continue;
        }
        if (!res.ok) throw new Error(`OpenF1 HTTP ${res.status} for ${url}`);
        const text = await res.text();
        if (!text.trim()) return [];
        const json = JSON.parse(text);
        return Array.isArray(json) ? json : [];
      } catch (err) {
        clearTimeout(timer);
        if (attempt === 2) throw err;
        await sleep(900 * (attempt + 1));
      }
    }
    throw new Error('OpenF1 request failed: ' + url);
  }

  /**
   * Fetch the full live season snapshot from OpenF1.
   * Requests run one by one with a small gap to stay inside the free rate limit.
   */
  async function fetchLiveSnapshot() {
    const meetings = await fetchOpenF1('/meetings', { year: SEASON_YEAR });
    await sleep(250);
    const sessions = await fetchOpenF1('/sessions', { year: SEASON_YEAR });
    await sleep(250);
    const drivers = await fetchOpenF1('/drivers', { session_key: 'latest' });
    await sleep(250);
    const championshipDrivers = await fetchOpenF1('/championship_drivers', { session_key: 'latest' });
    await sleep(250);
    const championshipTeams = await fetchOpenF1('/championship_teams', { session_key: 'latest' });

    if (!meetings.length || !sessions.length) throw new Error('OpenF1 returned no season data');

    return {
      fetchedAt: new Date().toISOString(),
      year: SEASON_YEAR,
      meetings,
      sessions,
      drivers,
      championshipDrivers,
      championshipTeams
    };
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------

  function parseGmtOffset(str) {
    if (!str) return 0;
    const m = String(str).match(/^([+-])?(\d{1,2}):(\d{2})/);
    if (!m) return 0;
    const sign = m[1] === '-' ? -1 : 1;
    return sign * (Number(m[2]) * 60 + Number(m[3]));
  }

  function hexColour(raw, fallback = '#8a8f98') {
    if (!raw) return fallback;
    const s = String(raw).trim();
    if (/^#?[0-9a-f]{6}$/i.test(s)) return (s[0] === '#' ? s : '#' + s).toUpperCase();
    return fallback;
  }

  /** "Kimi ANTONELLI" -> "Kimi Antonelli" */
  function prettyName(fullName) {
    if (!fullName) return '—';
    return String(fullName)
      .trim()
      .split(/\s+/)
      .map((w) => (w.length > 1 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toUpperCase()))
      .join(' ');
  }

  function sessionCode(type, name) {
    const t = String(type || '').toLowerCase();
    const n = String(name || '').toLowerCase();
    if (t === 'race') return n.includes('sprint') ? 'SPR' : 'R';
    if (t === 'qualifying') return n.includes('sprint') ? 'SQ' : 'Q';
    if (t === 'practice') {
      const m = n.match(/(\d+)/);
      return m ? 'FP' + m[1] : 'FP';
    }
    return (String(name || type || '?').slice(0, 3)).toUpperCase();
  }

  function sessionLabel(type, name, code) {
    if (code === 'R') return 'Race';
    if (code === 'SPR') return 'Sprint';
    return name || type || code;
  }

  // ------------------------------------------------------------------
  // State builder: raw OpenF1 data -> app state
  // ------------------------------------------------------------------

  function buildState(raw) {
    const now = Date.now();
    const meetingList = (raw.meetings || [])
      .filter((m) => /Grand Prix/i.test(m.meeting_name || '') && !m.is_cancelled)
      .sort((a, b) => Date.parse(a.date_start) - Date.parse(b.date_start));

    const sessionsByMeeting = new Map();
    (raw.sessions || [])
      .filter((s) => !s.is_cancelled)
      .forEach((s) => {
        if (!sessionsByMeeting.has(s.meeting_key)) sessionsByMeeting.set(s.meeting_key, []);
        sessionsByMeeting.get(s.meeting_key).push(s);
      });

    const meetings = meetingList.map((m, idx) => {
      const offsetMin = parseGmtOffset(m.gmt_offset);
      const sessions = (sessionsByMeeting.get(m.meeting_key) || [])
        .map((s) => {
          const start = Date.parse(s.date_start);
          const end = Date.parse(s.date_end);
          const code = sessionCode(s.session_type, s.session_name);
          return {
            key: s.session_key,
            meetingKey: m.meeting_key,
            type: s.session_type,
            name: s.session_name,
            code,
            label: sessionLabel(s.session_type, s.session_name, code),
            utc: start,
            endUtc: isFinite(end) && end > start ? end : start + 3600000,
            ist: start + IST_OFFSET_MIN * 60000,
            trackUtc: start + offsetMin * 60000,
            trackOffsetMin: offsetMin
          };
        })
        .filter((s) => isFinite(s.utc))
        .sort((a, b) => a.utc - b.utc);

      const race = sessions.find((s) => s.code === 'R') || sessions[sessions.length - 1] || null;
      const startUtc = sessions.length ? sessions[0].utc : Date.parse(m.date_start);
      const endUtc = sessions.length ? Math.max(...sessions.map((s) => s.endUtc)) : Date.parse(m.date_end);

      return {
        key: m.meeting_key,
        round: idx + 1,
        name: m.meeting_name,
        officialName: m.meeting_official_name,
        country: m.country_name || '',
        countryCode: m.country_code || '',
        flag: m.country_flag || '',
        location: m.location || m.circuit_short_name || '',
        circuit: m.circuit_short_name || '',
        circuitImage: m.circuit_image || '',
        circuitType: m.circuit_type || '',
        circuitKey: m.circuit_key,
        corners: CIRCUIT_CORNERS[m.circuit_key] || null,
        offsetMin,
        sessions,
        raceSession: race,
        hasSprint: sessions.some((s) => s.code === 'SPR'),
        startUtc,
        endUtc,
        isPast: endUtc < now,
        isLive: startUtc <= now && now <= endUtc
      };
    });

    const meetingByKey = new Map(meetings.map((m) => [m.key, m]));

    // Flat session list with a back-reference to the meeting.
    const sessionsFlat = [];
    meetings.forEach((m) => {
      m.sessions.forEach((s) => sessionsFlat.push(Object.assign({}, s, { meeting: m })));
    });
    sessionsFlat.sort((a, b) => a.utc - b.utc);

    // Driver info map (season union). Live driver list overrides snapshot drivers.
    const driverMeta = new Map();
    const snapshotDrivers = (global.F1_SNAPSHOT && global.F1_SNAPSHOT.drivers) || [];
    snapshotDrivers.forEach((d) => driverMeta.set(Number(d.driver_number), d));
    (raw.drivers || []).forEach((d) => {
      const num = Number(d.driver_number);
      const prev = driverMeta.get(num) || {};
      driverMeta.set(num, {
        driver_number: num,
        full_name: d.full_name || prev.full_name || '',
        name_acronym: d.name_acronym || prev.name_acronym || '',
        team_name: d.team_name || prev.team_name || '',
        team_colour: d.team_colour || prev.team_colour || null,
        headshot_url: d.headshot_url || prev.headshot_url || null
      });
    });

    const standings = (raw.championshipDrivers || [])
      .slice()
      .sort((a, b) => Number(a.position_current) - Number(b.position_current))
      .map((r) => {
        const num = Number(r.driver_number);
        const d = driverMeta.get(num) || {};
        const name = prettyName(d.full_name || `Driver ${num}`);
        const parts = name.split(' ');
        const position = Number(r.position_current ?? r.position_start ?? 0);
        const positionStart = Number(r.position_start ?? position);
        const points = Number(r.points_current ?? r.points_start ?? 0);
        const pointsStart = Number(r.points_start ?? points);
        return {
          position,
          number: num,
          name,
          lastName: parts.length > 1 ? parts[parts.length - 1] : name,
          acronym: d.name_acronym || name.slice(0, 3).toUpperCase(),
          team: d.team_name || '—',
          colour: hexColour(d.team_colour, '#8a8f98'),
          headshot: d.headshot_url || null,
          points,
          pointsStart,
          positionStart,
          positionDelta: positionStart - position, // + = gained places
          pointsDelta: points - pointsStart,        // points scored in the latest race
          gapToLeader: 0,
          gapToNext: 0
        };
      });

    if (standings.length) {
      const leaderPts = standings[0].points;
      standings.forEach((d, i) => {
        d.gapToLeader = leaderPts - d.points;
        d.gapToNext = i === 0
          ? (standings.length > 1 ? d.points - standings[1].points : 0)
          : standings[i - 1].points - d.points;
      });
    }

    const teams = (raw.championshipTeams || [])
      .slice()
      .sort((a, b) => Number(a.position_current) - Number(b.position_current))
      .map((r) => {
        const position = Number(r.position_current ?? r.position_start ?? 0);
        const positionStart = Number(r.position_start ?? position);
        const points = Number(r.points_current ?? r.points_start ?? 0);
        const pointsStart = Number(r.points_start ?? points);
        const name = r.team_name || '—';
        const teamDrivers = standings.filter((d) => d.team === name);
        return {
          position,
          name,
          colour: teamDrivers[0] ? teamDrivers[0].colour : '#8a8f98',
          points,
          pointsStart,
          positionStart,
          positionDelta: positionStart - position,
          pointsDelta: points - pointsStart,
          gapToLeader: 0,
          gapToNext: 0,
          drivers: teamDrivers
        };
      });

    if (teams.length) {
      const leaderPts = teams[0].points;
      teams.forEach((t, i) => {
        t.gapToLeader = leaderPts - t.points;
        t.gapToNext = i === 0
          ? (teams.length > 1 ? t.points - teams[1].points : 0)
          : teams[i - 1].points - t.points;
      });
    }

    const nowMs = now;
    const currentSession = sessionsFlat.find((s) => s.utc <= nowMs && nowMs < s.endUtc) || null;
    const nextSession = sessionsFlat.find((s) => s.utc > nowMs) || null;
    const lastSession = sessionsFlat.filter((s) => s.endUtc <= nowMs).slice(-1)[0] || null;

    const completedMeetings = meetings.filter((m) => m.isPast).length;

    return {
      year: raw.year || SEASON_YEAR,
      fetchedAt: raw.fetchedAt || null,
      meetings,
      meetingByKey,
      sessionsFlat,
      standings,
      teams,
      currentSession,
      nextSession,
      lastSession,
      completedMeetings,
      seasonComplete: !nextSession && !currentSession
    };
  }

  // ------------------------------------------------------------------
  // Upcoming season 2027 (official F1 calendar + published start times)
  // Race times are UTC. IST = UTC+5:30. Opener track time = UTC+3 (Bahrain).
  // ------------------------------------------------------------------
  const NEXT_SEASON = {
    year: 2027,
    rounds: 24,
    sprintRounds: 10,
    preSeason: 'Pre-season testing · Bahrain · 24–27 February 2027',
    opener: {
      round: 1,
      name: 'Bahrain Grand Prix',
      circuit: 'Bahrain International Circuit',
      location: 'Sakhir',
      country: 'Bahrain',
      offsetMin: 3 * 60,
      sprint: true,
      sessions: [
        { code: 'FP1', label: 'Practice 1', utc: '2027-03-12T11:30:00Z' },
        { code: 'SQ', label: 'Sprint Qualifying', utc: '2027-03-12T15:30:00Z' },
        { code: 'SPR', label: 'Sprint', utc: '2027-03-13T12:00:00Z' },
        { code: 'Q', label: 'Qualifying', utc: '2027-03-13T16:00:00Z' },
        { code: 'R', label: 'Race', utc: '2027-03-14T15:00:00Z' }
      ]
    },
    calendar: [
      { round: 1, name: 'Bahrain Grand Prix', circuit: 'Bahrain International Circuit', location: 'Sakhir', country: 'Bahrain', dates: '12–14 Mar', sprint: true, raceUtc: '2027-03-14T15:00:00Z' },
      { round: 2, name: 'Saudi Arabian Grand Prix', circuit: 'Jeddah Corniche Circuit', location: 'Jeddah', country: 'Saudi Arabia', dates: '19–21 Mar', sprint: false, raceUtc: '2027-03-21T18:00:00Z' },
      { round: 3, name: 'Australian Grand Prix', circuit: 'Albert Park Circuit', location: 'Melbourne', country: 'Australia', dates: '2–4 Apr', sprint: true, raceUtc: '2027-04-04T05:00:00Z' },
      { round: 4, name: 'Japanese Grand Prix', circuit: 'Suzuka International Racing Course', location: 'Suzuka', country: 'Japan', dates: '9–11 Apr', sprint: true, raceUtc: '2027-04-11T06:00:00Z' },
      { round: 5, name: 'Chinese Grand Prix', circuit: 'Shanghai International Circuit', location: 'Shanghai', country: 'China', dates: '16–18 Apr', sprint: false, raceUtc: '2027-04-18T07:00:00Z' },
      { round: 6, name: 'Miami Grand Prix', circuit: 'Miami International Autodrome', location: 'Miami', country: 'United States', dates: '30 Apr – 2 May', sprint: false, raceUtc: '2027-05-02T20:00:00Z' },
      { round: 7, name: 'Canadian Grand Prix', circuit: 'Circuit Gilles Villeneuve', location: 'Montréal', country: 'Canada', dates: '21–23 May', sprint: true, raceUtc: '2027-05-23T19:00:00Z' },
      { round: 8, name: 'Monaco Grand Prix', circuit: 'Circuit de Monaco', location: 'Monte Carlo', country: 'Monaco', dates: '4–6 Jun', sprint: true, raceUtc: '2027-06-06T13:00:00Z' },
      { round: 9, name: 'Portuguese Grand Prix', circuit: 'Algarve International Circuit', location: 'Portimão', country: 'Portugal', dates: '18–20 Jun', sprint: false, raceUtc: '2027-06-20T14:00:00Z' },
      { round: 10, name: 'British Grand Prix', circuit: 'Silverstone Circuit', location: 'Silverstone', country: 'Great Britain', dates: '2–4 Jul', sprint: true, raceUtc: '2027-07-04T14:00:00Z' },
      { round: 11, name: 'Austrian Grand Prix', circuit: 'Red Bull Ring', location: 'Spielberg', country: 'Austria', dates: '9–11 Jul', sprint: false, raceUtc: '2027-07-11T13:00:00Z' },
      { round: 12, name: 'Belgian Grand Prix', circuit: 'Circuit de Spa-Francorchamps', location: 'Spa-Francorchamps', country: 'Belgium', dates: '23–25 Jul', sprint: false, raceUtc: '2027-07-25T13:00:00Z' },
      { round: 13, name: 'Hungarian Grand Prix', circuit: 'Hungaroring', location: 'Budapest', country: 'Hungary', dates: '30 Jul – 1 Aug', sprint: false, raceUtc: '2027-08-01T13:00:00Z' },
      { round: 14, name: 'Italian Grand Prix', circuit: 'Autodromo Nazionale Monza', location: 'Monza', country: 'Italy', dates: '3–5 Sep', sprint: true, raceUtc: '2027-09-05T13:00:00Z' },
      { round: 15, name: 'Spanish Grand Prix', circuit: 'Madring', location: 'Madrid', country: 'Spain', dates: '10–12 Sep', sprint: false, raceUtc: '2027-09-12T13:00:00Z' },
      { round: 16, name: 'Azerbaijan Grand Prix', circuit: 'Baku City Circuit', location: 'Baku', country: 'Azerbaijan', dates: '24–26 Sep', sprint: false, raceUtc: '2027-09-26T11:00:00Z' },
      { round: 17, name: 'Turkish Grand Prix', circuit: 'Istanbul Park', location: 'Istanbul', country: 'Türkiye', dates: '1–3 Oct', sprint: false, raceUtc: '2027-10-03T12:00:00Z' },
      { round: 18, name: 'Singapore Grand Prix', circuit: 'Marina Bay Street Circuit', location: 'Singapore', country: 'Singapore', dates: '8–10 Oct', sprint: false, raceUtc: '2027-10-10T12:00:00Z' },
      { round: 19, name: 'United States Grand Prix', circuit: 'Circuit of the Americas', location: 'Austin', country: 'United States', dates: '22–24 Oct', sprint: false, raceUtc: '2027-10-24T20:00:00Z' },
      { round: 20, name: 'Mexico City Grand Prix', circuit: 'Autódromo Hermanos Rodríguez', location: 'Mexico City', country: 'Mexico', dates: '29–31 Oct', sprint: false, raceUtc: '2027-10-31T20:00:00Z' },
      { round: 21, name: 'São Paulo Grand Prix', circuit: 'Autódromo José Carlos Pace', location: 'São Paulo', country: 'Brazil', dates: '5–7 Nov', sprint: true, raceUtc: '2027-11-07T17:00:00Z' },
      { round: 22, name: 'Las Vegas Grand Prix', circuit: 'Las Vegas Strip Circuit', location: 'Las Vegas', country: 'United States', dates: '18–20 Nov', sprint: false, raceUtc: '2027-11-21T04:00:00Z' },
      { round: 23, name: 'Qatar Grand Prix', circuit: 'Lusail International Circuit', location: 'Lusail', country: 'Qatar', dates: '3–5 Dec', sprint: true, raceUtc: '2027-12-05T16:00:00Z' },
      { round: 24, name: 'Abu Dhabi Grand Prix', circuit: 'Yas Marina Circuit', location: 'Abu Dhabi', country: 'United Arab Emirates', dates: '10–12 Dec', sprint: true, raceUtc: '2027-12-12T13:00:00Z' }
    ]
  };

  global.F1 = {
    OPENF1_BASE,
    SEASON_YEAR,
    IST_OFFSET_MIN,
    NOTIFY_LEAD_MIN,
    NEXT_SEASON,
    fetchLiveSnapshot,
    buildState,
    prettyName,
    hexColour
  };
})(window);
