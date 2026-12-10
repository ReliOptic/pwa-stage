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

## Fidelity audit (no physical phone needed)

Ground truth used, in order of trust: Xcode device-type profiles on a Mac (numbers only, snapshot in
`tests/fixtures/xcode-device-profiles.json`, regenerate with `scripts/snapshot-xcode-profiles.py`),
WebKit source / bugs, Apple HIG. Every row below says which one backs it.

### Fixed in this change
| Item | Before | After | Source |
|---|---|---|---|
| iPhone 18 Pro / Pro Max screen corner radius | 56 / 58 | 62 / 62 | Xcode `DeviceCornerRadius` |
| Safari bars-expanded layout height, 393×852 portrait | 721pt | 695pt (`innerHeight` = `100dvh`) | WebKit bug 306465, comment 5 (device measurement) |
| Dynamic Island states | static pill | idle → compact → expanded, HIG sizes, tap/toolbar | HIG Live Activities > Specifications |
| Safari status-bar area ("blur line") | flat colour from `theme-color`/body | fixed-container tint, else page-background fill + soft fog over the page top | WebKit `fixedContainerEdges`, `PageColorSampler`, `WKWebView.mm` |

Guarded by `tests/unit/xcode-device-profiles.test.ts` (12 presets vs Xcode) and `tests/electron/island.cjs`.

### Verified but NOT implemented (each is its own task)
- **`viewport-fit` in Safari.** WebKit: only `viewport-fit=cover` lets `env(safe-area-inset-left/right)` be non-zero;
  `auto`/`contain`/missing give 0 and the layout viewport is inset instead. The simulator reports the raw landscape
  insets to every Safari page. Needs the page's viewport meta fed back into emulation (`ViewportConfiguration.cpp`,
  layout tests `fast/viewport/ios/viewport-fit-*`).
- **`svh` vs `lvh`.** WebKit: svh = bars expanded, lvh = bars collapsed, dvh follows. The simulator resizes the guest,
  so all three move together. Chromium offers no separate override.
- **`interactive-widget`** (Safari 27.3). Only the default `resizes-visual` is emulated; `resizes-content` and
  `overlays-content` are not. The PWA check reports this.
- **Collapsed Safari bar height, landscape bar heights, Vertical Tabs geometry**: no primary source found.

### Not verifiable without a device or Apple's closed UIKit
Per-model status-bar geometry (time/indicator font size and offsets), per-model `safeAreaInsets` (47/59/62 top, 34/21
bottom), and the Dynamic Island silhouette (Xcode ships it as an empty vector). Xcode profiles, WebKit and HIG contain
no values for these. They stay as measured from Apple product images (`docs/dynamic-island.md`).

### Known upstream bugs a developer may hit (not simulator defects)
WebKit 300523 (viewport shifts up under the island after keyboard close; fixed in 26.1 per WebKit), 301108
(`viewport-fit=cover` regression in iOS 26, reported on the Duo outer display), Apple forums 853762 (27.1→27.2 lost
left/right safe area in a Cordova WKWebView, not reproducible in the simulator).

### Safari 26 status-bar area (what is verified, what is approximated)
Verified in WebKit main: the tint comes from a `position: fixed`/`sticky` container found by hit-testing the top-centre
point 4px down (≥ 90% of the viewport wide, > 10px tall, ≤ 1.05× viewport tall, visible); its `background-color` is used
(alpha ≥ 0.75 opaque, else composited over html/body); conflicting colours or a `backdrop-filter` give no colour so the
page background fills; with no container the system soft scroll pocket (blur) stays. `theme-color` is not read
(Bug 301756), so the Safari shell no longer uses it; Home Screen apps and Chrome still do. Colour changes cross-fade in
0.1s and are re-sampled after scroll/DOM/style changes.
Calibrated against a real iPhone 17 screenshot supplied by the owner (920px wide = 2.29 px/pt, not committed):
tinted zone to ~62pt (equals the top safe area), tint melts into the page over ~15–20pt, page text keeps a mild blur
(edge spread 3–6px ≈ 1–2.5pt versus 1–2px sharp) until ~100pt from the top. The simulator uses a 38pt fog below the
status area with a 2.5px blur. Single device, single page: treat as an estimate; blur radius/material remain closed UIKit.
 Not implemented: the pixel-strip
sampler for containers without `background-color`, the "spans with adjacent content" rule, status-bar foreground
choice beyond the existing luminance rule. Guarded by `tests/unit/top-edge-tint.test.ts` and `tests/electron/top-edge.cjs`.

### Why the status-bar blur exists, and why most apps do not get it
The blur is the system's soft scroll pocket (a UIKit scroll edge effect on the web view's top edge), not something Safari
adds to every page. Apple: the automatic style bridges scrolling content and fixed controls where pinned content
overlaps scrolling content. So it needs both:
1. **Page content beneath the top inset.** Home Screen apps with `black-translucent` + `viewport-fit=cover` always have
   it; Safari 26 does not paint under the status bar (WebKit bug 306465), so there it appears only once content has
   scrolled beneath. A Home Screen app with the default (opaque) status bar starts below it: no blur.
2. **No colour extension replacing it.** WebKit hides the pocket (`_shouldHideTopScrollPocket`) whenever it draws a
   solid extension for a `fixed`/`sticky` container at the top (≥ 90% wide, > 10px tall, visible, a usable
   `background-color`). An app that supplies one (e.g. a full-width fixed status strip with a real background colour)
   gets a flat colour instead of a blur. `background-color: inherit` from a transparent/image/video body is no colour,
   so the pocket stays — the typical cause of the fog on an otherwise well-built app.
Implemented as `contentUnderTopInset()` and `softPocketVisible()` in `src/utils/top-edge-tint.util.ts`, driven by the
guest sampler; covered by `tests/unit/top-edge-tint.test.ts` and the six-scenario `tests/electron/top-edge.cjs`.

### Device frame / bezel (measured against Apple's artwork, 2026-12-10)
Source: Xcode DeviceKit chrome (`/Library/Developer/DeviceKit/Chrome/phone11|phone12.devicechrome`) and the bundled
`public/assets/ios27/chrome-phone11.png` / `chrome-phone12.png` (same artwork). Verified by rendering and scanning pixels:
- Body edge to display edge is **15pt** on every side (metal rim ~6pt + black glass border ~9pt); Apple's composite PDF is
  436x908pt for a 402x874pt display, outer corner radius 80 (display 62 + 17).
- The simulator used **10pt** for iPhone 18 Pro / Pro Max / SE 4 and 14pt elsewhere (hand-picked, no source). With a 10pt
  inset the display covered the artwork's black border and its corners poked past the rim; the artwork was also squeezed
  (non-uniform scale).
- Fixed: one `ARTWORK_BEZEL_PT = 15` for all slab presets; pinned by `tests/unit/xcode-device-profiles.test.ts`.
- Still approximate: iPhone Air uses Apple's phone12 chrome in Xcode (no Air-specific artwork exists), so its body
  proportions are Apple's placeholder, not the real device; 14pt/older and Touch-ID models keep the phone11 skin
  stretched slightly (scale ~0.98); Duo is not an Apple device.
- Licensing note: these PNGs are Apple's artwork. The repo is now public while AGENTS.md says not to publish it.
