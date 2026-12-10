# Using pwa-stage from another project (agents)

One command checks a page on every simulated iPhone screen class, light and dark, and tells you whether it passed:

```sh
<pwa-stage>/scripts/iphone-check.sh <url> [--device <ids|all>] [--appearance light|dark]
<pwa-stage>/scripts/iphone-check.sh --selftest      # is it this machine or the page?
```

- Last line `IPHONE-CHECK: PASS` or `FAIL`; the PNGs it lists are in `./.shots/iphone-check/` of the directory you called it from (`PWA_STAGE_SHOTS_DIR` moves the parent; add `.shots/` to that project's `.gitignore`). Open them before you report, as "simulated iPhone classes".
- Exit 0 passed, 1 a page check failed, 2 usage, 3 pwa-stage not usable here (the message names the fix).
- It is Chromium emulating iPhones, not WebKit, and has never been diffed against Xcode: read `docs/FIDELITY.md` for what to trust.
- `PWA_STAGE_DIR` points at a checkout when the script is copied elsewhere. macOS and Linux (bash); on Windows call `npm run pwa:check` directly.

## Tell the agent

Put this where the agent reads its instructions (`AGENTS.md`, `CLAUDE.md`, an Antigravity skill at `~/.gemini/config/skills/iphone-check/SKILL.md`, a SessionStart hook that prints it to stdout):

> To check anything the owner sees on an iPhone, run `<pwa-stage>/scripts/iphone-check.sh <url>`, open the PNGs it lists, and report with them. If it cannot run, run it with `--selftest`.

## No Node or Electron on your machine: ask GitHub to run it

`.github/workflows/iphone-check.yml` runs the same check on a GitHub runner and returns the screens:

```sh
gh workflow run iphone-check.yml --repo ReliOptic/pwa-stage -f url=https://example.com [-f device=all] [-f appearance=both|light|dark]
gh run list --workflow iphone-check.yml --repo ReliOptic/pwa-stage --limit 1       # the run id
gh run watch <run-id> --repo ReliOptic/pwa-stage
gh run download <run-id> --repo ReliOptic/pwa-stage -n iphone-check               # the PNGs and check.log
```

- **This repository is public.** The run, its log and the artifact (kept 2 days) are readable by anyone. Use it only for pages that may be public. The runner has no sign-in: a page behind a login shows its login screen, and `localhost` is not reachable.
- Starting a workflow needs write access to this repository. Give an agent a fine-grained token limited to this repository with only the Actions permission, never a general token.
- The run summary shows the PASS/FAIL lines; the job fails when `iphone-check.sh` fails, like the local command.

## A fresh Linux machine or cloud environment

Setup script (a cloud "Setup script" field, or once by hand). Electron needs these libraries; CJK fonts keep Korean, Japanese and Chinese text from rendering as boxes. The checkout is built once; the script then needs no display (pwa:check selects a headless one).

```bash
set -u
apt-get update -q || true
apt-get install -y -q --no-install-recommends xvfb xauth libgtk-3-0 libnss3 libgbm1 libxss1 libxtst6 \
  libatk-bridge2.0-0 libdrm2 libxkbcommon0 fonts-noto-cjk || true
apt-get install -y -q --no-install-recommends libasound2t64 || apt-get install -y -q --no-install-recommends libasound2 || true
d="${PWA_STAGE_DIR:-/opt/pwa-stage}"
[ -d "$d/.git" ] || git clone --depth 1 https://github.com/ReliOptic/pwa-stage.git "$d"
(cd "$d" && npm ci --no-audit --no-fund && npm run build) || echo "WARN: pwa-stage build failed"
```

If the environment already mounts this repository as a resource, set `PWA_STAGE_DIR` to that path instead of cloning. Run `--selftest` afterwards.
