import { logStructured } from '../utils/logger.util';
import type { SafeAreaInsets } from '../types/device.types';

type Send = (method: string, params?: Record<string, unknown>) => Promise<unknown>;

/** Reads the safe-area top the page itself receives, the number every well-built header is laid out against. */
const READ_TOP = `(() => { const r = document.documentElement; if (!r) return null; const p = document.createElement('div');
  p.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;height:env(safe-area-inset-top)'; r.appendChild(p);
  const h = p.getBoundingClientRect().height; p.remove(); return h; })()`;

function insetsParams(i: SafeAreaInsets): Record<string, unknown> {
  return { insets: { top: i.top, bottom: i.bottom, left: i.left, right: i.right, topMax: i.top, bottomMax: i.bottom, leftMax: i.left, rightMax: i.right } };
}

async function readTop(send: Send): Promise<number | null> {
  const res = (await send('Runtime.evaluate', { expression: READ_TOP, returnByValue: true }).catch(() => null)) as
    { result?: { value?: unknown } } | null;
  const v = res?.result?.value;
  return typeof v === 'number' ? v : null;
}

/**
 * The Dynamic Island is a hard stop: a page must never be told it may draw under it. Setting the override can
 * fail without an exception reaching the caller, so read back what the page actually gets, re-send once, and
 * log loudly if it still differs. Returns true when the page's safe-area top is the intended one (or unreadable,
 * for example before a document exists).
 */
export async function verifySafeAreaDelivery(send: Send, intended: SafeAreaInsets, context: Record<string, unknown>): Promise<boolean> {
  const first = await readTop(send);
  if (first === null || Math.abs(first - intended.top) < 0.5) return true;
  logStructured('warn', 'emulation.service', 'safe_area_redelivered', { ...context, intended: intended.top, seen: first });
  await send('Emulation.setSafeAreaInsetsOverride', insetsParams(intended)).catch(() => undefined);
  const second = await readTop(send);
  if (second === null || Math.abs(second - intended.top) < 0.5) return true;
  logStructured('error', 'emulation.service', 'safe_area_mismatch', { ...context, intended: intended.top, seen: second });
  return false;
}
