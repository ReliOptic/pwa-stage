/**
 * Safari 26 top-edge tint, as WebKit decides it (WebKit main, 2026-12-09):
 *  - LocalFrameView::fixedContainerEdges hit-tests the top-centre point, 4px down, and walks up the
 *    ancestors of what it hit looking for a position:fixed / sticky container.
 *  - Container filters: ≥ 0.9 of the viewport wide, > 10px tall, ≤ 1.05× viewport tall, visible
 *    (visibility, opacity ≥ 0.1).
 *  - Colour = the visible background-color found in that lineage; several different colours or a
 *    backdrop-filter => no colour. Alpha ≥ 0.75 counts as opaque, otherwise it is composited over
 *    the page (html/body) background. No colour => the page background fills the area.
 *  - No container at all => the system soft scroll pocket (blur) stays; WebKit captures the page
 *    background for it. Its height, radius and fade live in closed UIKit and are not simulated exactly.
 * When the blur is visible at all (principle, WebKit WKWebViewIOS.mm `_shouldHideTopScrollPocket` + Apple's
 * "scroll edge effect applies where pinned content overlaps scrolling content"): the system soft pocket exists only
 * while page content lies beneath the top inset, and WebKit hides it whenever it draws a colour extension for a
 * fixed container. Home Screen web apps with a translucent status bar always have content beneath; Safari 26 does
 * not paint under the status bar (WebKit bug 306465), so there only scrolled content is beneath.
 * Not implemented: the pixel-strip sampler used when a container has no background-color, the
 * "spans together with adjacent content" rule, and pointer-events-ignoring hit tests.
 */

/** Console prefix the guest watcher reports with and the renderer listens for. */
export const TOP_EDGE_MESSAGE_PREFIX = '__sim:top-edge:';

export type TopEdgeKind = 'fixed' | 'blur';

export interface TopEdgeSample {
  readonly kind: TopEdgeKind;
  /** Solid colour for the status-bar area (kind "fixed"); null for the blur. */
  readonly color: string | null;
  /** The page's html/body background, used as the blur's captured colour. */
  readonly pageBg: string | null;
  /** The page is scrolled, so content now lies beneath the top inset. */
  readonly scrolled: boolean;
}

export interface ProbeElement {
  readonly parentElement: ProbeElement | null;
}

export interface ProbeStyle {
  readonly position: string;
  readonly visibility: string;
  readonly opacity: string;
  readonly backgroundColor: string;
  readonly backdropFilter: string;
}

export interface TopEdgeProbe {
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly scrollY: number;
  readonly elementsAt: (x: number, y: number) => readonly ProbeElement[];
  readonly style: (el: ProbeElement) => ProbeStyle;
  readonly size: (el: ProbeElement) => { readonly width: number; readonly height: number };
  /** [html, body] */
  readonly roots: readonly ProbeElement[];
}

/**
 * Self-contained on purpose: it is serialised with toString() and run inside the guest page, so
 * it must not reference anything outside its own body.
 */
export function sampleTopEdge(p: TopEdgeProbe): TopEdgeSample {
  const parse = (value: string): number[] | null => {
    const m = /^rgba?\(([^)]+)\)$/.exec(String(value).trim());
    if (!m) return null;
    const n = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    if (n.length < 3 || n.some((x) => Number.isNaN(x))) return null;
    return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
  };
  const fmt = (c: number[]): string => `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})`;
  const visible = (c: number[] | null): c is number[] => c !== null && c[3] > 0;
  let pageBg: string | null = null;
  for (const root of p.roots) {
    const c = parse(p.style(root).backgroundColor);
    if (visible(c)) {
      pageBg = c[3] >= 0.75 ? fmt(c) : fmt(c.slice(0, 3).map((v) => v * c[3] + 255 * (1 - c[3])));
      break;
    }
  }
  const scrolled = p.scrollY > 0.5;
  const hit = p.elementsAt(p.innerWidth / 2, 4)[0];
  const colors: number[][] = [];
  let blocked = false;
  for (let el: ProbeElement | null = hit ?? null; el; el = el.parentElement) {
    const st = p.style(el);
    if (st.backdropFilter && st.backdropFilter !== 'none') blocked = true;
    const bg = parse(st.backgroundColor);
    if (visible(bg) && !colors.some((o) => fmt(o) === fmt(bg) && o[3] === bg[3])) colors.push(bg);
    if (st.position !== 'fixed' && st.position !== 'sticky') continue;
    const box = p.size(el);
    const ok =
      st.visibility !== 'hidden' && Number(st.opacity) >= 0.1 &&
      box.width >= p.innerWidth * 0.9 && box.height > 10 && box.height <= p.innerHeight * 1.05;
    if (!ok) { colors.length = 0; blocked = false; continue; }
    if (blocked || colors.length !== 1) return { kind: 'fixed', color: pageBg, pageBg, scrolled };
    const c = colors[0];
    const solid = c[3] >= 0.75 ? fmt(c) : fmt(c.slice(0, 3).map((v) => v * c[3] + 255 * (1 - c[3])));
    return { kind: 'fixed', color: solid, pageBg, scrolled };
  }
  return { kind: 'blur', color: null, pageBg, scrolled };
}

const RGB = /^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/;

/** Validates what the guest page reported; the renderer never trusts it as CSS. */
export function parseTopEdgeSample(json: string): TopEdgeSample | null {
  try {
    const v = JSON.parse(json) as Partial<Record<keyof TopEdgeSample, unknown>>;
    const color = typeof v.color === 'string' && RGB.test(v.color) ? v.color : null;
    const pageBg = typeof v.pageBg === 'string' && RGB.test(v.pageBg) ? v.pageBg : null;
    const scrolled = v.scrolled === true;
    if (v.kind === 'fixed') return { kind: 'fixed', color, pageBg, scrolled };
    if (v.kind === 'blur') return { kind: 'blur', color: null, pageBg, scrolled };
    return null;
  } catch {
    return null;
  }
}

/** rgb(r, g, b) → rgba(r, g, b, a); anything else falls back to the given default. */
export function withAlpha(rgb: string | null, alpha: number, fallback = 'rgba(246, 246, 250, 0.8)'): string {
  return rgb && RGB.test(rgb) ? rgb.replace('rgb(', 'rgba(').replace(')', `, ${alpha})`) : fallback;
}

/** The colour the status-bar area shows: the container tint, else the page background. */
export function topEdgeFill(sample: TopEdgeSample | null): string | null {
  if (!sample) return null;
  return sample.kind === 'fixed' ? sample.color ?? sample.pageBg : sample.pageBg;
}

export type TopEdgeShell = 'safari' | 'standalone' | 'other';

/** Is there page content beneath the top inset (the precondition for the system soft pocket)? */
export function contentUnderTopInset(shell: TopEdgeShell, translucentStatusBar: boolean, scrolled: boolean): boolean {
  if (shell === 'standalone') return translucentStatusBar;
  return shell === 'safari' && scrolled;
}

/** The soft blur shows only with content beneath and no fixed-container colour extension replacing it. */
export function softPocketVisible(sample: TopEdgeSample | null, contentUnder: boolean): boolean {
  return sample !== null && sample.kind === 'blur' && contentUnder;
}
