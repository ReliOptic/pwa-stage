import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/*
 * scripts/iphone-check.sh is what other projects' agents call. Its contract is held with `npm` stubbed: exit codes,
 * the last line, the screens it lists, a missing build named with its fix, the checkout found from the script's own
 * path, screens written under the caller's directory.
 */
const script = join(__dirname, '../../scripts/iphone-check.sh');

let work = '';
let stage = '';
let caller = '';
let bin = '';
let argsLog = '';

function run(args: string[], env: Record<string, string> = {}, cwd = caller, entry = script): { out: string; status: number } {
  rmSync(argsLog, { force: true });
  const r = spawnSync('bash', [entry, ...args], {
    encoding: 'utf8',
    cwd,
    env: { PATH: `${bin}:${process.env.PATH}`, HOME: work, ARGS_LOG: argsLog, ...env },
  });
  return { out: (r.stdout ?? '') + (r.stderr ?? ''), status: r.status ?? 1 };
}

beforeAll(() => {
  if (process.platform === 'win32') return;
  work = mkdtempSync(join(tmpdir(), 'iphone-check-'));
  stage = join(work, 'pwa-stage');
  caller = join(work, 'other-project');
  bin = join(work, 'bin');
  argsLog = join(work, 'args.log');
  mkdirSync(join(stage, 'dist-electron'), { recursive: true });
  mkdirSync(join(stage, 'scripts'));
  mkdirSync(caller);
  mkdirSync(bin);
  writeFileSync(join(stage, 'dist-electron', 'index.js'), '');
  copyFileSync(script, join(stage, 'scripts', 'iphone-check.sh'));
  // npm stub standing in for `npm run pwa:check`: records its arguments, writes one PNG into --out, exits STUB_EXIT.
  writeFileSync(join(bin, 'npm'), `#!/bin/bash
echo "$PWD $*" >> "$ARGS_LOG"
out=""; prev=""
for a in "$@"; do [ "$prev" = "--out" ] && out="$a"; prev="$a"; done
if [ "\${STUB_PNG:-1}" = 1 ] && [ -n "$out" ]; then mkdir -p "$out/run/screens"; printf x > "$out/run/screens/iphone-17-pro-safari.png"; fi
echo "\${STUB_LINE:-PASS iPhone 17 Pro · Safari · /}"
exit "\${STUB_EXIT:-0}"
`);
  chmodSync(join(bin, 'npm'), 0o755);
});

afterAll(() => { if (work) rmSync(work, { recursive: true, force: true }); });

const lastLine = (out: string): string => out.trim().split('\n').pop() ?? '';
const calls = (): string[] => readFileSync(argsLog, 'utf8').trim().split('\n');

// bash only (macOS, Linux); documented in docs/AGENT-USE.md. Git Bash on Windows reports paths in another form.
describe.skipIf(process.platform === 'win32')('scripts/iphone-check.sh', () => {
  it('tells an agent the usage when given nothing', () => {
    const r = run([], { PWA_STAGE_DIR: stage });
    expect(r.status).toBe(2);
    expect(r.out).toContain('usage: iphone-check.sh <url>');
    expect(lastLine(r.out)).toMatch(/^IPHONE-CHECK: FAIL/);
  });

  it('says pwa-stage is not built, with the way to build it, and exits 3', () => {
    const r = run(['https://example.com'], { PWA_STAGE_DIR: join(work, 'nowhere') });
    expect(r.status).toBe(3);
    expect(r.out).toContain('npm ci && npm run build');
    expect(r.out).toContain('docs/AGENT-USE.md');
  });

  it('finds the checkout from its own path when PWA_STAGE_DIR is unset, and runs inside it', () => {
    const r = run(['https://example.com'], {}, caller, join(stage, 'scripts', 'iphone-check.sh'));
    expect(r.status).toBe(0);
    expect(calls()[0].startsWith(stage)).toBe(true);
  });

  it('checks every screen class in light and dark by default, lists the screens and passes', () => {
    const r = run(['https://example.com'], { PWA_STAGE_DIR: stage });
    expect(r.status).toBe(0);
    expect(calls()).toHaveLength(2);
    expect(calls()[0]).toContain('--device all');
    expect(calls()[0]).toContain('--appearance light');
    expect(calls()[1]).toContain('--appearance dark');
    expect(r.out).toMatch(/Screens \(2\)/);
    expect(r.out).toContain('iphone-17-pro-safari.png');
    expect(lastLine(r.out)).toMatch(/^IPHONE-CHECK: PASS \(2 screens/);
  });

  it("writes the screens under the caller's directory, not inside pwa-stage", () => {
    run(['https://example.com'], { PWA_STAGE_DIR: stage });
    expect(existsSync(join(caller, '.shots', 'iphone-check'))).toBe(true);
    expect(existsSync(join(stage, '.shots'))).toBe(false);
  });

  it('runs only the appearance the caller named, and keeps the device they chose', () => {
    const r = run(['https://example.com', '--device', 'iphone-se-3', '--appearance=dark'], { PWA_STAGE_DIR: stage });
    expect(r.status).toBe(0);
    expect(calls()).toHaveLength(1);
    expect(calls()[0]).toContain('--device iphone-se-3');
    expect(calls()[0]).not.toContain('--device all');
    expect(calls()[0]).toContain('--appearance dark');
  });

  it('fails with exit 1 and a FAIL last line when a page check fails', () => {
    const r = run(['https://example.com'], { PWA_STAGE_DIR: stage, STUB_EXIT: '1', STUB_LINE: 'FAIL iPhone SE · Safari · header cut' });
    expect(r.status).toBe(1);
    expect(r.out).toContain('FAIL iPhone SE · Safari · header cut');
    expect(lastLine(r.out)).toMatch(/^IPHONE-CHECK: FAIL/);
  });

  it('is not a pass when the runner itself broke or produced no screenshot', () => {
    expect(run(['https://example.com'], { PWA_STAGE_DIR: stage, STUB_EXIT: '2', STUB_LINE: 'runner error' }).status).toBe(2);
    const empty = run(['https://example.com'], { PWA_STAGE_DIR: stage, STUB_PNG: '0' });
    expect(empty.status).toBe(3);
    expect(empty.out).toContain('no screenshots were produced');
  });

  it('clears the screens of an earlier run, so a stale PNG is never listed', () => {
    run(['https://example.com'], { PWA_STAGE_DIR: stage });
    expect(run(['https://example.com', '--appearance', 'light'], { PWA_STAGE_DIR: stage }).out).toMatch(/Screens \(1\)/);
  });

  it('serves the selftest page and checks one phone in light', () => {
    const r = run(['--selftest'], { PWA_STAGE_DIR: stage });
    expect(r.status).toBe(0);
    expect(calls()).toHaveLength(1);
    expect(calls()[0]).toMatch(/http:\/\/127\.0\.0\.1:\d+\/ --device iphone-17-pro --browser safari --appearance light/);
  });
});
