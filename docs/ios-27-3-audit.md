# iOS / Safari 27.3 audit (2026-12-10)

Status of the target: **Safari 27.3 is still beta** — Apple's [release notes](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes) read "27.3 beta (20626.1.29)", dated 2026-12-07. Release candidates were seeded to developers the same day (news headlines on [MacRumors](https://macrumors.com/2026/11/03/ios-27-3-safari); not confirmed by an Apple page we read). No public release was confirmed. Re-run this audit against the final notes before calling anything verified for 27.3.

## What changes for web developers on iPhone, and what the simulator does

| Safari 27.3 item (source) | Simulator | Where |
|---|---|---|
| Adaptive Dark Mode for bright pages without native dark mode (Apple notes) | **Reported, not rendered.** Web App Check says whether the page opts out, has its own dark theme, or may be darkened. | `src/utils/ios27-3-checks.util.ts` |
| Opt-out: `color-scheme: only light` (Apple notes) | **Detected** from computed `<html>` `color-scheme` and `<meta name="color-scheme">`. | same |
| `interactive-widget` viewport key: `resizes-visual` / `resizes-content` / `overlays-content` (Apple notes) | **Detected and explained.** The keyboard emulation implements only the default `resizes-visual` (layout viewport fixed, `visualViewport` shrinks). The other two are flagged "verify on a device or in Xcode". | same; keyboard in `src/services/emulation.ts` |
| Vertical Tabs on iPhone (Apple: "maximizes webpage content") | **Not emulated.** Apple's page gives no iPhone geometry; MacRumors describes a left-side tab bar with icons but not the address bar position or the visible page area. Inventing it would change `innerHeight`/safe-area numbers developers rely on. Safari bar geometry stays the compact bar. | — |
| Home Screen web apps: less pronounced blur at the top (Apple notes, resolved) | Not reproduced; the status-bar treatment stays the existing estimate. | — |
| User agent | **No change found** in the 27.3 notes; the OS token stays frozen at `18_6` (Safari 26 behaviour), `Version/` tracks 27.3. | `src/services/emulation.ts` |
| Safe areas / dynamic toolbar | **No change found** in the 27.3 notes. A developer-forum report describes WKWebView losing left/right safe-area margins on physical iOS 27.2 devices (not reproduced in the Simulator, no Apple reply seen) — not modelled. | — |

## Limits that still apply

- The Adaptive Dark Mode check only scans stylesheets the page lets us read (same-origin or CORS-enabled) and top-level media rules; a rule inside `@supports` or a cross-origin sheet is not seen, so "may darken" can be a false alarm.
- Chromium is not WebKit: the simulator cannot show how Adaptive Dark Mode, Vertical Tabs or the `interactive-widget` modes render. Use the tray's **Open URL in Xcode iOS Simulator** for WebKit-exact checks.
- Safari 27.1 added Device Posture and Viewport Segments APIs *behind a feature flag*; Chromium in Electron exposes its own versions. A page that feature-detects them may behave differently here than in Safari. Not changed.
- Home Screen / launch / fold visuals remain the estimates listed in [ios-home-screen-spec.md](ios-home-screen-spec.md).
