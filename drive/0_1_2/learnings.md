# Learnings

**Current Version:** 0.1.2  
**Last Updated:** 2026-11-16 14:50:04 NZDT (Pacific/Auckland)

## 2026-11-16 | Movement Analytics

- Never calculate acceleration across a pause, missing timestamp or a long GPS outage. Position discontinuities should also be treated as potential teleports.
- Prefer sensor-reported speed where available, then calculate fallback velocity using distance and time. Surface which source contributed, along with GPS quality and outlier counts.
- Over-aggressive median smoothing can remove legitimate speed peaks. Limit spike suppression to isolated large deviations and keep raw GPS evidence in the original track.
- GPS stop time is only *observed* where usable readings exist. Do not imply missing intervals were known to be moving or stopped.
- Canvas telemetry plots must avoid allocating new copies of entire recordings on every pointer movement. Canvas telemetry plots must downsample carefully to preserve peaks. Simple every-Nth-point sampling can miss braking events, but per-pixel extrema preserve them.
- UI test ports may conflict with a pre-existing local server. Use a separate configurable port and verify that the response contains the new release, not cached older assets.
- Browser automation restrictions are environment limitations, not evidence that UI integration works. Maintain tests for pure calculations and validate all new module paths under the app-shell cache.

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
