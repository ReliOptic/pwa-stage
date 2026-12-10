/**
 * Dynamic Island presentation geometry.
 *
 * Source: Apple HIG "Live Activities > Specifications > iOS dimensions" (points).
 *   393pt-wide screen: compact 52.33×36.67, expanded 371×(84–160)
 *   430pt-wide screen: compact 62.33×36.67, expanded 408×(84–160)
 * Interpretations (not stated by Apple, marked INFERRED):
 *   - the compact figure is per side (leading / trailing) around the sensor housing  [INFERRED]
 *   - other screen widths interpolate linearly between the two published points       [INFERRED]
 *   - expanded width = screen width − 22 (matches both published rows)                [INFERRED]
 *   - expanded corner radius 44 is a visual approximation, not an Apple figure        [APPROX]
 */

export type IslandPresentation = 'idle' | 'compact' | 'expanded';

export interface IslandRect {
  readonly width: number;
  readonly height: number;
  readonly top: number;
}

export interface IslandBox extends IslandRect {
  readonly radius: number;
}

export const EXPANDED_MIN_HEIGHT = 84;
export const EXPANDED_MAX_HEIGHT = 160;
export const EXPANDED_SAMPLE_HEIGHT = 110;
const COMPACT_HEIGHT = 36.67;
const EXPANDED_RADIUS = 44;
const EXPANDED_SIDE_MARGIN = 11;
const REF_SMALL = { screen: 393, side: 52.33 } as const;
const REF_LARGE = { screen: 430, side: 62.33 } as const;

export function resolveCompactSideWidth(screenWidth: number): number {
  const t = (screenWidth - REF_SMALL.screen) / (REF_LARGE.screen - REF_SMALL.screen);
  const side = REF_SMALL.side + t * (REF_LARGE.side - REF_SMALL.side);
  return Math.round(side * 100) / 100;
}

export function clampExpandedHeight(height: number): number {
  if (!Number.isFinite(height)) return EXPANDED_MIN_HEIGHT;
  return Math.min(EXPANDED_MAX_HEIGHT, Math.max(EXPANDED_MIN_HEIGHT, height));
}

export function resolveIslandBox(
  presentation: IslandPresentation,
  idle: IslandRect,
  screenWidth: number,
  expandedHeight: number = EXPANDED_SAMPLE_HEIGHT
): IslandBox {
  if (presentation === 'compact') {
    const height = Math.max(idle.height, COMPACT_HEIGHT);
    return {
      width: idle.width + 2 * resolveCompactSideWidth(screenWidth),
      height,
      top: idle.top - (height - idle.height) / 2,
      radius: height / 2
    };
  }
  if (presentation === 'expanded') {
    return {
      width: screenWidth - 2 * EXPANDED_SIDE_MARGIN,
      height: clampExpandedHeight(expandedHeight),
      top: idle.top,
      radius: EXPANDED_RADIUS
    };
  }
  return { ...idle, radius: idle.height / 2 };
}

const NEXT: Readonly<Record<IslandPresentation, IslandPresentation>> = {
  idle: 'compact',
  compact: 'expanded',
  expanded: 'idle'
};

export function nextIslandPresentation(current: IslandPresentation): IslandPresentation {
  return NEXT[current];
}
