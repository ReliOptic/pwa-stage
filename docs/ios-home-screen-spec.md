# Home Screen install reference audit (2026-11-17)

## Confirmed behaviour and implementation spec

- [Apple's iPhone guide](https://support.apple.com/guide/iphone/iphea86e5236/ios): compact Safari uses More → Share → Add to Home Screen; top/bottom layouts expose Share directly. The confirmation contains site identity, editable name and Open as Web App. Add creates a Home Screen icon; launching it behaves as an app and supports quitting and notifications.
- [WebKit Safari 26 announcement](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/): Open as Web App defaults ON for every website, independently of manifest configuration. Users can explicitly disable it. Preserve manifest/icon identity and status-bar geometry; remove the current display:browser opt-out. The published illustration is a 26 reference, not proof of 27.3 pixel geometry.
- [Google Chrome iOS help](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DiOS&hl=en): Share on the right of the address bar → Add to Home Screen → confirm/edit details → Add. Available web apps launch as apps; other shortcuts open the default browser, not necessarily Chrome. The simulator has no default-browser setting, so its existing Safari bookmark fallback remains an approximation. Google's help does not establish Chrome's exact 27.3 toggle defaults for non-app sites.
- [WebKit 16.4](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/): third-party browsers gained Add to Home Screen support. Implement Chrome's missing Share entry using the shared system confirmation. Use the Safari default in that shared confirmation as an explicit inference, not a verified Chrome 27.3 measurement.
- [Apple release notes](https://developer.apple.com/documentation/safari-release-notes/): 27.3 is still beta as of 2026-12-10 (build 20626.1.29, notes dated December 7, 2026; first beta November 3). Do not present a final 27.3 UI as verified. See [ios-27-3-audit.md](ios-27-3-audit.md) for what 27.3 changes for developers and what the simulator does about it.
- [Apple Duo product page](https://www.apple.com/iphone-duo/) describes seamless display/orientation transitions and Split View. Preserve one live guest, document state and existing rail clearance through folding. Device changes must not launch the page from Home. The precise 84pt rail metric and web-app-specific fold lifecycle were not confirmed by these sources.

## Unconfirmed visual and runtime details

Exact 27.3 sheet geometry, per-device grid/icon dimensions and superellipse, label metrics, dock/search geometry, wallpaper variants, Liquid Glass parameters, widget positions, Duo cover/inner icon rearrangement, launch zoom timing, splash colour/icon/startup-image precedence, external-link presentation and app-switcher cards have not been established from a version-identifiable reference. Existing visual values remain estimates; the current original artwork is a fallback, not Apple's Home Screen. Do not replace it with invented measurements labelled as verified. Existing 320/420/650ms transitions and generated splash are simulator approximations. System gestures, full app switching and independent browser/app storage are not implemented by this one-guest simulator.

## Asset decision (blocks official artwork mode)

[Apple Design Resources](https://developer.apple.com/design/resources/) offers an iOS 27 kit, but its [licence, §2B](https://developer.apple.com/support/downloads/terms/apple-design-resources/Apple-Design-Resources-License-20230621-English.pdf) says: “You may not embed the Apple Design Resources in any software programs or other products.” §2A limits use to mock-ups for Apple-only software; §2C restricts extraction/repackaging. Downloading privately rather than committing does not resolve the runtime-embedding restriction. Do not fetch or embed that kit.

Apple product images/film are reference candidates at https://www.apple.com/iphone-duo/ and https://www.apple.com/iphone-18/; [website terms](https://www.apple.com/legal/internet-services/terms/site.html) do not supply a licence to extract their artwork for this app. [Trademark guidelines](https://www.apple.com/legal/intellectual-property/guidelinesfor3rdparties.html) restrict Apple-owned icons absent express permission. SF Symbols are not Home Screen application artwork; no approved wallpaper download with suitable runtime terms was established. No assets approved, fetched or embedded; no bypass of licence/sign-in restrictions. An assets:fetch command pretending to provide an approved pack would be misleading. Official runtime assets and reference comparison completeness remain blocked pending appropriate permission and version-identifiable references.

## Verification plan

Run typecheck, unit tests and build. Drive actual Electron with fresh HOME, local test website and capturePage. Exercise Safari and Chrome installs, toggle-off bookmark, standard Home/launch, Duo cover/inner Home and running-page folding; assert one guest and retained page token. Capture fallback output explicitly; do not label it a visual match to 27.3.

## Additional runtime references

[Google's web.dev manifest documentation](https://web.dev/learn/pwa/web-app-manifest) distinguishes Android's generated icon/background splash from Safari, which does not generate it from the manifest. Remove that generated icon/colour splash; retain an explicitly estimated blank white placeholder. Apple startup images and warm-launch snapshots remain unsupported. [Apple WWDC23](https://developer.apple.com/videos/play/wwdc2023/10120/?time=683) demonstrates out-of-scope links opening in Safari View Controller. This simulator still navigates its one guest in place; implementing a real separate controller and return stack remains incomplete. [Hands-on Safari 26 coverage](https://www.tomsguide.com/phones/iphones/ios-26-safari-lets-you-pick-your-own-tab-design-heres-how-to-do-it) reports web apps in App Switcher; it is not a 27.3 visual reference.

Sheet implementation uses the [official Safari 26 screenshot](https://webkit.org/wp-content/uploads/Add-to-Home-Screen-light-NEW.png) as a structural reference: tall rounded sheet, circular close, blue Add capsule, full URL beneath the name, separate toggle row. CSS dimensions are estimates. The illustrated software keyboard is not reproduced for the shell name field. The PNG is scratch-only comparison material, never a runtime asset or repository file.

## Duo film inspection

The prior task's locally available Apple product film was inspected at 76.8s (opening), from [Apple's official film playlist](https://www.apple.com/105/media/us/iphone-duo/2026/9305e4b9-72d9-4c05-9381-b572adadd5e5/films/product/iphone-duo-product-tpl-us-2026_16x9.m3u8). It shows a right-side four-column icon area below Weather/Find My widgets, extra widgets on the left and a vertical dock in the right system rail; page dots sit below the icon grid and search sits at the rail bottom. Wallpaper is photographic. This contradicts the fallback's full-width horizontal bottom dock, gradient wallpaper and single date widget. Film perspective/motion does not establish logical-point sizes, corner curves or a 27.3 build number. No film artwork was extracted into the app. A faithful Home Screen replacement remains blocked on permitted runtime artwork and precise layout calibration; the current fallback is explicitly retained.

## Original-artwork Home layout implementation (2026-11-17)

The [measurement ledger](ios-home-layout-measurements.md) supersedes the earlier
claim that permitted runtime artwork blocks geometry work. Standard and Duo
cover/inner layouts now use normalized public references and entirely original
Home artwork. It records raw coordinates, sources, confidence, all viewport
classes, and the still-unverified 27.3 motion/per-device details.
