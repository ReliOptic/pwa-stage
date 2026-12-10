# Fidelity ledger

What this simulator claims about an iPhone, how sure we are, and how to check each claim against Xcode's iOS
Simulator. It is a **draft you can audit**, not a replacement for Xcode: anything going to the App Store or into a
native app is confirmed in Xcode, and this document says where to look.

Last full review: 2026-12-10 · target: iOS 27.3 (Safari 27.3 still beta) · Xcode 27.1 (27A9275) on the reviewing Mac.
Older, narrower audit notes: [ios-27-3-audit.md](ios-27-3-audit.md).

## 1. Evidence grades

| Grade | Meaning | Trust |
|---|---|---|
| **A** | Read from Xcode itself on a Mac (device-type profile, DeviceKit artwork) and pinned by a test | Same source Xcode uses. Re-read on every Xcode release. |
| **B** | Taken from WebKit source, a WebKit bug with a device measurement, or Apple documentation | Exact for what the source says; check the date. |
| **C** | Calibrated from **one** real device or screenshot | Right for that device and page only. |
| **D** | Estimated or extrapolated; no primary source | Plausible. Close it with the Xcode check in section 3. |
| **E** | Not modelled, or not knowable without Apple's closed code | Do not rely on it. |

A claim never carries a higher grade than its weakest input. If a value changes, its grade is re-earned.

## 2. Ledger

`Guard` is the test or script that fails when the claim drifts (every path is checked to exist by
`tests/unit/fidelity-ledger.test.ts`). `Check in Xcode` is how to confirm it on Xcode's iOS Simulator.

