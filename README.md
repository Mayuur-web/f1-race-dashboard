# 🏁 F1 Weekend 2026

Desktop companion for the 2026 F1 season. Live OpenF1 data, real driver photos, IST and track local times, race and driver details, and browser reminders.

**Live site:** https://mayuur-web.github.io/f1-race-dashboard/

The app is plain HTML, CSS and JavaScript. It needs no build step and no API key.

## Features
- **Live data from OpenF1** — meetings, sessions, drivers, driver standings and constructor standings for the 2026 season. Refreshes every 5 minutes, with a manual refresh button.
- **Works offline** — if OpenF1 is slow or down, the app shows a saved snapshot (`js/snapshot.js`).
- **Dashboard** — next or live session hero with countdown, weekend schedule, season stats, top 5 drivers and top 5 constructors.
- **Calendar** — all 23 rounds with search, filters (all / sprint / upcoming / completed) and an IST ↔ track time switch.
- **Standings** — driver and constructor tables with points bars, gaps, last-race changes, podium cards and search.
- **Race details** — circuit map, track facts, full weekend schedule in IST and track local time, and per-session reminders.
- **Driver profile** — real F1 photos, points, gap to leader and team mates.
- **Reminders** — browser notification 15 minutes before every Qualifying and Race. You can mute single sessions.
- **Upcoming season 2027** — full 24-round 2027 calendar with race start times in IST, plus the opening Bahrain Grand Prix weekend schedule (Sprint weekend, 12–14 March 2027) in IST and track time, with a countdown to Practice 1.
- **Intro animation** — a short F1 start-lights intro on page load. Click or press any key to skip it. It is off for reduced-motion settings and `?sim=` runs.
- **Keyboard** — `1` Dashboard, `2` Calendar, `3` Standings, `/` search, `Esc` close a window, `Enter` open the focused row.

## Run locally
```bash
npx --yes serve . -l 8080
# then open http://127.0.0.1:8080/
```
You can also open `index.html` directly. Opening from `localhost` or `https` is best because browser notifications and live requests need a normal web origin.

## Project structure
```
index.html        # App shell: sidebar, top bar, three views, modal and toast roots
css/
└── styles.css    # Desktop dark theme, responsive rules, dev bar styles
js/
├── snapshot.js   # Saved 2026 season data (offline fallback)
├── data.js       # OpenF1 client + state builder (window.F1)
└── ui.js         # Rendering, interactions, modals, reminders, dev simulation
```

## 2027 season data
The 2027 calendar is static data in `js/data.js` (`F1.NEXT_SEASON`), because OpenF1 only has live timing for seasons already running. Dates and race start times come from Formula 1: the official 2027 calendar (published 16 September 2026) and the official 2027 start times (published 9 December 2026). The 2027 section on the Dashboard shows:
- the first race weekend: Bahrain Grand Prix, 12–14 March 2027 (Practice 1, Sprint Qualifying, Sprint, Qualifying, Race) in IST and track local time (UTC+03:00),
- a countdown to Practice 1,
- all 24 rounds with Sprint weekends marked and race start times in IST.

## Dev simulation (test countdown, badges, rollover, reminders)
The 2026 season is over, so future-session UI is normally not visible. Add `?sim=<time>` to the URL to start the app clock at a chosen time. The clock then keeps moving forward in real time. This is a dev tool only; without `?sim` the app uses the real clock.

```text
http://127.0.0.1:8080/?sim=2026-05-23T19:45:00Z   # 15 min before Canadian GP Qualifying
```

`?sim` takes an ISO time or epoch milliseconds. You can build it from any round in the calendar.

While a simulation is on:
- A yellow **Dev · simulated clock** bar shows the simulated IST time, with an **Exit** button that removes `?sim` and reloads.
- Reminders are treated as allowed. When one fires, the app opens the normal notification path, records it in `F1_DEV.notifications`, logs it to the console and shows a green in-page alert card. If the browser has already granted notification permission, the real browser notification also fires.
- Simulated runs use their own storage keys (`f1_dev_*`), so they never mute or mark your real reminders.
- In the console you can call `F1_DEV.jump("2026-05-23T19:59:55Z")` to move the clock and re-render at once.

What to check:
1. **Countdown ticks** — open `?sim=2026-05-23T19:40:00Z`. The hero shows "Next session starts in" with a counter going down each second, and Canadian GP Qualifying has a **Next up** badge.
2. **Reminder fires** — open `?sim=2026-05-23T19:45:00Z` (or any time from 19:45Z to 19:59:59Z). The dev alert says "Reminder notification fired" and `F1_DEV.notifications` has one item.
3. **Rollover when a session starts** — open `?sim=2026-05-23T19:59:55Z` and wait about 7 seconds. The hero changes from "Next session starts in" to "Live session · ends in", and the badges change from **Next up** to **Live**.

## Deploy (GitHub Pages)
GitHub Pages serves the `gh-pages` branch, which holds a copy of the app at its root. The site is live at https://mayuur-web.github.io/f1-race-dashboard/ and redeploys on every push to `gh-pages`.

After changing the app on `main`, update the live site with:
```bash
npx --yes gh-pages -d .
```

## Data source
[OpenF1](https://openf1.org/docs) — public API, no key. Driver photos and circuit maps come from the F1 media CDN.

## Browser support
Recent Chrome, Edge, Firefox and Safari on desktop. Notifications need permission and a secure context (`https` or `localhost`).
