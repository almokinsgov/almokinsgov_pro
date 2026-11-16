# Learnings

**Current Version:** 0.1.1  
**Last Updated:** 2026-11-16 13:56:11 NZDT (Pacific/Auckland)

## 2026-11-16 | Single Directory Packaging

- Flattening a web project requires updating every reference path across HTML, manifest, service worker and test fixtures, not just moving files.
- Keep a static path validation to prevent future releases from referencing a removed nested directory.
- Preserve earlier versioned releases and bump the service worker cache name when changing asset paths.


## 2026-11-16 | Initial PWA Build

- Use a dependency-free static app where installation friction or limited development-network access would otherwise delay delivery. Version and package everything together.
- Respect mapping provider policies. OpenStreetMap tiles may be requested for the viewed map but cannot be bulk-prefetched for an offline area. Offline recording and offline basemaps must be treated as separate capabilities.
- Record pauses as explicit segment breaks rather than drawing false movement or adding the distance between pre-pause and post-pause locations.
- Always distinguish user-recorded GPS altitude from sampled terrain DEM altitude. A 90 m terrain raster cannot provide precise road-grade or bridge elevation.
- Preserve GPX track segments and GeoJSON MultiLineString boundaries during import and export for reproducible distance metrics.
- When browsers or test environments block local navigation, verify pure calculations, script syntax, referenced DOM IDs and static HTTP responses independently. Keep the integration smoke test for local execution rather than implying it passed.
- Keep imported track data device-local by default. If a shared-driver backend is added, require explicit consent, access controls and appropriate deletion support.
- Review GPS data persistence as a separate reliability problem. Use incremental IndexedDB draft checkpoints, recovery and deliberate backup export.
- Avoid spreading large arrays into Math.min/Math.max to prevent stack errors when processing hundreds of thousands of points.

## Next Implementation Improvements

- Add a proper browser-level integration test in an unrestricted browser environment.
- Validate device recording on Android and iOS with screen lock, loss of connection and low-power settings.
- Improve moving-time precision, vertical smoothing, sampling by distance and multi-touch pinch interactions.
- Add precise segment gates and optional full-resolution native background tracking in a later release.