| Area | Claim | Grade | Source | Check in Xcode | Guard |
|---|---|---|---|---|---|
| Screen | Logical size and scale of 13 presets | A | `capabilities.plist` in `/Library/Developer/CoreSimulator/Profiles/DeviceTypes` | Probe `screen`, `devicePixelRatio` | `tests/unit/xcode-device-profiles.test.ts` |
| Screen | Display corner radius (62 on 17/18 Pro, 55 on 16) | A | `DeviceCornerRadius` | Screenshot corner overlay | `tests/unit/xcode-device-profiles.test.ts` |
| Screen | Dynamic Island present or not | A | `DeviceSupportsDynamicIsland` | Screenshot | `tests/unit/xcode-device-profiles.test.ts` |
| Frame | Body edge to display = 15pt on every slab; outer radius follows the artwork | A | Apple DeviceKit chrome phone11/12, measured from the PDFs and bundled PNGs | Screenshot against Simulator's own bezel | `tests/unit/xcode-device-profiles.test.ts` |
| Frame | iPhone Air body proportions | D | Xcode ships no Air artwork; phone12 is Apple's placeholder | none (no Apple reference exists) | none |
| Island | Size and top offset per model | C | Apple product images; HIG Live Activity sizes for the states | Overlay the island on Simulator's screenshot | `tests/unit/island-activity.test.ts` |
| Island | Compact/expanded Live Activity sizes (393/430 classes) | B | HIG Live Activities > Specifications; interpolation between classes is D | Run a Live Activity in a native app | `tests/unit/island-activity.test.ts` |
| Island | **Hard stop**: layout never starts under the island in any shell or status bar style | A/B | derived from the numbers above | Probe `env.top` is at least the island bottom | `tests/unit/island-hard-stop.test.ts` |
| Island | The page is **actually told** the safe area: read back after every emulation, re-sent once, logged as `safe_area_mismatch` | B | CDP `Emulation.setSafeAreaInsetsOverride` read back | n/a (simulator internal) | `tests/unit/safe-area-guard.test.ts` |
| Island | Installation check separates a simulator fault from a page that ignores its inset | B | probe in `src/services/layout-probe.ts` | n/a | `tests/unit/layout-probe-island.test.ts`, `tests/electron/island-probe.cjs` |
| Safe area | Portrait top 47 / 59 / 62, bottom 34, landscape sides | C (62 on 17 Pro) / D (others) | Apple's published UIKit values; the 17 Pro tint zone measured 62pt on a real screenshot | Probe `env` in a Home Screen app (`standalone-translucent`) | `tests/electron/fidelity.cjs` |
| Safe area | Safari 26 gives the page `env()` = 0 top and bottom even with `viewport-fit=cover` | B | WebKit bug 306465 | Probe in Safari: `env` all 0 | `tests/electron/fidelity.cjs` |
| Safe area | Home Screen app: `black-translucent` page draws under the bar (`env` = device inset); `default`/`black` starts below an opaque bar (`env.top` 0, height reduced by the inset) | B | Apple web app meta tags; WebKit | Probe with `?statusbar=default` and without, installed to the Home Screen | `tests/electron/fidelity.cjs` |
| Viewport | Safari bars-expanded `innerHeight` = 695 on 393x852 | B | WebKit bug 306465 comment 5, a device measurement | Probe in Safari on iPhone 16 | `tests/unit/device-catalog.test.ts` |
| Viewport | Safari `innerHeight` on every other model (e.g. 714 on 17 Pro) | D | same rule extrapolated; only 393x852 is measured | Probe in Safari on each model | `tests/electron/fidelity.cjs` |
| Viewport | Collapsed bar, landscape bars, Vertical Tabs | E | no primary source found | Probe while scrolling in Safari | none |
| Viewport | `svh` vs `lvh` split; `interactive-widget` modes other than default | E | WebKit defines them; the simulator moves all units together | Probe `units` | none |
| Viewport | Keyboard height (336 / 346 / 209 landscape) | D | approximation of UIKit's frame | Measure `visualViewport` with the keyboard up | `tests/unit/emulation.test.ts` |
| Status bar area | Tint comes from a fixed/sticky top container's colour, else the page background; conflicting colours or `backdrop-filter` give none | B | WebKit `fixedContainerEdges` and color extension code (main, 2026-12-09) | Page with a fixed coloured header | `tests/unit/top-edge-tint.test.ts` |
| Status bar area | The soft blur exists only with content under the top inset and no colour extension replacing it (translucent Home Screen app always; Safari only once scrolled) | B | WebKit `_shouldHideTopScrollPocket`; Apple's scroll edge effect description | Scroll a plain page in Safari; open a translucent app | `tests/electron/top-edge.cjs` |
| Status bar area | Blur size 38pt, radius 2.5px, tint melt 15-20pt | C | one real iPhone 17 screenshot of Tiffin | Compare Simulator screenshot of the same page | `tests/electron/top-edge.cjs` |
| Status bar | Time 17pt semibold at 47.7pt from the left; signal bars 19.3x13pt, Wi-Fi, battery 24.5x13pt, 7pt apart, ending 35pt from the right (island phones) | C | one real iPhone 17 Pro screenshot (3x), measured pixel by pixel | Overlay Simulator's status bar | `tests/unit/status-bar-calibration.test.ts` |
| Status bar | Battery percentage inside the battery, "5G"/"LTE" label, location/bookmark glyph next to the time | E | seen in the screenshot, not modelled | Compare Simulator's status bar | none |
| User agent | OS token frozen at `18_6`, `Version/` tracks Safari | B | Safari 26/27.3 notes | Probe `userAgent` | `tests/unit/emulation.test.ts` |
| Layout engine | Chromium renders the page, not WebKit | E | Electron | `npm run pwa:webkit` runs real WebKit for static checks; Xcode for pixels | `tests/webkit-check.cjs` |

## 3. Cross-checking against Xcode

The simulator's claims are recorded as JSON in `docs/fidelity/baseline/<device>--<shell>.json`, produced by loading
[`docs/fidelity/probe.html`](fidelity/probe.html). The same page loaded in Xcode's iOS Simulator produces the same
fields; `scripts/fidelity-diff.cjs` compares them. The probe reads every number from the page (`env()`, `100svh`,
`innerHeight`, `visualViewport`, `devicePixelRatio`, user agent, status bar style); nothing is typed in.

