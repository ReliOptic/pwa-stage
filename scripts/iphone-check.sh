#!/usr/bin/env bash
# The one command for "check it on the simulated iPhones", from any project: call it by its path.
#   <pwa-stage>/scripts/iphone-check.sh <url> [pwa:check options]   every iPhone screen class, light and dark
#   <pwa-stage>/scripts/iphone-check.sh --selftest                  prove this machine can do it, against a local page
# Screens go to ./.shots/iphone-check of the directory you call it from (PWA_STAGE_SHOTS_DIR overrides the parent).
# Last line: IPHONE-CHECK: PASS|FAIL. Exit: 0 pass, 1 a page check failed, 2 usage, 3 pwa-stage not usable here.
# Open the PNGs it lists before reporting. It is Chromium emulating iPhones, not WebKit: say "simulated iPhone classes".
set -uo pipefail

dir="${PWA_STAGE_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
out="${PWA_STAGE_SHOTS_DIR:-$PWD/.shots}/iphone-check"
say() { printf '%s\n' "$*" >&2; }
die() { say "IPHONE-CHECK: FAIL — $2"; exit "$1"; }

[ $# -ge 1 ] || die 2 "usage: iphone-check.sh <url> [--device <ids|all>] [--appearance light|dark]  |  --selftest"

[ -f "$dir/dist-electron/index.js" ] || die 3 "pwa-stage is not built at $dir. Build it: cd \"$dir\" && npm ci && npm run build (on a fresh Linux box also install the Electron libraries and CJK fonts, see docs/AGENT-USE.md)"
command -v node >/dev/null 2>&1 || die 3 "node is missing"
sha="$(git -C "$dir" rev-parse --short HEAD 2>/dev/null || echo unknown)"
say "pwa-stage @ $sha at $dir"

server_pid=""
cleanup() { [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null; return 0; }
trap cleanup EXIT

args=("$@")
if [ "$1" = "--selftest" ]; then
  # A tiny installable page that keeps clear of the island: if this fails, the machine or pwa-stage is at fault, not a page.
  page="$(mktemp -d)"
  cat > "$page/server.js" <<'JS'
const http = require('http');
const html = '<!doctype html><meta name="viewport" content="width=device-width,viewport-fit=cover"><link rel="manifest" href="/m.json">'
  + '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">'
  + '<title>selftest</title><body style="margin:0;background:#123"><h1 style="color:#fff;text-align:center;padding:calc(env(safe-area-inset-top) + 8px) 16px 0">selftest</h1>';
const manifest = JSON.stringify({ name: 'selftest', short_name: 'selftest', start_url: '/', scope: '/', display: 'standalone', icons: [{ src: '/i.png', sizes: '192x192', type: 'image/png' }] });
const server = http.createServer((q, r) => {
  if (q.url === '/m.json') { r.setHeader('content-type', 'application/manifest+json'); r.end(manifest); return; }
  r.setHeader('content-type', 'text/html'); r.end(html);
}).listen(0, '127.0.0.1', () => console.log(server.address().port));
JS
  node "$page/server.js" > "$page/port" &
  server_pid=$!
  for _ in $(seq 1 50); do [ -s "$page/port" ] && break; sleep 0.1; done
  [ -s "$page/port" ] || die 3 "could not start the local selftest page"
  args=("http://127.0.0.1:$(cat "$page/port")/" --device iphone-17-pro --browser safari --appearance light)
fi

# No --appearance given: both looks, as every owner-facing change is checked in light and dark.
modes=(light dark)
for ((i = 0; i < ${#args[@]}; i++)); do
  if [ "${args[$i]}" = "--appearance" ] && [ $((i + 1)) -lt ${#args[@]} ]; then modes=("${args[$((i + 1))]}"); fi
  case "${args[$i]}" in --appearance=*) modes=("${args[$i]#--appearance=}");; esac
done
has_device=0
for a in "${args[@]}"; do case "$a" in --device|--device=*) has_device=1;; esac; done
[ "$has_device" = 1 ] || args+=(--device all)

rm -rf "$out"
rc=0
for mode in "${modes[@]}"; do
  log="$out/$mode.txt"
  mkdir -p "$out/$mode"
  say "== $mode =="
  filtered=()
  skip=0
  for a in "${args[@]}"; do
    if [ "$skip" = 1 ]; then skip=0; continue; fi
    case "$a" in --appearance) skip=1; continue;; --appearance=*) continue;; esac
    filtered+=("$a")
  done
  (cd "$dir" && npm run pwa:check --silent -- "${filtered[@]}" --appearance "$mode" --out "$out/$mode") > "$log" 2>&1
  code=$?
  grep -E '^(PASS|FAIL|warn) ' "$log" || tail -n 15 "$log"
  [ "$code" -eq 0 ] || { [ "$code" -eq 1 ] && rc=1 || rc=$code; say "pwa:check exited $code ($mode); full log: $log"; }
done

pngs="$(find "$out" -name '*.png' 2>/dev/null | sort)"
count="$(printf '%s' "$pngs" | grep -c . || true)"
say "Screens ($count), open them before you report:"
printf '%s\n' "$pngs" >&2
[ "$count" -gt 0 ] || { say "IPHONE-CHECK: FAIL — no screenshots were produced"; exit 3; }
if [ "$rc" -eq 0 ]; then say "IPHONE-CHECK: PASS ($count screens, pwa-stage @ $sha)"; else say "IPHONE-CHECK: FAIL (pwa-stage @ $sha)"; fi
exit "$rc"
