# IronVital (GymTracker)

A personal, offline-first Progressive Web App (PWA) for tracking workouts, cardio, blood pressure, body composition, and sleep without relying on third-party accounts or cloud storage.

**Live app:** https://par7s.github.io/GymTracker/

## What It Does

- **Strength training:** Routine templates, active workout logging, set tracking, rest timer with audio/vibration alerts, and a personal records (PR) wall.
- **Cardio:** Indoor cycling/cardio logging and heart-rate recovery tracking.
- **Vitals & sleep:** 2-reading blood pressure averaging, weight and body composition logs, 7-log health averages, and sleep tracking.
- **Trends & overview:** Weekly snapshots, 12-week consistency heatmap, 30-day progress digest, and interactive charts.
- **Offline & local export:** Works offline via Service Worker (`sw.js`), stores data locally in the browser, exports multi-sheet Excel (`.xlsx`) reports via SheetJS, and supports JSON backup/restore for moving data between phones.

## Stack & Structure

Plain client-side build with no backend or build step required:

- `index.html`: Single-page 7-tab app layout
- `app.js`: App state, local persistence, timers, charts, and Excel/JSON export
- `styles.css`: Mobile-first styling and themes
- `sw.js` & `manifest.webmanifest`: Offline caching and installable PWA manifest

External libraries/APIs used:
- [SheetJS (`xlsx`)](https://sheetjs.com/) for client-side `.xlsx` export
- [Open-Meteo](https://open-meteo.com/) for optional ambient weather effects (bypassed by offline cache)

## Running Locally

Because the app uses a Service Worker and web manifest, serve the folder over a local HTTP server (for example, `python -m http.server` or VS Code Live Server) rather than opening `index.html` directly from `file://`.

## Data & Privacy

All workout, vitals, and sleep logs stay locally in your browser storage with no accounts, no backend database, and no tracking. Use the built-in Excel (`.xlsx`) or JSON export anytime to back up or move your data between devices.
