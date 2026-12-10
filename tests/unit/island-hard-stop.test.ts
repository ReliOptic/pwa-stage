import { describe, expect, it } from 'vitest';
import { DEVICE_PRESETS } from '../../src/config/device-presets.config';
import { BrowserShellMode } from '../../src/types/simulator.types';
import { HardwareCutoutType, Orientation } from '../../src/types/device.types';
import { computeShellChromeHeights, resolvePageSafeArea, resolveSafeAreaInsets } from '../../src/utils/viewport-math.util';
import type { PwaStatusBarStyle } from '../../src/types/simulator.types';

/*
 * The Dynamic Island is a hard stop: on a real iPhone no page's layout ever starts under it, because the system
 * either draws an opaque status bar above the page or hands the page a safe-area inset that clears the island.
 * For every island preset, every shell and every status bar style, the first point the page can lay content at
 * (shell chrome above it + the page's own safe-area inset) must lie below the island's bottom edge.
 */
const withIsland = DEVICE_PRESETS.filter(
  (p) => p.island && (p.cutoutType === HardwareCutoutType.DYNAMIC_ISLAND || p.cutoutType === HardwareCutoutType.COMPACT_ISLAND)
);
const STYLES: PwaStatusBarStyle[] = ['default', 'black', 'black-translucent'];
const SHELLS = [BrowserShellMode.IOS_SAFARI, BrowserShellMode.IOS_CHROME, BrowserShellMode.PWA_STANDALONE];

describe('Dynamic Island hard stop', () => {
  it('covers the island presets', () => {
    expect(withIsland.length).toBeGreaterThanOrEqual(8);
  });

  for (const preset of withIsland) {
    const island = preset.island!;
    const stop = island.top + island.height;

    for (const shell of SHELLS) for (const style of STYLES) {
      it(`${preset.name} · ${shell} · ${style}: portrait layout starts below the island (${stop}pt)`, () => {
        const raw = resolveSafeAreaInsets(preset, Orientation.PORTRAIT);
        const chrome = computeShellChromeHeights(shell, raw, style);
        const page = resolvePageSafeArea(preset, Orientation.PORTRAIT, shell, style);
        expect(chrome.topBarHeight + page.top).toBeGreaterThanOrEqual(stop);
      });
    }

    it(`${preset.name}: landscape side insets clear the island in every shell`, () => {
      for (const shell of SHELLS) {
        const page = resolvePageSafeArea(preset, Orientation.LANDSCAPE, shell, 'black-translucent');
        expect(Math.min(page.left, page.right), shell).toBeGreaterThanOrEqual(stop);
      }
    });
  }
});
