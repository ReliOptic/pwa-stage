import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  PAGE_INSPECTION_EXPRESSION,
  evaluatePwaChecks,
  sanitizePageInspection
} from '../../src/services/page-inspector';
import { evaluateIos273Checks, optsOutOfAdaptiveDarkMode } from '../../src/utils/ios27-3-checks.util';
import { PageColorScheme, PageInspection } from '../../src/types/pwa.types';

const BASE_RAW = {
  url: 'https://app.example.com/',
  title: 'Example',
  isSecureContext: true,
  viewportContent: 'width=device-width, initial-scale=1',
  themeColor: null,
  bodyBackground: null,
  appleCapable: null,
  appleStatusBarStyle: null,
  appleTitle: null,
  appleTouchIcon: null,
  appleTouchIconSizes: null,
  hasStartupImage: false,
  manifestHref: null,
  manifest: null,
  manifestError: null,
  serviceWorker: 'none'
};

function inspection(colorScheme?: PageColorScheme | null, viewportContent = BASE_RAW.viewportContent): PageInspection {
  const sanitized = sanitizePageInspection({ ...BASE_RAW, viewportContent, colorScheme });
  if (!sanitized) throw new Error('fixture must sanitize');
  return sanitized;
}

const scheme = (over: Partial<PageColorScheme>): PageColorScheme => ({ meta: null, root: 'normal', darkStyles: false, ...over });
const ids = (insp: PageInspection): string[] => evaluatePwaChecks(insp).map((c) => c.id);

describe('Adaptive Dark Mode check (Safari 27.3)', () => {
  it('treats color-scheme: only light as an opt-out, from CSS or the meta tag', () => {
    expect(optsOutOfAdaptiveDarkMode(scheme({ root: 'only light' }))).toBe(true);
    expect(optsOutOfAdaptiveDarkMode(scheme({ meta: 'only light' }))).toBe(true);
    expect(optsOutOfAdaptiveDarkMode(scheme({ root: 'light' }))).toBe(false);
    expect(optsOutOfAdaptiveDarkMode(scheme({ root: 'light dark' }))).toBe(false);
  });

  it('reports an opt-out as info', () => {
    const [check] = evaluateIos273Checks(inspection(scheme({ root: 'only light' })), {});
    expect(check).toMatchObject({ id: 'adaptive-dark-mode', level: 'info', title: 'Adaptive Dark Mode: opted out' });
  });

  it('passes a page that declares dark support in any of the three ways', () => {
    for (const s of [scheme({ root: 'light dark' }), scheme({ meta: 'light dark' }), scheme({ darkStyles: true })]) {
      expect(evaluateIos273Checks(inspection(s), {})[0]).toMatchObject({ id: 'adaptive-dark-mode', level: 'pass' });
    }
  });

  it('warns that a page with no dark support may be darkened, and says the simulator cannot render it', () => {
    const [check] = evaluateIos273Checks(inspection(scheme({})), {});
    expect(check?.title).toBe('Adaptive Dark Mode may darken this page');
    expect(check?.detail).toContain('does not render Adaptive Dark Mode');
  });

  it('adds nothing when the inspection has no colour-scheme data', () => {
    expect(evaluateIos273Checks(inspection(undefined), {})).toEqual([]);
  });

  it('is part of the Web App Check', () => {
    expect(ids(inspection(scheme({ darkStyles: true })))).toContain('adaptive-dark-mode');
  });
});

describe('interactive-widget check (Safari 27.3)', () => {
  const run = (content: string) => evaluateIos273Checks(inspection(null), { 'interactive-widget': content });

  it('passes resizes-visual, which the simulator keyboard emulates', () => {
    expect(run('resizes-visual')[0]).toMatchObject({ id: 'interactive-widget', level: 'pass' });
  });

  it('says resizes-content and overlays-content are supported by Safari but not emulated', () => {
    for (const value of ['resizes-content', 'overlays-content']) {
      const [check] = run(value);
      expect(check).toMatchObject({ id: 'interactive-widget', level: 'info' });
      expect(check?.detail).toContain('only emulates the default');
    }
  });

  it('warns on an unknown value and stays silent when the key is absent', () => {
    expect(run('resize-everything')[0]?.level).toBe('warn');
    expect(evaluateIos273Checks(inspection(null), {})).toEqual([]);
  });

  it('reads the key from the real viewport meta', () => {
    const found = evaluatePwaChecks(inspection(null, 'width=device-width, interactive-widget=overlays-content'))
      .find((c) => c.id === 'interactive-widget');
    expect(found?.title).toBe('interactive-widget=overlays-content');
  });
});

