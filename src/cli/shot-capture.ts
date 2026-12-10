import { setTimeout as delay } from 'node:timers/promises';
import { shotFailure, type ShotErrorCode, type ShotFailure } from './shot-contract';

/** Thrown inside the capture run; carries the typed failure that is written for the launcher. */
export class ShotError extends Error {
  readonly failure: ShotFailure;
  constructor(code: ShotErrorCode, message: string) {
    super(message);
    this.failure = shotFailure(code, message);
  }
}

// Same green the compositor suite uses for its paint round trip (tests/electron/visual.cjs).
export const FENCE_COLOR = '#14df8b';
export const FENCE_ON = `(()=>{const d=document.createElement('div');d.id='__pwa_stage_fence';
d.style.cssText='position:fixed;inset:0;z-index:2147483647;pointer-events:none;background:${FENCE_COLOR}';
document.documentElement.append(d);})()`;
export const FENCE_OFF = `document.getElementById('__pwa_stage_fence')?.remove()`;

/** Counts fence-green pixels in a BGRA bitmap, sampling every `step` pixels in each direction. */
export function countFenceGreen(bitmap: Uint8Array, width: number, height: number, step = 4): number {
  let hits = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const b = bitmap[i], g = bitmap[i + 1], r = bitmap[i + 2], a = bitmap[i + 3];
      if (a > 100 && g > 70 && g > r * 1.5 && g > b * 1.2) hits++;
    }
  }
  return hits;
}

export function sameBitmap(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export async function waitUntil(check: () => Promise<boolean> | boolean, deadlineAt: number, pollMs: number): Promise<boolean> {
  while (Date.now() < deadlineAt) {
    if (await check()) return true;
    await delay(pollMs);
  }
  return false;
}
