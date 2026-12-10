// Output contract of `npm run shot`: one JSON line on stdout, stable exit codes.
export type ShotBrowser = 'safari' | 'chrome' | 'webapp';
export type ShotOrientation = 'portrait' | 'landscape';

export interface ShotRequest {
  readonly url: string;
  readonly device: string;
  readonly browser: ShotBrowser;
  readonly orientation: ShotOrientation;
  readonly dpr: number;
  readonly waitMs: number;
  readonly timeoutMs: number;
  readonly fence: boolean;
  readonly out: string;
}

export interface ShotSuccess {
  readonly ok: true;
  readonly path: string;
  readonly device: string;
  readonly browser: ShotBrowser;
  readonly url: string;
  readonly w: number;
  readonly h: number;
  readonly dpr: number;
  readonly status: number | null;
  readonly settled: boolean;
  readonly elapsedMs: number;
}

export const SHOT_EXIT_CODES = {
  INTERNAL: 1,
  BAD_ARGS: 2,
  URL_UNREACHABLE: 3,
  PAINT_TIMEOUT: 4,
  NO_DISPLAY: 5,
  BUILD_MISSING: 6,
  LAUNCH_FAILED: 7,
  WRITE_FAILED: 8,
  TIMEOUT: 9
} as const;

export type ShotErrorCode = keyof typeof SHOT_EXIT_CODES;

export interface ShotFailure {
  readonly ok: false;
  readonly code: ShotErrorCode;
  readonly exitCode: number;
  readonly message: string;
  readonly recovery: string;
}

export type ShotResult = ShotSuccess | ShotFailure;

const RECOVERY: Readonly<Record<ShotErrorCode, string>> = {
  INTERNAL: 'Re-run with the same arguments and read the JSON log lines on stderr; report the failing event.',
  BAD_ARGS: 'Run `npm run shot -- --help`; list valid device ids with `npm run shot -- --list-devices`.',
  URL_UNREACHABLE: 'Start the dev server first and check the address. A loopback address only works when the server shares this machine or container.',
  PAINT_TIMEOUT: 'The page never presented a fresh frame. Raise --timeout-ms, or add --no-fence for a page that cannot take a transient overlay.',
  NO_DISPLAY: 'On Linux install Xvfb (apt-get install xvfb) so the launcher can start it, or set DISPLAY to a running X server.',
  BUILD_MISSING: 'Run `npm ci && npm run build` in the pwa-stage checkout once.',
  LAUNCH_FAILED: 'Electron exited before capturing. Check its system libraries (apt-get install libnss3 libgbm1 libasound2) and the stderr tail in the message.',
  WRITE_FAILED: 'Pass --out with a writable file path (for a cloud session, a directory under the working folder).',
  TIMEOUT: 'The whole run exceeded --timeout-ms. Raise it, or check that the page finishes loading.'
};

export function shotFailure(code: ShotErrorCode, message: string): ShotFailure {
  return { ok: false, code, exitCode: SHOT_EXIT_CODES[code], message, recovery: RECOVERY[code] };
}

export function formatShotResult(result: ShotResult): string {
  return JSON.stringify(result);
}

export function isShotResult(value: unknown): value is ShotResult {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  if (record.ok === true) return typeof record.path === 'string' && typeof record.w === 'number';
  return record.ok === false && typeof record.code === 'string' && record.code in SHOT_EXIT_CODES;
}