describe('sanitizePageInspection colour scheme', () => {
  it('keeps only well-formed fields and bounds strings', () => {
    const out = sanitizePageInspection({ ...BASE_RAW, colorScheme: { meta: 'x'.repeat(500), root: 7, darkStyles: 'yes' } });
    expect(out?.colorScheme).toEqual({ meta: 'x'.repeat(64), root: null, darkStyles: false });
  });

  it('tolerates a missing or non-object value', () => {
    expect(sanitizePageInspection({ ...BASE_RAW })?.colorScheme).toBeNull();
    expect(sanitizePageInspection({ ...BASE_RAW, colorScheme: 'dark' })?.colorScheme).toBeNull();
  });
});

describe('page inspection script', () => {
  interface FakeSheet { media?: { mediaText: string }; cssRules: (() => unknown) | Array<{ media?: { mediaText: string } }> }

  async function inspectPage(opts: { sheets: FakeSheet[]; rootScheme: string; metaScheme?: string }): Promise<unknown> {
    const metaScheme = opts.metaScheme ?? null;
    const doc = {
      baseURI: 'https://app.example.com/', title: 'T', body: null, styleSheets: opts.sheets,
      documentElement: { lang: 'en' },
      querySelector: (sel: string) => (sel === 'meta[name="color-scheme"]' && metaScheme ? { getAttribute: () => metaScheme } : null),
      querySelectorAll: () => []
    };
    const sandbox = {
      document: doc, URL, Intl, AbortController, setTimeout, clearTimeout,
      location: { href: 'https://app.example.com/' }, isSecureContext: true,
      navigator: { language: 'en-US' }, matchMedia: () => ({ matches: false }),
      getComputedStyle: () => ({ backgroundColor: 'rgba(0, 0, 0, 0)', direction: 'ltr', colorScheme: opts.rootScheme }),
      innerWidth: 390, innerHeight: 844, visualViewport: { width: 390, height: 844, scale: 1 },
      screen: { width: 390, height: 844 }, devicePixelRatio: 3
    };
    return (await runInNewContext(PAGE_INSPECTION_EXPRESSION, { ...sandbox, window: sandbox })) as unknown;
  }

  const dark = { media: { mediaText: '(prefers-color-scheme: dark)' } };

  it('finds a dark rule in a readable stylesheet and reads the root colour scheme', async () => {
    const raw = (await inspectPage({ sheets: [{ cssRules: [{}, dark] }], rootScheme: 'light dark' })) as { colorScheme: PageColorScheme };
    expect(raw.colorScheme).toEqual({ meta: null, root: 'light dark', darkStyles: true });
  });

  it('finds a dark media attribute on the sheet itself', async () => {
    const raw = (await inspectPage({ sheets: [{ ...dark, cssRules: [] }], rootScheme: 'normal' })) as { colorScheme: PageColorScheme };
    expect(raw.colorScheme.darkStyles).toBe(true);
  });

  it('survives a cross-origin stylesheet whose rules throw', async () => {
    const blocked: FakeSheet = {
      get cssRules(): never { throw new Error('SecurityError'); }
    } as unknown as FakeSheet;
    const raw = (await inspectPage({ sheets: [blocked, { cssRules: [{}] }], rootScheme: 'only light', metaScheme: 'only light' })) as { colorScheme: PageColorScheme };
    expect(raw.colorScheme).toEqual({ meta: 'only light', root: 'only light', darkStyles: false });
  });
});
