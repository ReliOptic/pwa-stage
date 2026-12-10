import { parseArgs } from 'node:util';
import { parseWebsiteAddress } from '../utils/website-address.util';
import { shotFailure, type ShotBrowser, type ShotFailure, type ShotOrientation, type ShotRequest } from './shot-contract';

export const SHOT_USAGE = `npm run shot -- --url <URL> [options]

  --url <URL>          Page to capture (https://…, localhost:5173, :5173/path). Positional also works.
  --device <id>        Device preset id (default iphone-17-pro). --list-devices prints all ids.
  --browser <name>     safari | chrome | webapp (default safari)
  --orientation <o>    portrait | landscape (default portrait)
  --dpr <1-3>          Output density (default 2)
  --wait-ms <N>        Extra settle time after the page paints (default 500)
  --timeout-ms <N>     Whole-run limit (default 60000)
  --out <file.png>     Output file (default <PWA_STAGE_SHOT_DIR or tmp>/pwa-stage-shots/shot-<time>.png)
  --no-fence           Skip the transient green overlay paint check
  --list-devices       Print device ids as one JSON line
  --help               Show this help

stdout: exactly one JSON line. stderr: JSON logs. Env defaults: PWA_STAGE_SHOT_DEVICE,
_BROWSER, _ORIENTATION, _DPR, _WAIT_MS, _TIMEOUT_MS, _DIR.`;

export type ShotCommand =
  | { readonly kind: 'help' }
  | { readonly kind: 'list-devices' }
  | { readonly kind: 'capture'; readonly request: ShotRequest };
export type ParsedShot = { readonly ok: true; readonly command: ShotCommand } | ShotFailure;

const BROWSERS: readonly ShotBrowser[] = ['safari', 'chrome', 'webapp'];
const ORIENTATIONS: readonly ShotOrientation[] = ['portrait', 'landscape'];
type Env = Readonly<Record<string, string | undefined>>;

function bad(message: string): ShotFailure {
  return shotFailure('BAD_ARGS', message);
}

function boundedNumber(raw: string, field: string, min: number, max: number): number | ShotFailure {
  const value = raw.trim() === '' ? Number.NaN : Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) return bad(`${field} must be a number from ${min} to ${max}, got "${raw}".`);
  return value;
}

function oneOf<T extends string>(raw: string, field: string, allowed: readonly T[]): T | ShotFailure {
  const hit = allowed.find(item => item === raw);
  return hit ?? bad(`${field} must be one of ${allowed.join(', ')}, got "${raw}".`);
}

function pick(flag: string | undefined, env: Env, name: string, fallback: string): string {
  return flag ?? env[name] ?? fallback;
}

export function defaultShotPath(env: Env, tmpDir: string, now: Date): string {
  const dir = env.PWA_STAGE_SHOT_DIR?.trim() || `${tmpDir}/pwa-stage-shots`;
  return `${dir}/shot-${now.toISOString().replace(/[:.]/g, '-')}.png`;
}

function buildRequest(values: Record<string, string | boolean | undefined>, positional: string | undefined,
  env: Env, deviceIds: readonly string[], tmpDir: string, now: Date): ShotRequest | ShotFailure {
  const str = (key: string): string | undefined => (typeof values[key] === 'string' ? values[key] as string : undefined);
  const rawUrl = str('url') ?? positional;
  if (!rawUrl) return bad('Missing --url.');
  const parsed = parseWebsiteAddress(rawUrl);
  if (!parsed) return bad(`"${rawUrl}" is not an HTTP(S) website or local development address.`);
  const device = pick(str('device'), env, 'PWA_STAGE_SHOT_DEVICE', 'iphone-17-pro');
  if (!deviceIds.includes(device)) return bad(`Unknown device "${device}".`);
  const browser = oneOf(pick(str('browser'), env, 'PWA_STAGE_SHOT_BROWSER', 'safari'), '--browser', BROWSERS);
  const orientation = oneOf(pick(str('orientation'), env, 'PWA_STAGE_SHOT_ORIENTATION', 'portrait'), '--orientation', ORIENTATIONS);
  const dpr = boundedNumber(pick(str('dpr'), env, 'PWA_STAGE_SHOT_DPR', '2'), '--dpr', 1, 3);
  const waitMs = boundedNumber(pick(str('wait-ms'), env, 'PWA_STAGE_SHOT_WAIT_MS', '500'), '--wait-ms', 0, 60000);
  const timeoutMs = boundedNumber(pick(str('timeout-ms'), env, 'PWA_STAGE_SHOT_TIMEOUT_MS', '60000'), '--timeout-ms', 5000, 300000);
  for (const item of [browser, orientation, dpr, waitMs, timeoutMs]) if (typeof item === 'object') return item;
  const out = str('out')?.trim() || defaultShotPath(env, tmpDir, now);
  if (!/\.png$/i.test(out)) return bad(`--out must end in .png, got "${out}".`);
  return {
    url: parsed.href, device, browser: browser as ShotBrowser, orientation: orientation as ShotOrientation,
    dpr: dpr as number, waitMs: waitMs as number, timeoutMs: timeoutMs as number, fence: values['no-fence'] !== true, out
  };
}

export function parseShotArgs(argv: readonly string[], env: Env, deviceIds: readonly string[],
  tmpDir: string, now: Date = new Date()): ParsedShot {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv], allowPositionals: true, options: {
        url: { type: 'string' }, device: { type: 'string' }, browser: { type: 'string' }, orientation: { type: 'string' },
        dpr: { type: 'string' }, 'wait-ms': { type: 'string' }, 'timeout-ms': { type: 'string' }, out: { type: 'string' },
        'no-fence': { type: 'boolean' }, 'list-devices': { type: 'boolean' }, help: { type: 'boolean', short: 'h' }
      }
    });
  } catch (error) {
    return bad(error instanceof Error ? error.message : String(error));
  }
  if (parsed.values.help) return { ok: true, command: { kind: 'help' } };
  if (parsed.values['list-devices']) return { ok: true, command: { kind: 'list-devices' } };
  if (parsed.positionals.length > 1) return bad(`Unexpected extra arguments: ${parsed.positionals.slice(1).join(' ')}.`);
  const request = buildRequest(parsed.values, parsed.positionals[0], env, deviceIds, tmpDir, now);
  return 'ok' in request ? request : { ok: true, command: { kind: 'capture', request } };
}
