# Agent CLI — one-command device screenshot

`npm run shot` boots the real simulator without taking focus, loads a URL on a chosen device, waits for a painted frame, writes a PNG with `webContents.capturePage()` and exits. It behaves the same on macOS, Windows and Linux. On Linux it starts its own Xvfb, so it works in a cloud session with no display.

Build once per checkout: `npm ci && npm run build`.

```bash
npm run shot --silent -- --url https://staging.tiffin.club --device iphone-17-pro --out ./shots/home.png
```

| Option | Meaning |
|---|---|
| `--url <URL>` | Page to capture. Also accepted as the single positional argument. `:5173/path` means `http://localhost:5173/path`. |
| `--device <id>` | Preset id, default `iphone-17-pro`. `--list-devices` prints them (`iphone-duo-unfolded`, `iphone-duo-folded`, …). |
| `--browser safari\|chrome\|webapp` | Shell around the page. `webapp` is the installed Home Screen app. Default `safari`. |
| `--orientation portrait\|landscape` | Default `portrait`. |
| `--dpr 1-3` | Output density, default `2`. |
| `--wait-ms N` | Extra settle time after the page paints, default `500`. |
| `--timeout-ms N` | Limit for the whole run, default `60000`. |
| `--out file.png` | Relative paths resolve against the directory you typed them in. Default `$PWA_STAGE_SHOT_DIR` or the system temp directory. |
| `--no-fence` | Skip the paint check (below). |

Environment defaults: `PWA_STAGE_SHOT_DEVICE`, `_BROWSER`, `_ORIENTATION`, `_DPR`, `_WAIT_MS`, `_TIMEOUT_MS`, `_DIR`. Flags win over the environment.

## Output contract

stdout carries exactly one JSON line; stderr carries JSON log lines (Electron's own output is forwarded there too). Use `--silent` with `npm run` so npm prints nothing on stdout.

```json
{"ok":true,"path":"/abs/home.png","device":"iphone-17-pro","browser":"safari","url":"https://staging.tiffin.club/","w":892,"h":1908,"dpr":2,"status":200,"settled":true,"elapsedMs":5799}
```

`status` is the main document's HTTP status. The tool captures a 404 page as a normal screenshot, so check it. `settled` is false when the page kept animating and two consecutive frames never matched. `w`×`h` are output pixels and include the device frame and the collapsed toolbar.

A failure is `{"ok":false,"code":"…","exitCode":N,"message":"…","recovery":"…"}` with the same exit code as the process.

| Code | Exit | Meaning |
|---|---|---|
| `BAD_ARGS` | 2 | Invalid option, unknown device, non-HTTP(S) URL. |
| `URL_UNREACHABLE` | 3 | Connection refused, DNS failure, load never finished. |
| `PAINT_TIMEOUT` | 4 | No fresh frame reached the compositor. |
| `NO_DISPLAY` | 5 | Linux with neither `xvfb-run` nor `DISPLAY`. |
| `BUILD_MISSING` | 6 | Run `npm run build`. |
| `LAUNCH_FAILED` | 7 | Electron exited early. The message ends with its stderr tail. |
| `WRITE_FAILED` | 8 | `--out` is not writable. |
| `TIMEOUT` | 9 | The whole run exceeded `--timeout-ms`. |
| `INTERNAL` | 1 | Unexpected error. |

## How it works

- `scripts/shot.cjs` → `src/cli/shot-launcher.ts` validates arguments, picks the display, and runs Electron with an isolated `userData` directory that it deletes afterwards. On Linux it wraps Electron in `xvfb-run -a -s "-screen 0 1920x1200x24"`. `--no-sandbox` is added only by this launcher, and only for root on Linux (or `PWA_STAGE_SHOT_NO_SANDBOX=1`). It is never a product flag.
- `src/shot.ts` requires the normal app entry (`src/index.ts`) with `SIMULATOR_ALWAYS_ON_TOP=false`, so the window uses `showInactive()`. It then applies the device, browser and URL through the same state bridge the tests use.
- Paint fence: a transient fixed green layer is added to the guest, the run waits until it appears in `capturePage()`, removes it, and waits until it is gone. This proves guest frames reach the compositor, the same round trip as `test:visual`. The layer is removed before the final capture. Use `--no-fence` if a page must not receive even a transient element.
- Reuse: `npm run pwa:check` remains the installation check. `shot` is only the screenshot path.

## From a Claude Code session (local or cloud)

1. Make sure the page under test is reachable from the machine that runs the command. A loopback URL only works when the dev server runs in the same container or machine.
2. Write the PNG somewhere the app can open. In a cloud session that is the working directory or the scratchpad, not `/tmp`.
3. Run the command and read the single JSON line. On `ok:false`, follow `recovery`.
4. Deliver the file with `SendUserFile`:

```bash
npm --prefix /path/to/pwa-stage run shot --silent -- --url https://staging.tiffin.club --out "$PWD/shots/staging.png"
```

```
SendUserFile({ files: ["<path from the JSON line>"], display: "render", status: "normal", caption: "iPhone 17 Pro · Safari · staging" })
```

## Verification limits

Verified on Linux (Xvfb + SwiftShader) only. macOS and Windows use the host display and `showInactive()`, but were not run. Chromium is not WebKit, so layout can differ from real iOS Safari. Use the Xcode hand-off for the final pixel check.
