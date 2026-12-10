import { describe, expect, it } from 'vitest';
import profiles from '../fixtures/xcode-device-profiles.json';
import { ARTWORK_BEZEL_PT, DEVICE_PRESETS } from '../../src/config/device-presets.config';
import { DeviceModelId, HardwareCutoutType } from '../../src/types/device.types';

interface XcodeProfile {
  readonly widthPt: number;
  readonly heightPt: number;
  readonly scale: number;
  readonly cornerRadius: number;
  readonly dynamicIsland: boolean;
}

/**
 * Presets whose physical model has an Xcode device-type profile. iPhone 18 / 18e and the
 * Duo inner display have none (projected), and the 13 mini profile reports non-native pixels,
 * so they are intentionally absent here.
 */
const XCODE_MODEL_BY_PRESET: ReadonlyArray<readonly [DeviceModelId, string]> = [
  [DeviceModelId.IPHONE_18_PRO, 'iPhone 18 Pro'],
  [DeviceModelId.IPHONE_18_PRO_MAX, 'iPhone 18 Pro Max'],
  [DeviceModelId.IPHONE_17_PRO, 'iPhone 17 Pro'],
  [DeviceModelId.IPHONE_17_PRO_MAX, 'iPhone 17 Pro Max'],
  [DeviceModelId.IPHONE_17, 'iPhone 17'],
  [DeviceModelId.IPHONE_17_AIR, 'iPhone Air'],
  [DeviceModelId.IPHONE_16_PLUS, 'iPhone 16 Plus'],
  [DeviceModelId.IPHONE_16, 'iPhone 16'],
  [DeviceModelId.IPHONE_14, 'iPhone 16e'],
  [DeviceModelId.IPHONE_14_PLUS, 'iPhone 14 Plus'],
  [DeviceModelId.IPHONE_11, 'iPhone 11'],
  [DeviceModelId.IPHONE_SE_3, 'iPhone SE (3rd generation)'],
  [DeviceModelId.IPHONE_DUO_FOLDED, 'iPhone Duo']
];

const devices = profiles.devices as Record<string, XcodeProfile>;
const hasIsland = (cutout: HardwareCutoutType): boolean =>
  cutout === HardwareCutoutType.DYNAMIC_ISLAND || cutout === HardwareCutoutType.COMPACT_ISLAND;

describe('presets agree with the Xcode device profiles (no phone needed)', () => {
  for (const [id, model] of XCODE_MODEL_BY_PRESET) {
    it(`${model}: viewport, scale, corner radius and island support`, () => {
      const xcode = devices[model];
      const preset = DEVICE_PRESETS.find((p) => p.id === id);
      expect(xcode, `fixture lacks ${model}`).toBeDefined();
      expect(preset, `no preset ${id}`).toBeDefined();
      if (!xcode || !preset) return;
      expect(preset.width).toBe(xcode.widthPt);
      expect(preset.height).toBe(xcode.heightPt);
      expect(preset.deviceScaleFactor).toBe(xcode.scale);
      expect(preset.screenCornerRadius).toBeCloseTo(xcode.cornerRadius, 1);
      if (id !== DeviceModelId.IPHONE_DUO_FOLDED) {
        expect(hasIsland(preset.cutoutType)).toBe(xcode.dynamicIsland);
      }
    });
  }
});

describe('device frame registers with the bundled Apple artwork', () => {
  const slabs = DEVICE_PRESETS.filter((p) => p.formFactor === 'standard-slab' && p.chassisCornerRadius === undefined);

  it('uses the one measured body-to-display inset on every slab, 2025 and 2026 alike', () => {
    expect(slabs.length).toBeGreaterThan(5);
    for (const p of slabs) {
      expect(p.bezelInsets, p.name).toEqual({
        top: ARTWORK_BEZEL_PT, right: ARTWORK_BEZEL_PT, bottom: ARTWORK_BEZEL_PT, left: ARTWORK_BEZEL_PT
      });
    }
  });

  it('keeps the artwork within 3% of natural size (432x906pt body for the 402x874pt display)', () => {
    const p = slabs.find((x) => x.id === DeviceModelId.IPHONE_18_PRO)!;
    expect((p.width + 2 * ARTWORK_BEZEL_PT) / 432).toBeCloseTo(1, 2);
    expect(Math.abs((p.height + 2 * ARTWORK_BEZEL_PT) / 906 - 1)).toBeLessThan(0.03);
  });
});
