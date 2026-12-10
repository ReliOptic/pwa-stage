// Node-side half of `npm run shot`: validates arguments, picks a display, runs Electron, prints one JSON line.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DEVICE_PRESETS } from '../config/device-presets.config';
import { parseShotArgs, SHOT_USAGE } from './shot-args';
import { formatShotResult, isShotResult, shotFailure, type ShotRequest, type ShotResult } from './shot-contract';
import { classifyLaunchFailure, electronSwitches, resolveDisplay, wrapForDisplay } from './shot-plan';

const ROOT = path.resolve(__dirname, '../..');
const log = (event: string, context: Record<string, unknown> = {}): void => {
  process.stderr.write(JSON.stringify({ timestamp: new Date().toISOString(), level: 'info', domain: 'shot.launcher', event, context }) + '\n');
};

function onPath(name: string, env: NodeJS.ProcessEnv): boolean {
  return (env.PATH ?? '').split(path.delimiter).some(dir => dir !== '' && existsSync(path.join(dir, name)));
}

interface RunOutcome { readonly code: number | null; readonly signal: string | null; readonly tail: string; readonly timedOut: boolean }

function runChild(command: string, args: readonly string[], env: NodeJS.ProcessEnv, limitMs: number): Promise<RunOutcome> {
  return new Promise(resolve => {
    let tail = '', timedOut = false;
    const child = spawn(command, [...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    const keep = (chunk: Buffer): void => { process.stderr.write(chunk); tail = (tail + chunk.toString()).slice(-4000); };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, limitMs);
    const forward = (signal: NodeJS.Signals) => (): void => { child.kill(signal); };
    process.once('SIGINT', forward('SIGINT'));
    process.once('SIGTERM', forward('SIGTERM'));
    child.once('error', error => { clearTimeout(timer); resolve({ code: null, signal: null, tail: error.message, timedOut }); });
    child.once('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, tail, timedOut }); });
  });
}

async function capture(asked: ShotRequest, env: NodeJS.ProcessEnv): Promise<ShotResult> {
  // npm runs scripts from the package root; relative paths belong to the directory the caller typed them in.
  const request: ShotRequest = { ...asked, out: path.resolve(env.INIT_CWD || process.cwd(), asked.out) };
  if (!existsSync(path.join(ROOT, 'dist/index.html')) || !existsSync(path.join(ROOT, 'dist-electron/shot.js'))) {
    return shotFailure('BUILD_MISSING', 'The simulator has not been built (dist/ or dist-electron/shot.js is missing).');
  }
  const plan = resolveDisplay(process.platform, env, onPath('xvfb-run', env));
  if (plan === 'none') return shotFailure('NO_DISPLAY', 'No display server and no xvfb-run on PATH.');
  const profile = await mkdtemp(path.join(os.tmpdir(), 'pwa-stage-shot-'));
  const resultFile = path.join(profile, 'result.json');
  const childEnv: NodeJS.ProcessEnv = { ...env, PWA_STAGE_SHOT: JSON.stringify({ request, profile: path.join(profile, 'data'), resultFile }) };
  delete childEnv.ELECTRON_RUN_AS_NODE; // an Electron-as-node parent must not turn the app into a plain Node process
  const electron = (require('electron') as unknown) as string;
  const switches = electronSwitches(process.platform, process.getuid?.() === 0, env);
  const command = wrapForDisplay(plan, electron, [...switches, path.join(ROOT, 'dist-electron/shot.js')]);
  log('launch', { display: plan, device: request.device, sandbox: !switches.includes('--no-sandbox') });
  try {
    const outcome = await runChild(command.command, command.args, childEnv, request.timeoutMs + 15000);
    const parsed: unknown = await readFile(resultFile, 'utf8').then(JSON.parse, () => null);
    return isShotResult(parsed) ? parsed : classifyLaunchFailure(outcome.code, outcome.signal, outcome.tail, outcome.timedOut);
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
}

export async function main(argv: readonly string[], env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const ids = DEVICE_PRESETS.map(preset => preset.id);
  const parsed = parseShotArgs(argv, env, ids, os.tmpdir());
  if (!parsed.ok) { process.stdout.write(formatShotResult(parsed) + '\n'); return parsed.exitCode; }
  if (parsed.command.kind === 'help') { process.stdout.write(SHOT_USAGE + '\n'); return 0; }
  if (parsed.command.kind === 'list-devices') { process.stdout.write(JSON.stringify({ ok: true, devices: ids }) + '\n'); return 0; }
  const result = await capture(parsed.command.request, env);
  process.stdout.write(formatShotResult(result) + '\n');
  return result.ok ? 0 : result.exitCode;
}
