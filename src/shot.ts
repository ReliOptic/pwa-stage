// Electron entry of `npm run shot`. Boots the real simulator, captures one frame, writes the PNG and a result file.
import { app, BrowserWindow, screen, webContents, type NativeImage, type WebContents } from 'electron';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ShotError, countFenceGreen, FENCE_OFF, FENCE_ON, sameBitmap, waitUntil } from './cli/shot-capture';
import { shotFailure, isShotResult, type ShotBrowser, type ShotRequest, type ShotResult, type ShotSuccess } from './cli/shot-contract';

interface ShotJob { readonly request: ShotRequest; readonly profile: string; readonly resultFile: string }
interface GuestProbe { status: number | null; failure: string; finished: number }

const SHELL_MODE: Record<ShotBrowser, string> = { safari: 'ios-safari', chrome: 'ios-chrome', webapp: 'pwa-standalone' };
const log = (event: string, context: Record<string, unknown> = {}): void => {
  process.stderr.write(JSON.stringify({ timestamp: new Date().toISOString(), level: 'info', domain: 'shot', event, context }) + '\n');
};

function readJob(): ShotJob {
  const raw = process.env.PWA_STAGE_SHOT;
  delete process.env.PWA_STAGE_SHOT;
  if (!raw) throw new ShotError('INTERNAL', 'PWA_STAGE_SHOT is not set; run through scripts/shot.cjs.');
  return JSON.parse(raw) as ShotJob;
}

function watchGuests(probe: GuestProbe): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('did-navigate', (_e, _url, code) => { if (contents.getType() === 'webview') probe.status = code; });
    contents.on('did-finish-load', () => { if (contents.getType() === 'webview') probe.finished++; });
    contents.on('did-fail-load', (_e, code, description, url, isMain) => {
      if (contents.getType() === 'webview' && isMain && code !== -3) probe.failure = `${description} (${code}) for ${url}`;
    });
  });
}

const guests = (): WebContents[] => webContents.getAllWebContents().filter(item => item.getType() === 'webview');

async function applyState(win: BrowserWindow, request: ShotRequest): Promise<void> {
  const initial = await win.webContents.executeJavaScript('window.simulatorBridge.getInitialPayload()') as { value: { state: object } };
  const state = {
    ...initial.value.state, selectedDeviceId: request.device, orientation: request.orientation, shellMode: SHELL_MODE[request.browser],
    currentUrl: request.url, scale: 1, hudCollapsed: true, alwaysOnTop: false
  };
  await win.webContents.executeJavaScript(`window.simulatorBridge.updateSimulatorState(${JSON.stringify(state)})`);
  win.webContents.send('simulator:external-state', state);
}

async function waitForPage(probe: GuestProbe, request: ShotRequest, deadlineAt: number): Promise<void> {
  const before = probe.finished;
  const ready = await waitUntil(() => {
    if (probe.failure) throw new ShotError('URL_UNREACHABLE', `Could not load ${request.url}: ${probe.failure}`);
    return probe.finished > before && guests().some(g => !g.isLoading() && /^https?:/.test(g.getURL()));
  }, deadlineAt, 100);
  if (!ready) throw new ShotError('URL_UNREACHABLE', `${request.url} did not finish loading in time.`);
}

const frame = async (win: BrowserWindow): Promise<NativeImage> => {
  const image = await win.webContents.capturePage();
  if (image.isEmpty()) throw new ShotError('PAINT_TIMEOUT', 'The window produced an empty frame.');
  return image;
};
const green = async (win: BrowserWindow): Promise<number> => {
  const image = await frame(win), { width, height } = image.getSize();
  return countFenceGreen(image.toBitmap(), width, height);
};

// Green→white round trip proves a fresh guest frame reaches the compositor; the overlay is removed before the capture.
async function fence(win: BrowserWindow, deadlineAt: number): Promise<void> {
  const baseline = await green(win);
  const minimum = Math.max(200, Math.round(win.getSize()[0] * win.getSize()[1] * 0.002));
  const run = (code: string): Promise<unknown[]> => Promise.all(guests().map(g => g.executeJavaScript(code)));
  await run(FENCE_ON);
  const seen = await waitUntil(async () => (await green(win)) >= baseline + minimum, deadlineAt, 120);
  await run(FENCE_OFF);
  const gone = seen && await waitUntil(async () => (await green(win)) <= baseline + minimum / 4, deadlineAt, 120);
  log('fence', { baseline, seen, gone });
  if (!seen || !gone) throw new ShotError('PAINT_TIMEOUT', 'The page did not present a fresh painted frame.');
}

