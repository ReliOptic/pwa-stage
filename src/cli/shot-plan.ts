// Pure decisions of the launcher, kept free of I/O so they can be unit tested.
import { shotFailure, type ShotFailure } from './shot-contract';

export type DisplayPlan = 'xvfb' | 'host' | 'none';
export const XVFB_SCREEN = '-screen 0 1920x1200x24';

export function resolveDisplay(platform: string, env: Readonly<Record<string, string | undefined>>, hasXvfbRun: boolean): DisplayPlan {
  if (platform !== 'linux') return 'host';
  if (hasXvfbRun) return 'xvfb';
  return env.DISPLAY || env.WAYLAND_DISPLAY ? 'host' : 'none';
}

/** Chromium switches for the Electron child. --no-sandbox is a launcher-only switch for root in a container. */
export function electronSwitches(platform: string, isRoot: boolean, env: Readonly<Record<string, string | undefined>>): string[] {
  if (platform !== 'linux') return [];
  const switches = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  if (isRoot || env.PWA_STAGE_SHOT_NO_SANDBOX === '1') switches.push('--no-sandbox');
  return switches;
}

export function wrapForDisplay(plan: DisplayPlan, electron: string, args: readonly string[]): { command: string; args: string[] } {
  if (plan === 'xvfb') return { command: 'xvfb-run', args: ['-a', '-s', XVFB_SCREEN, electron, ...args] };
  return { command: electron, args: [...args] };
}

/** Maps a child that ended without writing a result file to a typed failure. */
export function classifyLaunchFailure(exitCode: number | null, signal: string | null, stderrTail: string, timedOut: boolean): ShotFailure {
  if (timedOut) return shotFailure('TIMEOUT', 'Electron did not finish within the time limit and was stopped.');
  if (/Missing X server|cannot open display|Authorization required|Failed to connect to the bus.*display/i.test(stderrTail)) {
    return shotFailure('NO_DISPLAY', 'Electron could not open a display.');
  }
  const tail = stderrTail.trim().split('\n').slice(-4).join(' | ').slice(0, 600);
  const how = signal ? `signal ${signal}` : `exit code ${exitCode}`;
  return shotFailure('LAUNCH_FAILED', `Electron ended with ${how} without a result. ${tail}`.trim());
}
