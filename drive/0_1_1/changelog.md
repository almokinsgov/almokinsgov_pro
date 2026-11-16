# Changelog

**Current Version:** 0.1.1  
**Last Updated:** 2026-11-16 13:56:11 NZDT (Pacific/Auckland)

## Version 0.1.1 | 2026-11-16 13:56 NZDT

**Request:** Supply the existing RoadTrace PWA as a single-directory release rather than a project with `icons/` and `tests/` subfolders.

**Implemented:** Moved all PWA icon images and test scripts into the project root, updated HTML/PWA manifest/service worker/test paths and updated version labels, cache version, Windows server banner and exported format version. Preserved the existing GPS recorder, mapping, library, elevation and comparison features. Updated README for single-folder usage.

**Why:** Users can extract the ZIP and run the app without dealing with nested directories or broken relative file paths. Version 0.1.0 remains unchanged for restoration.

**Verification:** Flat asset checks, geographic unit tests, syntax and local HTTP checks executed for this release. Full real-device GPS testing remains outstanding.

## Version 0.1.0 | 2026-11-16 13:43 NZDT

**Request:** Create a local-first PWA for live driving, walking and trail GPS tracking with manually created tracks, time and distance metrics, maps, elevation and comparisons with other drivers.

**Implemented:**

- Created a standalone PWA with a responsive interface and local browser storage.
- Implemented high-accuracy GPS tracking, pause/resume, split markers, a wake-lock attempt, GPS accuracy filtering and periodic draft recovery points.
- Created dependency-free interactive map canvas layers using visible OpenStreetMap tiles and a map-only offline fallback.
- Added a map waypoint builder, point dragging, undo and route saving.
- Added recorded GPS elevation profiles and explicitly requested Open-Meteo terrain enrichment.
- Added GPX, GeoJSON and JSON backup import/export, track renaming, deletion and library search.
- Built comparison screens with map overlays, speed and duration metrics, route-overlap proximity scores and cumulative elapsed time charts.
- Added Windows and Unix launch scripts and an optional development smoke test.
- Added static-asset checks and five passing geographic calculation tests.

**Why:** Preserve device-first privacy, avoid framework installation and supply an independently runnable version that can evolve into a Cloudflare-based shared-driver application later.

**Verification:** `npm test` passed 5/5 tests, Node syntax validation passed, a static DOM reference validation passed and HTTP app shell and PWA MIME checks passed. Full browser automation could not run because this environment's Chromium blocks local-page navigation with `ERR_BLOCKED_BY_ADMINISTRATOR`. Real GPS hardware, mobile lock-screen behaviour and the live external tile/elevation services remain unverified.

**Known Limitations:** Mobile browser background GPS capture is not guaranteed. External map tiles are not included for offline use. Manual tracks are straight-line point connectors with no road snapping. Other-driver comparison currently uses imported recordings rather than a shared realtime backend. Not certified race timing equipment.
