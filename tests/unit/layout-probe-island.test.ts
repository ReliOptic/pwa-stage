import { describe, expect, it } from 'vitest';
import { islandBox, layoutChecks, type LayoutReading } from '../../src/services/layout-probe';
import { getDevicePresetById } from '../../src/config/device-presets.config';
import { DeviceModelId } from '../../src/types/device.types';

const base: LayoutReading = { viewportWidth: 402, overflow: 0, overflowing: [], fixedInBands: [], envTop: 62, underIsland: [] };
const signals = { consoleErrors: [], failedRequests: [] };
const insets = { top: 62, bottom: 34 };
const box = islandBox(getDevicePresetById(DeviceModelId.IPHONE_18_PRO), 'portrait')!;
const island = (r: LayoutReading) => layoutChecks(r, signals, insets, box).find((c) => c.id === 'island')!;

describe('Dynamic Island check in the installation check', () => {
  it('is the island preset box, centred, in portrait only', () => {
    expect(box).toEqual({ left: 154, top: 14, right: 248, bottom: 50 });
    expect(islandBox(getDevicePresetById(DeviceModelId.IPHONE_18_PRO), 'landscape')).toBeUndefined();
    expect(islandBox(getDevicePresetById(DeviceModelId.IPHONE_SE_3), 'portrait')).toBeUndefined();
  });

  it('moves the box up by where the page starts: an opaque status bar puts the page below the island', () => {
    const preset = getDevicePresetById(DeviceModelId.IPHONE_18_PRO);
    expect(islandBox(preset, 'portrait', 62)).toEqual({ left: 154, top: -48, right: 248, bottom: -12 });
    expect(islandBox(preset, 'portrait', 0)).toEqual(box);
  });

  it('passes when the page got the safe area and nothing sits under the island', () => {
    expect(island(base).level).toBe('pass');
  });

  it('fails as a simulator fault when the page received a different safe-area top', () => {
    const c = island({ ...base, envTop: 0, underIsland: ['div.header'] });
    expect(c.level).toBe('fail');
    expect(c.detail).toContain('simulator fault');
  });

  it("warns as the page's fault when it got the right inset yet draws under the island", () => {
    const c = island({ ...base, underIsland: ['div.header'] });
    expect(c.level).toBe('warn');
    expect(c.detail).toContain('div.header');
  });

  it('adds nothing for devices without an island', () => {
    expect(layoutChecks(base, signals, insets).some((c) => c.id === 'island')).toBe(false);
  });
});
