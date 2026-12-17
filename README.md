# 🏁 F1 Race Dashboard

This repo has two apps:

| App | What it is | Where it runs |
| --- | --- | --- |
| **F1 Weekend 2026** | Desktop companion for the 2026 F1 season. Live OpenF1 data, real driver photos, IST times, race and driver details, browser reminders. | **Live:** https://mayuur-web.github.io/f1-race-dashboard/ · source: [`f1-weekend-2026/`](f1-weekend-2026/) |
| **F1 Race Analytics** (older) | FastF1 + Flask dashboard for lap times, tyre strategy and pace of one race weekend. | Local only: `python app.py` (see below) |

---

## 🏎️ F1 Weekend 2026 (main app)

Live site: **https://mayuur-web.github.io/f1-race-dashboard/**

The app is plain HTML, CSS and JavaScript. It needs no build step and no API key.

### Features
- **Live data from OpenF1** — meetings, sessions, drivers, driver standings and constructor standings for the 2026 season. Refreshes every 5 minutes, with a manual refresh button.
- **Works offline** — if OpenF1 is slow or down, the app shows a saved snapshot (`js/snapshot.js`).
- **Dashboard** — next or live session hero with countdown, weekend schedule, season stats, top 5 drivers and top 5 constructors.
- **Calendar** — all 23 rounds with search, filters (all / sprint / upcoming / completed) and an IST ↔ track time switch.
- **Standings** — driver and constructor tables with points bars, gaps, last-race changes, podium cards and search.
- **Race details** — circuit map, track facts, full weekend schedule in IST and track local time, and per-session reminders.
- **Driver profile** — real F1 photos, points, gap to leader and team mates.
- **Reminders** — browser notification 15 minutes before every Qualifying and Race. You can mute single sessions.
- **Keyboard** — `1` Dashboard, `2` Calendar, `3` Standings, `/` search, `Esc` close a window, `Enter` open the focused row.

### Run locally
```bash
# from the repo root
npx --yes serve f1-weekend-2026 -l 8080
# then open http://127.0.0.1:8080/
```
You can also open `f1-weekend-2026/index.html` directly. Opening from `localhost` or `https` is best because browser notifications and live requests need a normal web origin.

### Project structure
```
f1-weekend-2026/
├── index.html        # App shell: sidebar, top bar, three views, modal and toast roots
├── css/
│   └── styles.css    # Desktop dark theme and responsive rules
└── js/
    ├── snapshot.js   # Saved 2026 season data (offline fallback)
    ├── data.js       # OpenF1 client + state builder (window.F1)
    └── ui.js         # Rendering, interactions, modals, reminders, dev simulation
```

### Dev simulation (test countdown, badges, rollover, reminders)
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

### Deploy (GitHub Pages)
GitHub Pages serves the `gh-pages` branch, which holds a copy of `f1-weekend-2026/` at its root. The site is live at https://mayuur-web.github.io/f1-race-dashboard/ and redeploys on every push to `gh-pages`.

After changing the app, update the live site with:
```bash
npx --yes gh-pages -d f1-weekend-2026
```
Or push the folder to the `gh-pages` branch from a clean copy of the files.

### Data source
[OpenF1](https://openf1.org/docs) — public API, no key. Driver photos and circuit maps come from the F1 media CDN.

### Browser support
Recent Chrome, Edge, Firefox and Safari on desktop. Notifications need permission and a secure context (`https` or `localhost`).

---

## 📊 F1 Race Analytics (older FastF1 dashboard)

A local Flask + FastF1 dashboard for one race weekend. The default session is the 2023 Bahrain Grand Prix.

### Run it
```bash
pip install -r requirements.txt
python app.py
# API runs at http://127.0.0.1:5000
# then open index.html in your browser
```
The first start needs internet access: FastF1 downloads timing data and saves it in `cache/`. That folder is not tracked in git.

### API endpoints
| Endpoint | Returns |
| --- | --- |
| `/leaderboard` | Drivers ordered by last known position |
| `/fastest` | Fastest lap driver and lap time |
| `/lap_trend/<driver>` | Lap number and lap time for one driver |
| `/tire_strategy/<driver>` | Lap number and tyre compound for one driver |
| `/pace/<driver>` | Average lap time for one driver |
| `/predict_pit/<driver>` | Rough pit lap estimate (heuristic: last lap + 10) |

Set `FLASK_DEBUG=1` to run Flask in debug mode. The Flask API has CORS enabled, so `index.html` can load data from the local server.

### Files
```
index.html      # FastF1 dashboard UI
script.js       # Loads the API data and draws the lap chart (Chart.js)
style.css       # Dashboard styles
app.py          # Flask API
data_loader.py  # Loads and caches a FastF1 session
processor.py    # Leaderboard data
analytics.py    # Lap trend, tyre, pace, pit estimate and fastest lap data
requirements.txt
```

### Data source
[FastF1](https://docs.fastf1.dev/) — official F1 timing data, cached locally.

---

## 🔒 Ignored files
`.gitignore` excludes `cache/`, `__pycache__/`, `*.pyc` and `.env`.
