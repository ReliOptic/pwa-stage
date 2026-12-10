import { describe, expect, it } from 'vitest';
import {
  EXPANDED_MAX_HEIGHT,
  EXPANDED_MIN_HEIGHT,
  clampExpandedHeight,
  nextIslandPresentation,
  resolveCompactSideWidth,
  resolveIslandBox
} from '../../src/utils/island-activity.util';

const idle16 = { width: 124, height: 36, top: 12 };

describe('Dynamic Island geometry (Apple HIG Live Activities table)', () => {
  it('reproduces both published compact widths exactly', () => {
    expect(resolveCompactSideWidth(393)).toBe(52.33);
    expect(resolveCompactSideWidth(430)).toBe(62.33);
  });

  it('interpolates other screen widths between the published rows', () => {
    const w = resolveCompactSideWidth(402);
    expect(w).toBeGreaterThan(52.33);
    expect(w).toBeLessThan(62.33);
  });

  it('expanded is screen width minus 22 (371 on 393, 408 on 430)', () => {
    expect(resolveIslandBox('expanded', idle16, 393).width).toBe(371);
    expect(resolveIslandBox('expanded', idle16, 430).width).toBe(408);
  });

  it('keeps the expanded height inside Apple\'s 84–160 range', () => {
    expect(clampExpandedHeight(10)).toBe(EXPANDED_MIN_HEIGHT);
    expect(clampExpandedHeight(999)).toBe(EXPANDED_MAX_HEIGHT);
    expect(clampExpandedHeight(Number.NaN)).toBe(EXPANDED_MIN_HEIGHT);
    expect(resolveIslandBox('expanded', idle16, 393, 120).height).toBe(120);
  });

  it('compact wraps the sensor housing and stays vertically centred on it', () => {
    const box = resolveIslandBox('compact', idle16, 393);
    expect(box.width).toBeCloseTo(124 + 2 * 52.33, 2);
    expect(box.top + box.height / 2).toBeCloseTo(idle16.top + idle16.height / 2, 5);
  });

  it('idle returns the hardware island unchanged, fully rounded', () => {
    expect(resolveIslandBox('idle', idle16, 393)).toEqual({ ...idle16, radius: 18 });
  });

  it('cycles idle → compact → expanded → idle', () => {
    expect(nextIslandPresentation('idle')).toBe('compact');
    expect(nextIslandPresentation('compact')).toBe('expanded');
    expect(nextIslandPresentation('expanded')).toBe('idle');
  });
});
