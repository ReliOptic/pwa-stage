import type { PwaCheck } from '../types/pwa.types';

export interface LayoutReading {
  viewportWidth: number;
  overflow: number;
  overflowing: string[];
  fixedInBands: string[];
  /** The safe-area top the page itself received (env(safe-area-inset-top)). */
  envTop?: number;
  /** Visible text or controls whose box overlaps the Dynamic Island. */
  underIsland?: string[];
}

/** The Dynamic Island's box in viewport points (portrait), the hard stop for any layout. */
export interface IslandBox { left: number; top: number; right: number; bottom: number }

/**
 * Read-only: measures the page, changes nothing. The insets come from the device preset
 * (Node side), so no probe element or style is added to the page under test.
 */
export function layoutProbeExpression(insets: { top: number; bottom: number }, island?: IslandBox): string {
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
  const isl = ${island ? JSON.stringify(island) : 'null'};
  const hasText = el => Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());
  const full = /^(IFRAME|CANVAS|VIDEO|IMG|SVG)$/i;
  // What the eye sees: a control's own box, but only the glyphs of text (a padded header's box may reach the island
  // while its text starts below it).
  const inkRects = el => {
    if (el.matches(tappable)) return [el.getBoundingClientRect()];
    const rects = [];
    el.childNodes.forEach(n => { if (n.nodeType === 3 && n.textContent.trim()) { const g = document.createRange(); g.selectNodeContents(n); rects.push(...Array.from(g.getClientRects())); } });
    return rects;
  };
  const underIsland = isl ? all.filter(el => !full.test(el.tagName) && (hasText(el) || el.matches(tappable)) && visible(el)).filter(el =>
    inkRects(el).some(r => r.width > 0 && r.height > 0 && r.right > isl.left && r.left < isl.right && r.bottom > isl.top && r.top < isl.bottom)
  ).slice(0, 5).map(name) : [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;height:env(safe-area-inset-top)';
  doc.appendChild(probe); const envTop = probe.getBoundingClientRect().height; probe.remove();
  return {viewportWidth: vw, overflow, overflowing, fixedInBands, envTop, underIsland};
})()`;
}

export interface PageSignals { consoleErrors: string[]; failedRequests: string[] }

export function layoutChecks(reading: LayoutReading, signals: PageSignals, insets: { top: number; bottom: number }, island?: IslandBox): PwaCheck[] {
  const checks: PwaCheck[] = [];
  if (island) checks.push(islandCheck(reading, insets));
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

/** Separates a simulator that delivered the wrong inset (its defect) from a page that ignores the inset it got (the page's). */
function islandCheck(reading: LayoutReading, insets: { top: number }): PwaCheck {
  if (typeof reading.envTop === 'number' && Math.abs(reading.envTop - insets.top) > 0.5)
    return {id: 'island', level: 'fail', title: 'Simulator gave the page the wrong safe area',
      detail: 'The page reads env(safe-area-inset-top) = ' + reading.envTop + 'pt, the device has ' + insets.top +
        'pt. Content can land under the Dynamic Island; this is a simulator fault, not the page.'};
  if (reading.underIsland?.length)
    return {id: 'island', level: 'warn', title: 'Content under the Dynamic Island',
      detail: reading.underIsland.join(', ') + ' overlap the island although the page received the right safe area (' + insets.top +
        'pt). Pad the top with env(safe-area-inset-top); on a real iPhone this is covered too.'};
  return {id: 'island', level: 'pass', title: 'Nothing under the Dynamic Island', detail: 'Safe-area top ' + insets.top + 'pt.'};
}

/**
 * The island's box for this preset in portrait, or undefined when there is none to avoid (landscape is not probed).
 * `pageTop` is where the page's top edge sits on the screen: 0 when it runs under the status bar, the status bar's
 * height when an opaque bar sits above it. The box is returned in the page's own coordinates, which is what
 * getBoundingClientRect() reports; a page that starts below the bar can never reach the island.
 */
export function islandBox(
  preset: { readonly width: number; readonly island?: { readonly width: number; readonly height: number; readonly top: number } },
  orientation: string,
  pageTop = 0
): IslandBox | undefined {
  if (!preset.island || orientation !== 'portrait') return undefined;
  const left = (preset.width - preset.island.width) / 2;
  return {left, top: preset.island.top - pageTop, right: left + preset.island.width, bottom: preset.island.top + preset.island.height - pageTop};
}
