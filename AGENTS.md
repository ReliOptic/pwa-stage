# Agent guide — pwa-stage (iPhone PWA Simulator)

Electron 44 + React 18 + TypeScript + Vite + Three.js. A floating iPhone / iPhone Duo simulator
for PWA developers, for macOS and Windows. **Personal / internal tool — not for public distribution**
(owner decision 2026-11-17): realism comes first, so bundled hardware assets of unknown provenance
(Duo 3D model, device chrome) are used as-is. Do not publish the repo or installers. Read `README.md` (behaviour) and `HANDOFF.md` §0 (architecture,
status, references) before changing anything.

## Commands
- `npm run typecheck` · `npm test` (vitest) · `npm run build` — all must pass before handing work back.

## Verifying someone's PWA (agents)
- From any project, one command does all of the below (every class, light and dark, PASS/FAIL last line, a selftest): `scripts/iphone-check.sh <url>`. See `docs/AGENT-USE.md`; with no Node or Electron, the `iphone-check.yml` workflow runs it on GitHub (public pages only).
- Check a build yourself and hand the owner evidence, not a request to look on a phone:
  `npm run pwa:check --silent -- <url> --device all` (add `--appearance dark`), then open the printed `screens/*.png`
  and read the `fail` and `warn` lines. Exit 1 means a check failed. Report which screen classes you saw, as "simulated iPhone classes".
- For a second engine run `npm run pwa:webkit --silent -- <url> --device all` and open its `screens/*.png` too (WebKit on Linux: no install, no standalone, no safe areas).
- Ask the owner to look only for what this cannot show: real Safari/WebKit paint, touch feel, push, camera.

## Running the real app headless (needed for any visual check)
- `npm run build`, then drive Electron with Playwright's `_electron`:
  `NODE_PATH=$(npm root -g)`, executable `node_modules/electron/dist/electron`,
  args `['<repo>', '--no-sandbox', '--enable-unsafe-swiftshader']`,
  under `xvfb-run -a -s "-screen 0 1920x1200x24"`, with an isolated `app.setPath('userData', ...)` per run. Do not overwrite `HOME`.
- Alternatively, `npm run test:electron` uses `--ozone-platform=headless` when no display is available.
- `npm run test:visual` checks every slab preset in both orientations plus six Duo postures at 2× output density. Prefer Xvfb;
  it fences captures with a green→white guest paint round trip, including each mirrored leaf.
- Capture with `BrowserWindow.getAllWindows()[0].webContents.capturePage()` via `app.evaluate`.
  Playwright `page.screenshot()` shows stale/blank `<webview>` content — never judge from it.
- Selectors: toolbar starts collapsed → `button[title^="Show Toolbar"]` (label is ⌘B on macOS, Ctrl+B elsewhere);
  device `select[aria-label="Device Model"]` (`iphone-duo-folded` / `iphone-duo-unfolded`);
  URL `input[aria-label="Page URL"]`; browser picker `select[aria-label="Browser"]` (Safari / Chrome / Web App);
  Duo fold `.duo-fold-toggle` — Shift-click = 8× slow motion;
  hinge readout `.duo-current-angle`; slider is always visible; open `.duo-settings` for `select[aria-label="Preview posture"]`.
- Serve test pages from `127.0.0.1`. Product starts on Home with a blank browser tab; fixtures live under `tests/electron`.
- Software rendering (SwiftShader): judge geometry, blur and brightness, not frame rate.

## Invariants (do not break)
- Fidelity: `docs/FIDELITY.md` is the ledger of what the simulator claims about an iPhone, its evidence grade and its
  Xcode cross-check. A change to any device value, safe area, viewport, status bar or frame updates the ledger row, the
  guard and (if a delivered value changes) `docs/fidelity/baseline` in the same PR. `npm run fidelity:check` must pass.
  The Dynamic Island is a hard stop: no shell, status bar style or code path may let a page lay out under it.
- Security: do not weaken `src/services/security.ts`, the trusted-sender / payload validation in
  `src/index.ts`, `src/preload.ts`, or the CSP in `vite.config.ts`. Guests stay sandboxed, preload-free.
- iPhone Duo Span: exactly one live `<webview>` guest across folding — no reloads, page state kept.
  Split comparison uses exactly two persistent guests, one per URL.
  Never clip a guest to zero visible pixels (it stops producing frames and freezes its mirror).
- Resting postures (Book, Tabletop, Stand, free-stop slider) stay sharp and surface-mapped; the
  blurred anchored transition only runs while Fold / Unfold is animating.
- Emulation must not inject CSS that changes the page under test (layout, overflow, color-scheme).
- Bundled hardware assets (`public/duo-3d`, `public/assets/ios27`) are the realism baseline: never
  replace them with something that looks less real. Their provenance is tracked in `ASSETS.md`.
- No mock / sample content: no bundled demo pages, fake apps, fake widgets or placeholder data in the
  product. Test pages live outside the repo (scratch) or under `tests/`.
- Keep reference material (films, screenshots) outside the repo.
- Values that are estimates must be labelled as such in code/docs; do not present guesses as measurements.

## Working agreement
- Do not commit, push or rewrite history unless the task says so; leave changes in the working tree.
- Report: what changed and why, verification evidence (paths to captures), remaining uncertainty.
