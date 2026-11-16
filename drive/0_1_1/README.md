# RoadTrace GPS Track Studio

**Version:** 0.1.1  
**Last Updated:** 2026-11-16 13:56:11 NZDT (Pacific/Auckland)

A local-first progressive web application for GPS journey recording, manually creating tracks, inspecting elevations and comparing runs recorded by different drivers. It requires no framework, backend, database server or npm installation for core operation.


## Single Directory Layout

This release is **fully flattened**. All application files, PWA icons, launchers and optional test scripts are in one project folder with **no nested folders**. Keep the files together at the same level after extraction.

The ZIP has one top-level folder, `roadtrace-pwa-v0.1.1-single-dir`, containing every file. No installation or build process is needed to run it.

## Start On Windows

1. Extract the ZIP folder.
2. Double-click **`start-windows.bat`**. Node.js is preferred. Python 3 is supported as a fallback.
3. Open **http://localhost:8787/** if your browser does not open automatically.
4. Allow location access when you select **Start Recording** or **Locate**.
5. Use the browser's **Install** option if available.

On macOS or Linux, run `./start-unix.sh`, then open **http://localhost:8787/**. Alternatively run `node server.cjs` from the app directory.

**For a mobile phone:** Put these static files on any HTTPS static host, such as Cloudflare Pages, and open the HTTPS URL on the phone. A desktop server on a normal `http://192.168...` LAN address is **not** a secure context for mobile geolocation. Installing the PWA does not remove browser or operating-system background tracking restrictions.

## Capabilities

| Area | Included in v0.1.1 |
| --- | --- |
| GPS | High-accuracy `watchPosition` recording, configurable accuracy and jitter filtering, start/pause/resume/finish, manual split markers |
| Storage | IndexedDB local tracks and frequent in-progress draft checkpoints; attempts draft recovery on reopen |
| Maps | Interactive map, pan/zoom, follow GPS, coloured journey tracks, map-centred on Kaitaia by default |
| Builder | Map-click waypoints, drag to move points, undo, delete, save a manual route |
| Elevation | GPS altitude when supplied, opt-in terrain elevation from Open-Meteo, ascent and profile |
| Library | Search, inspect, rename, delete, GPX export, GeoJSON export |
| Comparison | Compare two tracks with distance, time, average speed, ascent, approximate geographic overlap and distance-versus-time charts |
| Sharing | GPX / GeoJSON import and export, backup JSON import and export, imported driver labels |
| PWA | Web app manifest, installable icons, app-shell service worker offline cache |
| Testing | Unit tests for geo calculations, discontinuous recordings and large bounding boxes; optional Playwright smoke-test script |

## Suggested First Run

1. Open **Settings** and select **Load Example Tracks**. These tracks are synthetic and are clearly labelled as demonstrations. They are not real driving records or street-aligned routes.
2. Open **Compare Runs** to review two recordings and their timing/elevation metrics.
3. Open **Track Builder**, click several points, drag any waypoint and save to your library.
4. For a real journey, open **Live Recorder**, select an activity and start GPS tracking on a GPS-capable device.
5. Export saved runs as GPX or GeoJSON for another driver to import into their own copy.

## Precision And Safety

- GPS speed and altitude are approximate. GPS jitter, sampling frequency, tunnels, weak sky visibility and device power management affect accuracy. This version is not certified timing instrumentation and should not be used for adjudicating competitions.
- Manual routes are connected by straight segments. The builder does **not** snap to roads, trails or routable networks. Therefore manual-route distance is a straight-segment estimate, not a navigable road distance.
- Terrain enrichment **sends up to 100 sampled geographic coordinates to Open-Meteo**, on explicit request only. Open-Meteo uses a 90 m terrain DEM, not lane-level altitude. Long tracks are interpolated between sample points.
- Map tiles are obtained online from **OpenStreetMap** only for the area visible on screen. The app does not bulk-download or prefetch offline map tiles. Normal browser HTTP caching may allow previously visited tiles to display offline, but offline basemap availability is not promised.
- **Track recordings and metadata are stored locally in the browser's IndexedDB.** There is no account, upload, analytics or telemetry service. OpenStreetMap sees viewport tile requests and Open-Meteo receives coordinates only when elevation is requested.
- Mobile browsers may suspend geolocation after screen lock or when the PWA is backgrounded. The app attempts to obtain a screen wake lock but cannot guarantee uninterrupted recording. Keep the device awake and app in the foreground or consider a native app for reliable long-running capture.
- Do not operate the app while driving. Passenger operation and authorised closed-course activities are appropriate for manual controls and timing comparisons. No street-racing leaderboard is included.
- Browser storage can be deleted by privacy controls or storage pressure. **Export JSON backups regularly.**

## Format Details

- **GPX:** track points, timestamps, elevations and separate segments across recording pauses. Driver metadata is not part of standard GPX and must be re-labelled after importing.
- **GeoJSON:** FeatureCollection LineString or MultiLineString, coordinate altitude when known and custom properties for driver name, activity and timestamps.
- **JSON backup:** `{"app":"RoadTrace","version":"0.1.1","tracks":[...]}`. This is the only full-fidelity backup for splits, preferences in track metadata and all GPS diagnostics. Preferences themselves live in localStorage and are not included.
- Inputs are accepted from a file chooser. Files larger than 35 MB are rejected in this release; each imported track is capped at 200,000 points.

## Development & Testing

The application is static ECMAScript modules using Canvas for maps and charts and IndexedDB for data. The web server only serves files on `127.0.0.1:8787`.

```bash
node --test *.test.js
node server.cjs
```

An optional browser test is included at `browser-smoke.py` and uses Playwright and Chromium. In the build environment, Chromium navigation was blocked by administrator policy, so interactive browser smoke testing could not be completed there. Run this test on your own development machine to verify map gestures, layout, GPS and import workflows.

## Version 0.2 Candidates

- Waypoint gates, lap timing and split comparisons for matched routes
- Controlled-course 0 to target-speed measurements with accuracy and reliability scoring
- Map matching and road/trail snapping using local or user-selected routing data
- Optional offline vector map packages from a provider permitting offline distribution
- Cloudflare Worker/D1 for explicitly opt-in shared driver sessions, upload permissions and privacy controls
- More robust continuous GPS through a companion native application if background capture becomes essential

See `changelog.md`, `learnings.md` and `conversation-preferences.md` for project notes.
