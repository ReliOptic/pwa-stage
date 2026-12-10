import { PageColorScheme, PageInspection, PwaCheck } from '../types/pwa.types';

/**
 * Web App Check items for what Safari 27.3 (beta, build 20626.1.29, Apple release notes
 * dated 2026-12-07) adds for web developers on iPhone. Only behaviour Apple states is
 * encoded here; see docs/ios-27-3-audit.md for what is deliberately not emulated.
 */

const INTERACTIVE_WIDGET_VALUES = ['resizes-visual', 'resizes-content', 'overlays-content'] as const;

function words(value: string | null | undefined): string[] {
  return (value ?? '').toLowerCase().split(/\s+/).filter(Boolean);
}

/** Apple: pages that specify `color-scheme: only light` are excluded from Adaptive Dark Mode. */
export function optsOutOfAdaptiveDarkMode(scheme: PageColorScheme): boolean {
  const isOnlyLight = (value: string | null): boolean => {
    const w = words(value);
    return w.includes('only') && w.includes('light') && !w.includes('dark');
  };
  return isOnlyLight(scheme.root) || isOnlyLight(scheme.meta);
}

function hasNativeDark(scheme: PageColorScheme): boolean {
  return words(scheme.root).includes('dark') || words(scheme.meta).includes('dark') || scheme.darkStyles;
}

function adaptiveDarkModeCheck(scheme: PageColorScheme): PwaCheck {
  if (optsOutOfAdaptiveDarkMode(scheme)) {
    return {
      id: 'adaptive-dark-mode',
      level: 'info',
      title: 'Adaptive Dark Mode: opted out',
      detail: 'color-scheme: only light — Safari 27.3 will not darken this page. Light-only pages stay light for users who try Adaptive Dark Mode.'
    };
  }
  if (hasNativeDark(scheme)) {
    return {
      id: 'adaptive-dark-mode',
      level: 'pass',
      title: 'Adaptive Dark Mode: page has its own dark theme',
      detail: 'Safari 27.3 targets bright pages without native dark mode; this page declares dark support.'
    };
  }
  return {
    id: 'adaptive-dark-mode',
    level: 'info',
    title: 'Adaptive Dark Mode may darken this page',
    detail: 'No dark support declared. In iOS 27.3 (beta) Safari can offer to darken a bright page. Ship a dark theme, or set color-scheme: only light to opt out. This simulator does not render Adaptive Dark Mode; check it on a device or in Xcode. Only stylesheets the page lets us read were scanned.'
  };
}

function interactiveWidgetCheck(viewportMeta: Readonly<Record<string, string>>): PwaCheck | null {
  const declared = viewportMeta['interactive-widget'];
  if (declared === undefined) return null;
  if (!(INTERACTIVE_WIDGET_VALUES as readonly string[]).includes(declared)) {
    return {
      id: 'interactive-widget',
      level: 'warn',
      title: `interactive-widget=${declared || '(empty)'}`,
      detail: `Not a known value (${INTERACTIVE_WIDGET_VALUES.join(', ')}); Safari 27.3 ignores it and uses the default.`
    };
  }
  const emulated = declared === 'resizes-visual';
  return {
    id: 'interactive-widget',
    level: emulated ? 'pass' : 'info',
    title: `interactive-widget=${declared}`,
    detail: emulated
      ? 'Safari 27.3 supports this key. resizes-visual matches how this simulator\'s keyboard behaves: the layout viewport stays put and only visualViewport shrinks.'
      : 'Safari 27.3 supports this key, but this simulator\'s keyboard only emulates the default resizes-visual behaviour. Verify the keyboard layout on a device or in Xcode.'
  };
}

/** `viewportMeta` is the parsed `<meta name="viewport">` (lower-cased keys and values). */
export function evaluateIos273Checks(
  insp: PageInspection,
  viewportMeta: Readonly<Record<string, string>>
): PwaCheck[] {
  const checks: PwaCheck[] = [];
  if (insp.colorScheme) checks.push(adaptiveDarkModeCheck(insp.colorScheme));
  const widget = interactiveWidgetCheck(viewportMeta);
  if (widget) checks.push(widget);
  return checks;
}