**Prerequisite on this Mac:** Xcode 27.1 is installed but `xcrun simctl list runtimes` is empty, so no iOS runtime exists
to boot. Install one first (several GB, the owner's decision):

```bash
xcodebuild -downloadPlatform iOS
xcrun simctl list runtimes
```

**Safari, one device**

```bash
xcrun simctl create fidelity-17pro com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro <runtime-id>
xcrun simctl boot fidelity-17pro && open -a Simulator
node scripts/fidelity-collect.cjs --out /tmp/xcode-17pro-safari.json &
xcrun simctl openurl fidelity-17pro "http://localhost:8765/probe.html?post"
node scripts/fidelity-diff.cjs /tmp/xcode-17pro-safari.json docs/fidelity/baseline/iphone-17-pro--safari.json
xcrun simctl io fidelity-17pro screenshot /tmp/xcode-17pro.png
```

**Home Screen app** (Xcode cannot install one from the command line): in Simulator's Safari open the same URL,
Share > Add to Home Screen, launch it from the Home Screen; the page posts its reading when it starts. Do it once with
`?post` and once with `?post&statusbar=default`, and compare with `iphone-17-pro--standalone-translucent.json` and
`--standalone-default.json`.

`fidelity-diff` exits 0 when every layout fact matches (`env`, `inner`, `client`, `screen`, DPR, the three viewport
height units) and fails otherwise, naming the field. A difference is a finding: fix the simulator, or lower the claim's
grade in the ledger, and record the Xcode reading as the new evidence.

**Pixels** (frame, island, status bar, blur) cannot be diffed as numbers. Capture both with `simctl io ... screenshot`
and this app's screenshot, scale to the same width, and compare by eye or an image diff. Record the result in the
ledger row, not in chat.

**Regression guard, no Xcode needed:** `npm run fidelity:check` re-measures 7 devices in 3 shells and fails when any
reading differs from the committed baseline. It is part of `npm run test:electron`. Regenerate the baseline with
`npm run fidelity:baseline` only after a ledger-backed change, and review the diff.

## 4. For native apps and App Store work

This tool covers **web content on iPhone**: Safari and Home Screen web apps. For a native app:

- Use it for a first look at layout, safe areas and the island's keep-out zone; it is the draft.
- Confirm in Xcode: `WKWebView` inside a native app (its insets follow `contentInsetAdjustmentBehavior`, not Safari's
  rules), UIKit status bars and navigation bars, Live Activities, the real Liquid Glass materials.
- Store screenshots are taken from Xcode's Simulator or a device (`xcrun simctl io ... screenshot`); this tool's frame is
  an Apple artwork approximation and its capture is not a submission asset. Pixel size is the logical size times the
  scale in the ledger (for example 402x874 at 3x is 1206x2622).
- Anything graded D or E above must be re-checked in Xcode before it is relied on.

## 5. Rules for iOS updates (27.4 and later)

Applies to every new iOS, Safari or Xcode release, and to a beta that changes Safari or UIKit behaviour.

1. **Trigger.** A new Xcode, an iOS point release, a Safari release note, or a WebKit commit touching viewport,
   safe areas, scroll edge effects or color extension. One update, one branch, one PR.
2. **Sources, in order of trust.** (1) Xcode on a Mac: re-run `python3 scripts/snapshot-xcode-profiles.py`, re-measure the
   DeviceKit chrome (`/Library/Developer/DeviceKit/Chrome`), run the Xcode probe. (2) WebKit source and bug tracker.
   (3) Apple release notes, HIG and its changelog. (4) A real-device screenshot, labelled C. (5) Press and forums:
   leads only, never a value.
3. **Investigation scope** (every release, not only when something looks wrong): device list and sizes; corner radii;
   island geometry; safe areas; Safari bar heights; Home Screen app behaviour; status bar area (tint rules, blur
   conditions); `viewport-fit`, `svh/lvh/dvh`, `interactive-widget`; user agent; keyboard; new Safari features that
   need a page-side check (`pwa:check` rules).
4. **Application scope.** A finding changes only what its ledger row names: presets (`src/config`), geometry
   (`src/utils`), emulation (`src/services`), the overlay (`src/renderer`), and always the ledger, the baseline
   and a guard. No opportunistic changes.
5. **Labelling.** Each new value gets a grade and source in the ledger in the same PR. Do not write a number the
   evidence does not give; write E and say what is missing.
6. **Done when:** unit tests, `npm run fidelity:check` and `npm run test:electron` pass; the Xcode probe diff has been
   run for at least the 17 Pro class (Safari and Home Screen app), or the PR says it was not; the "Last full review" line
   at the top of this file is updated.
7. **Never:** change a value to match one screenshot of one page without labelling it C; mark A without a test; remove a
   guard to make a change pass.

## 6. Open items, most valuable first

1. Install an iOS runtime and run the section 3 probe for the 16, 17 Pro, SE and 17 Pro Max classes; it turns the D rows
   above into A/B or corrections.
2. Status bar: the sizes and edge offsets are calibrated on a 17 Pro (C); the battery percentage, carrier label and the glyph next to the time are not drawn, and the other models reuse the 17 Pro numbers.
3. Safari bar heights other than 393x852, and the collapsed/landscape bars.
4. `viewport-fit`-aware left/right insets in Safari; `svh`/`lvh`.
5. Apple artwork is bundled in this repository while `AGENTS.md` says not to publish it, and the repository is public:
   decide whether to keep the artwork out of the public tree.
