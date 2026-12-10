import { describe, expect, it } from 'vitest';
import {
  contentUnderTopInset,
  softPocketVisible,
  ProbeElement,
  ProbeStyle,
  parseTopEdgeSample,
  sampleTopEdge,
  topEdgeFill,
  withAlpha
} from '../../src/utils/top-edge-tint.util';
import { buildTopEdgeWatcher } from '../../src/services/top-edge-script';

interface Node extends ProbeElement {
  parentElement: Node | null;
  style: Partial<ProbeStyle>;
  box: { width: number; height: number };
}

const BASE: ProbeStyle = { position: 'static', visibility: 'visible', opacity: '1', backgroundColor: 'rgba(0, 0, 0, 0)', backdropFilter: 'none' };
const node = (parent: Node | null, style: Partial<ProbeStyle> = {}, box = { width: 393, height: 600 }): Node =>
  ({ parentElement: parent, style, box });

function sample(hit: Node | null, html: Node, body: Node, scrollY = 0) {
  return sampleTopEdge({
    innerWidth: 393,
    innerHeight: 852,
    scrollY,
    elementsAt: () => (hit ? [hit] : []),
    style: (el) => ({ ...BASE, ...(el as Node).style }),
    size: (el) => (el as Node).box,
    roots: [html, body]
  });
}

const html = node(null, { backgroundColor: 'rgb(250, 250, 250)' });
const body = node(html, {});
const header = (style: Partial<ProbeStyle>, box = { width: 393, height: 64 }) => node(body, { position: 'fixed', ...style }, box);

describe('Safari 26 top-edge tint (WebKit fixedContainerEdges rules)', () => {
  it('takes the colour of a full-width fixed header', () => {
    const h = header({ backgroundColor: 'rgb(10, 100, 200)' });
    expect(sample(node(h), html, body)).toEqual({ kind: 'fixed', color: 'rgb(10, 100, 200)', pageBg: 'rgb(250, 250, 250)', scrolled: false });
  });

  it('also accepts a sticky header and a colour set on the hit child', () => {
    const h = header({ position: 'sticky' });
    const child = node(h, { backgroundColor: 'rgb(1, 2, 3)' });
    expect(sample(child, html, body).color).toBe('rgb(1, 2, 3)');
  });

  it('with no fixed container the soft blur stays, captured from the page background', () => {
    expect(sample(node(body), html, body)).toEqual({ kind: 'blur', color: null, pageBg: 'rgb(250, 250, 250)', scrolled: false });
    expect(sample(null, html, body).kind).toBe('blur');
  });

  it('rejects containers that are too narrow, too short, too tall, hidden or faint', () => {
    for (const h of [
      header({ backgroundColor: 'rgb(9, 9, 9)' }, { width: 300, height: 64 }),
      header({ backgroundColor: 'rgb(9, 9, 9)' }, { width: 393, height: 10 }),
      header({ backgroundColor: 'rgb(9, 9, 9)' }, { width: 393, height: 900 }),
      header({ backgroundColor: 'rgb(9, 9, 9)', visibility: 'hidden' }),
      header({ backgroundColor: 'rgb(9, 9, 9)', opacity: '0.05' })
    ]) {
      expect(sample(node(h), html, body).kind).toBe('blur');
    }
  });

  it('a backdrop-filter or conflicting colours give a fixed edge without a colour: page background fills', () => {
    const glass = header({ backgroundColor: 'rgba(255, 255, 255, 0.5)', backdropFilter: 'blur(10px)' });
    expect(sample(node(glass), html, body)).toEqual({ kind: 'fixed', color: 'rgb(250, 250, 250)', pageBg: 'rgb(250, 250, 250)', scrolled: false });
    const h = header({ backgroundColor: 'rgb(1, 1, 1)' });
    const inner = node(h, { backgroundColor: 'rgb(200, 0, 0)' });
    expect(sample(inner, html, body).color).toBe('rgb(250, 250, 250)');
  });

  it('alpha ≥ 0.75 is opaque; lower alpha is composited over white-backed colour', () => {
    expect(sample(node(header({ backgroundColor: 'rgba(0, 0, 0, 0.8)' })), html, body).color).toBe('rgb(0, 0, 0)');
    expect(sample(node(header({ backgroundColor: 'rgba(0, 0, 0, 0.5)' })), html, body).color).toBe('rgb(128, 128, 128)');
  });

  it('the injected watcher embeds the sampler and reports with the shared prefix', () => {
    const script = buildTopEdgeWatcher();
    expect(script).toContain('function sampleTopEdge');
    expect(script).toContain('__sim:top-edge:');
    expect(() => new Function(script)).not.toThrow();
  });

  it('validates what the page reports and only ever returns plain rgb() colours', () => {
    expect(parseTopEdgeSample('{"kind":"fixed","color":"rgb(1, 2, 3)","pageBg":null}')).toEqual({ kind: 'fixed', color: 'rgb(1, 2, 3)', pageBg: null, scrolled: false });
    expect(parseTopEdgeSample('{"kind":"fixed","color":"red; background:url(x)","pageBg":null}')?.color).toBeNull();
    expect(parseTopEdgeSample('not json')).toBeNull();
    expect(parseTopEdgeSample('{"kind":"other"}')).toBeNull();
  });

  it('fill / alpha helpers', () => {
    expect(topEdgeFill({ kind: 'blur', color: null, pageBg: 'rgb(1, 2, 3)', scrolled: false })).toBe('rgb(1, 2, 3)');
    expect(topEdgeFill(null)).toBeNull();
    expect(withAlpha('rgb(1, 2, 3)', 0.5)).toBe('rgba(1, 2, 3, 0.5)');
    expect(withAlpha('nonsense', 0.5)).toMatch(/^rgba\(/);
  });

  it('reports whether the page is scrolled', () => {
    expect(sample(node(body), html, body, 120).scrolled).toBe(true);
    expect(sample(node(body), html, body, 0).scrolled).toBe(false);
  });
});

describe('when the soft blur exists at all (not every app gets it)', () => {
  const none = { kind: 'blur', color: null, pageBg: null, scrolled: false } as const;
  const tinted = { kind: 'fixed', color: 'rgb(1, 2, 3)', pageBg: null, scrolled: false } as const;

  it('needs page content beneath the top inset', () => {
    expect(contentUnderTopInset('standalone', true, false)).toBe(true);
    expect(contentUnderTopInset('standalone', false, false)).toBe(false); // opaque status bar: page starts below it
    expect(contentUnderTopInset('safari', false, false)).toBe(false); // Safari 26 does not paint under the status bar
    expect(contentUnderTopInset('safari', false, true)).toBe(true); // ...until content is scrolled beneath it
  });

  it('is replaced by a colour extension whenever a fixed container gives one', () => {
    expect(softPocketVisible(none, true)).toBe(true);
    expect(softPocketVisible(tinted, true)).toBe(false);
    expect(softPocketVisible(none, false)).toBe(false);
    expect(softPocketVisible(null, true)).toBe(false);
  });
});
