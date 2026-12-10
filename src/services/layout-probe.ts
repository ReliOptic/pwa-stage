import type { PwaCheck } from '../types/pwa.types';

export interface LayoutReading {
  viewportWidth: number;
  overflow: number;
  overflowing: string[];
  fixedInBands: string[];
}

/**
 * Read-only: measures the page, changes nothing. The insets come from the device preset
 * (Node side), so no probe element or style is added to the page under test.
 */
export function layoutProbeExpression(insets: { top: number; bottom: number }): string {
  return `(() => {
  const doc = document.documentElement, vw = doc.clientWidth, vh = innerHeight;
  const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
    (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  const visible = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const clipped = el => { for (let p = el.parentElement; p && p !== doc; p = p.parentElement)
    if (/(hidden|auto|scroll|clip)/.test(getComputedStyle(p).overflowX)) return true; return false; };
  const fixedAncestor = el => { for (let p = el; p && p !== doc; p = p.parentElement) {
    const pos = getComputedStyle(p).position; if (pos === 'fixed' || pos === 'sticky') return pos === 'fixed'; } return false; };
  const all = Array.from(document.querySelectorAll('body *')).slice(0, 4000);
  const overflow = Math.max(doc.scrollWidth, document.body ? document.body.scrollWidth : 0) - vw;
  const overflowing = overflow > 1 ? all.filter(el => { const r = el.getBoundingClientRect();
    return (r.right > vw + 1 || r.left < -1) && visible(el) && !clipped(el); }).slice(0, 5)
    .map(el => name(el) + ' ' + Math.round(el.getBoundingClientRect().width) + 'pt') : [];
  const top = ${Number(insets.top) || 0}, bottom = ${Number(insets.bottom) || 0};
  const tappable = 'a[href],button,input,select,textarea,summary,[role=button],[tabindex]';
  const fixedInBands = (top || bottom) ? all.filter(el => el.matches(tappable) && visible(el) && fixedAncestor(el)).filter(el => {
    const r = el.getBoundingClientRect();
    return (top && r.top < top && r.bottom > 0) || (bottom && r.bottom > vh - bottom && r.top < vh);
  }).slice(0, 5).map(name) : [];
  return {viewportWidth: vw, overflow, overflowing, fixedInBands};
})()`;
}

export interface PageSignals { consoleErrors: string[]; failedRequests: string[] }

export function layoutChecks(reading: LayoutReading, signals: PageSignals, insets: { top: number; bottom: number }): PwaCheck[] {
  const checks: PwaCheck[] = [];
  checks.push(reading.overflow > 1
    ? {id: 'overflow', level: 'fail', title: 'Page scrolls sideways',
      detail: 'Content is ' + Math.round(reading.overflow) + 'pt wider than the ' + reading.viewportWidth + 'pt viewport' +
        (reading.overflowing.length ? ': ' + reading.overflowing.join(', ') : '') + '.'}
    : {id: 'overflow', level: 'pass', title: 'No sideways scroll', detail: 'Fits the ' + reading.viewportWidth + 'pt viewport.'});
  checks.push(reading.fixedInBands.length
    ? {id: 'safe-area', level: 'warn', title: 'Fixed controls under the system UI',
      detail: reading.fixedInBands.join(', ') + ' sit inside the ' + (insets.top ? 'top ' + insets.top + 'pt' : '') +
        (insets.top && insets.bottom ? ' / ' : '') + (insets.bottom ? 'bottom ' + insets.bottom + 'pt' : '') + ' safe area. Pad with env(safe-area-inset-*).'}
    : {id: 'safe-area', level: 'pass', title: 'Fixed controls clear of the safe area',
      detail: insets.top || insets.bottom ? 'Top ' + insets.top + 'pt, bottom ' + insets.bottom + 'pt.' : 'No inset to avoid on this device.'});
  checks.push(signals.consoleErrors.length
    ? {id: 'console', level: 'warn', title: signals.consoleErrors.length + ' console error' + (signals.consoleErrors.length > 1 ? 's' : ''),
      detail: signals.consoleErrors.join(' | ')}
    : {id: 'console', level: 'pass', title: 'No console errors', detail: ''});
  if (signals.failedRequests.length)
    checks.push({id: 'requests', level: 'warn', title: signals.failedRequests.length + ' failed request' + (signals.failedRequests.length > 1 ? 's' : ''),
      detail: signals.failedRequests.join(' | ')});
  return checks;
}
