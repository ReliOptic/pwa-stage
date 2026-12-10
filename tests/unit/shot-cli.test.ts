import { describe, expect, it } from 'vitest';
import { DEVICE_PRESETS } from '../../src/config/device-presets.config';
import { defaultShotPath, parseShotArgs, type ParsedShot, type ShotCommand } from '../../src/cli/shot-args';
import { countFenceGreen, sameBitmap } from '../../src/cli/shot-capture';
import { formatShotResult, isShotResult, SHOT_EXIT_CODES, shotFailure, type ShotRequest } from '../../src/cli/shot-contract';
import { classifyLaunchFailure, electronSwitches, resolveDisplay, wrapForDisplay } from '../../src/cli/shot-plan';

const ids = DEVICE_PRESETS.map(preset => preset.id);
const NOW = new Date('2026-12-10T05:06:07.890Z');
const parse = (argv: string[], env: Record<string, string | undefined> = {}): ParsedShot => parseShotArgs(argv, env, ids, '/tmp', NOW);
function request(argv: string[], env: Record<string, string | undefined> = {}): ShotRequest {
  const parsed = parse(argv, env);
  if (!parsed.ok) throw new Error(parsed.message);
  const command: ShotCommand = parsed.command;
  if (command.kind !== 'capture') throw new Error('not a capture');
  return command.request;
}
function failureOf(argv: string[], env: Record<string, string | undefined> = {}): { code: string; exitCode: number; message: string } {
  const parsed = parse(argv, env);
  if (parsed.ok) throw new Error('expected a failure');
  return parsed;
}

describe('shot argument parsing', () => {
  it('applies documented defaults', () => {
    expect(request(['--url', 'https://app.tiffin.club/'])).toEqual({
      url: 'https://app.tiffin.club/', device: 'iphone-17-pro', browser: 'safari', orientation: 'portrait', dpr: 2,
      waitMs: 500, timeoutMs: 60000, fence: true, out: '/tmp/pwa-stage-shots/shot-2026-12-10T05-06-07-890Z.png'
    });
  });

  it('accepts every flag, a positional address and the local-address shorthand', () => {
    const r = request([':5173/a', '--device', 'iphone-duo-unfolded', '--browser', 'webapp', '--orientation', 'landscape',
      '--dpr', '3', '--wait-ms', '0', '--timeout-ms', '9000', '--out', 'x/y.PNG', '--no-fence']);
    expect(r).toMatchObject({ url: 'http://localhost:5173/a', device: 'iphone-duo-unfolded', browser: 'webapp',
      orientation: 'landscape', dpr: 3, waitMs: 0, timeoutMs: 9000, fence: false, out: 'x/y.PNG' });
  });

  it('reads defaults from the environment and lets flags override them', () => {
    const env = { PWA_STAGE_SHOT_DEVICE: 'iphone-17', PWA_STAGE_SHOT_BROWSER: 'chrome', PWA_STAGE_SHOT_DPR: '1', PWA_STAGE_SHOT_DIR: '/work/shots' };
    expect(request(['--url', 'a.example'], env)).toMatchObject({ device: 'iphone-17', browser: 'chrome', dpr: 1, url: 'https://a.example/' });
    expect(request(['--url', 'a.example', '--device', 'iphone-16'], env).device).toBe('iphone-16');
    expect(defaultShotPath(env, '/tmp', NOW)).toBe('/work/shots/shot-2026-12-10T05-06-07-890Z.png');
  });

  it.each([
    [[], 'Missing --url'],
    [['--url', 'ftp://x.example'], 'not an HTTP(S) website'],
    [['--url', 'file:///etc/passwd'], 'not an HTTP(S) website'],
    [['--url', 'a.example', '--device', 'pixel-9'], 'Unknown device'],
    [['--url', 'a.example', '--browser', 'firefox'], '--browser'],
    [['--url', 'a.example', '--orientation', 'tilted'], '--orientation'],
    [['--url', 'a.example', '--dpr', '4'], '--dpr'],
    [['--url', 'a.example', '--dpr', 'abc'], '--dpr'],
    [['--url', 'a.example', '--wait-ms', '-1'], '--wait-ms'],
    [['--url', 'a.example', '--timeout-ms', '10'], '--timeout-ms'],
    [['--url', 'a.example', '--out', 'shot.jpg'], '.png'],
    [['--url', 'a.example', '--bogus'], 'bogus'],
    [['a.example', 'b.example'], 'extra arguments']
  ])('rejects %j as BAD_ARGS', (argv, fragment) => {
    const failure = failureOf(argv);
    expect(failure.code).toBe('BAD_ARGS');
    expect(failure.exitCode).toBe(2);
    expect(failure.message).toContain(fragment);
  });

  it('recognizes help and device listing without a URL', () => {
    expect(parse(['--help'])).toEqual({ ok: true, command: { kind: 'help' } });
    expect(parse(['--list-devices'])).toEqual({ ok: true, command: { kind: 'list-devices' } });
  });
});