async function settle(win: BrowserWindow, waitMs: number): Promise<{ image: NativeImage; settled: boolean }> {
  await delay(waitMs);
  let image = await frame(win);
  for (let i = 0; i < 6; i++) {
    await delay(250);
    const next = await frame(win);
    if (sameBitmap(image.toBitmap(), next.toBitmap())) return { image: next, settled: true };
    image = next;
  }
  return { image, settled: false };
}

async function writePng(image: NativeImage, file: string): Promise<void> {
  try {
    await mkdir(path.dirname(file), { recursive: true });
    const pending = `${file}.${process.pid}.tmp`;
    await writeFile(pending, image.toPNG());
    await rename(pending, file);
  } catch (error) {
    throw new ShotError('WRITE_FAILED', `Could not write ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function capture(job: ShotJob, probe: GuestProbe, started: number): Promise<ShotSuccess> {
  const { request } = job;
  const deadlineAt = started + request.timeoutMs - 2000;
  await app.whenReady();
  // Match tests/electron/visual.cjs: give the autosizer room so a 1:1 device is never shrunk by a small display.
  const original = screen.getPrimaryDisplay.bind(screen);
  Object.assign(screen, { getPrimaryDisplay: () => ({ ...original(), workAreaSize: { width: 2560, height: 1800 }, workArea: { x: 0, y: 0, width: 2560, height: 1800 } }) });
  require('./index');
  if (!await waitUntil(() => BrowserWindow.getAllWindows().length > 0, deadlineAt, 100)) throw new ShotError('LAUNCH_FAILED', 'The simulator window never opened.');
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.setBackgroundThrottling(false);
  await new Promise<void>(resolve => (win.webContents.isLoading() ? win.webContents.once('did-finish-load', () => resolve()) : resolve()));
  await applyState(win, request);
  log('state_applied', { device: request.device, browser: request.browser });
  await waitForPage(probe, request, deadlineAt);
  if (request.fence) await fence(win, started + Math.max(10000, request.timeoutMs / 2));
  const { image, settled } = await settle(win, request.waitMs);
  await writePng(image, request.out);
  const size = image.getSize();
  return { ok: true, path: request.out, device: request.device, browser: request.browser, url: guests()[0]?.getURL() ?? request.url,
    w: size.width, h: size.height, dpr: request.dpr, status: probe.status, settled, elapsedMs: Date.now() - started };
}

async function finish(job: ShotJob, result: ShotResult): Promise<void> {
  if (!isShotResult(result)) throw new Error('Invalid shot result.');
  await writeFile(job.resultFile, JSON.stringify(result));
  app.exit(result.ok ? 0 : result.exitCode);
}

async function main(): Promise<void> {
  const job = readJob();
  const started = Date.now();
  const probe: GuestProbe = { status: null, failure: '', finished: 0 };
  app.setPath('userData', job.profile);
  app.setPath('sessionData', job.profile);
  app.commandLine.appendSwitch('force-device-scale-factor', String(job.request.dpr));
  Object.assign(process.env, { SIMULATOR_DEFAULT_URL: job.request.url, SIMULATOR_ALWAYS_ON_TOP: 'false' });
  watchGuests(probe);
  const watchdog = setTimeout(() => { void finish(job, shotFailure('TIMEOUT', `No frame within ${job.request.timeoutMs} ms.`)); }, job.request.timeoutMs);
  try {
    await finish(job, await capture(job, probe, started));
  } catch (error) {
    clearTimeout(watchdog);
    const failure = error instanceof ShotError ? error.failure : shotFailure('INTERNAL', error instanceof Error ? error.message : String(error));
    log('capture_failed', { code: failure.code, message: failure.message });
    await finish(job, failure);
  }
}

void main().catch(error => { process.stderr.write(String(error) + '\n'); app.exit(1); });
