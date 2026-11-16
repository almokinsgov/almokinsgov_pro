# Conversation Preferences

**Current Version:** 0.1.2  
**Last Updated:** 2026-11-16 14:50:04 NZDT (Pacific/Auckland)

## 2026-11-16 | Track Performance Analytics

- Provide functioning statistics over time and for historical tracks, including acceleration, deceleration, velocity and additional useful measures.
- Maintain time- and distance-based views and support comparison with other drivers from imported tracks.
- Retain the single-directory distribution and offline-first PWA with source-level testability.
- Label speed and acceleration data quality honestly, including missing timestamps, mobile GPS limitations and sensor versus derived estimates.

## 2026-11-16 | Single Directory Request

- Provide a genuinely single-folder release with all PWA assets, icons and testing files at the same directory level when the user requests a single dir.
- Ensure the downloadable ZIP contains one root application folder and no nested subfolders.


## 2026-11-16 | Initial Project

- Prefer a functional local-first deliverable rather than only a specification when building software.
- Use a versioned release folder and downloadable ZIP. Keep earlier releases available for restoration.
- Provide simple Windows scripts for launching the app without typing terminal commands.
- Prefer lightweight web stacks with minimal dependencies. Future backend options may use Bun, Hono, Vite, React and Cloudflare Workers as appropriate.
- Build with privacy-preserving, user-controlled location data and consider offline capability.
- Maintain `changelog.md`, `learnings.md` and `conversation-preferences.md` at the end of each project turn. Put the current version and last-updated timestamp at the top and newest release first in the changelog.
- Use title case for headings. Avoid em dashes and en dashes. Do not insert unnecessary commas around "and".
- Include practical tests and state clearly what has not been verified.