describe('shot error contract', () => {
  it('keeps exit codes stable and unique', () => {
    expect(SHOT_EXIT_CODES).toEqual({ INTERNAL: 1, BAD_ARGS: 2, URL_UNREACHABLE: 3, PAINT_TIMEOUT: 4, NO_DISPLAY: 5,
      BUILD_MISSING: 6, LAUNCH_FAILED: 7, WRITE_FAILED: 8, TIMEOUT: 9 });
    expect(new Set(Object.values(SHOT_EXIT_CODES)).size).toBe(Object.keys(SHOT_EXIT_CODES).length);
  });

  it('serializes every failure as one line with a recovery hint', () => {
    for (const code of Object.keys(SHOT_EXIT_CODES) as (keyof typeof SHOT_EXIT_CODES)[]) {
      const failure = shotFailure(code, 'boom');
      const line = formatShotResult(failure);
      expect(line).not.toContain('\n');
      expect(JSON.parse(line)).toMatchObject({ ok: false, code, exitCode: SHOT_EXIT_CODES[code], message: 'boom' });
      expect(failure.recovery.length).toBeGreaterThan(10);
      expect(isShotResult(JSON.parse(line))).toBe(true);
    }
  });

  it('rejects malformed result files', () => {
    for (const value of [null, 'x', {}, { ok: true }, { ok: false, code: 'NOPE' }]) expect(isShotResult(value)).toBe(false);
  });
});

describe('shot launch plan', () => {
  it('uses Xvfb on Linux, the host display elsewhere, and reports a missing display', () => {
    expect(resolveDisplay('linux', {}, true)).toBe('xvfb');
    expect(resolveDisplay('linux', { DISPLAY: ':0' }, true)).toBe('xvfb');
    expect(resolveDisplay('linux', { DISPLAY: ':0' }, false)).toBe('host');
    expect(resolveDisplay('linux', {}, false)).toBe('none');
    expect(resolveDisplay('darwin', {}, false)).toBe('host');
    expect(resolveDisplay('win32', {}, false)).toBe('host');
  });

  it('wraps Electron in xvfb-run with the documented screen', () => {
    expect(wrapForDisplay('xvfb', '/e', ['--a'])).toEqual({ command: 'xvfb-run', args: ['-a', '-s', '-screen 0 1920x1200x24', '/e', '--a'] });
    expect(wrapForDisplay('host', '/e', ['--a'])).toEqual({ command: '/e', args: ['--a'] });
  });

  it('adds --no-sandbox only for root on Linux or by explicit launcher opt-in', () => {
    expect(electronSwitches('linux', true, {})).toContain('--no-sandbox');
    expect(electronSwitches('linux', false, {})).not.toContain('--no-sandbox');
    expect(electronSwitches('linux', false, { PWA_STAGE_SHOT_NO_SANDBOX: '1' })).toContain('--no-sandbox');
    expect(electronSwitches('darwin', true, {})).toEqual([]);
  });

  it('classifies a child that wrote no result', () => {
    expect(classifyLaunchFailure(1, null, 'Missing X server or $DISPLAY', false).code).toBe('NO_DISPLAY');
    expect(classifyLaunchFailure(null, 'SIGKILL', '', true).code).toBe('TIMEOUT');
    const crash = classifyLaunchFailure(null, 'SIGSEGV', 'a\nb', false);
    expect(crash.code).toBe('LAUNCH_FAILED');
    expect(crash.message).toContain('SIGSEGV');
  });
});

describe('shot frame helpers', () => {
  const frame = (r: number, g: number, b: number, count: number): Uint8Array => {
    const data = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) data.set([b, g, r, 255], i * 4); // BGRA, as capturePage().toBitmap()
    return data;
  };
  it('detects the fence green but not white or orange', () => {
    expect(countFenceGreen(frame(0x14, 0xdf, 0x8b, 64), 8, 8, 1)).toBe(64);
    expect(countFenceGreen(frame(255, 255, 255, 64), 8, 8, 1)).toBe(0);
    expect(countFenceGreen(frame(255, 126, 95, 64), 8, 8, 1)).toBe(0);
  });
  it('compares bitmaps by content', () => {
    expect(sameBitmap(frame(1, 2, 3, 4), frame(1, 2, 3, 4))).toBe(true);
    expect(sameBitmap(frame(1, 2, 3, 4), frame(1, 2, 4, 4))).toBe(false);
    expect(sameBitmap(frame(1, 2, 3, 4), frame(1, 2, 3, 5))).toBe(false);
  });
});
