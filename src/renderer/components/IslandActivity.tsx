import React, { useEffect, useState } from 'react';

import { cycleIslandPresentation, setIslandPresentation, useIslandPresentation } from '../sim-events';
import { IslandRect, resolveIslandBox } from '../../utils/island-activity.util';
import { Orientation } from '../../types/device.types';

export interface IslandActivityProps {
  readonly island: IslandRect;
  readonly screenWidth: number;
  readonly orientation: Orientation;
}

const SAMPLE_TOTAL_SECONDS = 300;

function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** A sample countdown so the compact / expanded states show moving content. */
function useSampleCountdown(running: boolean): number {
  const [left, setLeft] = useState<number>(SAMPLE_TOTAL_SECONDS);
  useEffect((): (() => void) | void => {
    if (!running) return;
    const timer = window.setInterval((): void => {
      setLeft((v: number): number => (v <= 1 ? SAMPLE_TOTAL_SECONDS : v - 1));
    }, 1000);
    return (): void => window.clearInterval(timer);
  }, [running]);
  return left;
}

/**
 * Simulated Live Activity in the Dynamic Island: idle → compact → expanded.
 * Sizes follow Apple's HIG table (see island-activity.util). The activity itself
 * is a sample timer; it exists so layouts around the island can be judged, not to
 * mimic any particular app. Portrait only: landscape uses Apple's "limited width"
 * layout (28pt circle), which is not simulated.
 */
export function IslandActivity(props: IslandActivityProps): React.ReactElement | null {
  const presentation = useIslandPresentation();
  const left = useSampleCountdown(presentation !== 'idle');
  if (props.orientation !== Orientation.PORTRAIT) return null;

  const box = resolveIslandBox(presentation, props.island, props.screenWidth);
  const active = presentation !== 'idle';
  const progress = 1 - left / SAMPLE_TOTAL_SECONDS;
  return (
    <div
      className={`island-activity island-activity-${presentation}`}
      role="button"
      aria-label={`Dynamic Island, ${presentation}`}
      aria-expanded={presentation === 'expanded'}
      style={{
        width: `${box.width}px`,
        height: `${box.height}px`,
        top: `${box.top}px`,
        borderRadius: `${box.radius}px`,
        opacity: active ? 1 : 0,
        pointerEvents: active ? 'auto' : 'none'
      }}
      onClick={(): void => setIslandPresentation(presentation === 'compact' ? 'expanded' : 'compact')}
      onContextMenu={(event: React.MouseEvent): void => {
        event.preventDefault();
        cycleIslandPresentation();
      }}
    >
      <div className="island-activity-compact-row">
        <span className="island-activity-glyph" />
        <span className="island-activity-time">{formatClock(left)}</span>
      </div>
      <div className="island-activity-expanded-body">
        <div className="island-activity-title">
          <span className="island-activity-glyph" />
          <span>Timer</span>
        </div>
        <div className="island-activity-big">{formatClock(left)}</div>
        <div className="island-activity-track">
          <div className="island-activity-fill" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
    </div>
  );
}
