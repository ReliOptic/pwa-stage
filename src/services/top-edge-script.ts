import { sampleTopEdge, TOP_EDGE_MESSAGE_PREFIX } from '../utils/top-edge-tint.util';

/**
 * Guest-page watcher: samples the top edge the way WebKit does (see top-edge-tint.util) and
 * reports changes through console.debug. Re-samples after scroll, resize, DOM/style changes and
 * transitions, debounced; WebKit on iPhone also keeps re-sampling after the user has scrolled.
 */
export function buildTopEdgeWatcher(): string {
  return `(() => {
  const sample = ${sampleTopEdge.toString()};
  const probe = () => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    scrollY: window.scrollY,
    elementsAt: (x, y) => document.elementsFromPoint(x, y),
    style: (el) => {
      const s = getComputedStyle(el);
      return {
        position: s.position, visibility: s.visibility, opacity: s.opacity,
        backgroundColor: s.backgroundColor, backdropFilter: s.backdropFilter || s.webkitBackdropFilter || 'none'
      };
    },
    size: (el) => { const r = el.getBoundingClientRect(); return { width: r.width, height: r.height }; },
    roots: [document.documentElement, document.body].filter(Boolean)
  });
  let last = '';
  let timer = 0;
  const report = () => {
    timer = 0;
    let json;
    try { json = JSON.stringify(sample(probe())); } catch { return; }
    if (json !== last) { last = json; console.debug('${TOP_EDGE_MESSAGE_PREFIX}' + json); }
  };
  const schedule = () => { if (!timer) timer = window.setTimeout(report, 120); };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('load', schedule);
  document.addEventListener('transitionend', schedule, true);
  document.addEventListener('animationend', schedule, true);
  document.addEventListener('DOMContentLoaded', schedule);
  new MutationObserver(schedule).observe(document, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class']
  });
  schedule();
})()`;
}
