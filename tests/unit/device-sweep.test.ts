import { describe, expect, it } from 'vitest';
import { DEVICE_PRESETS } from '../../src/config/device-presets.config';
import { deviceClasses, parseDeviceList } from '../../src/services/device-sweep';
import { MAX_VISITS } from '../../src/types/journey.types';

describe('device sweep', () => {
  it('keeps one phone per screen class and leaves out foldables', () => {
    const phones = deviceClasses();
    const keys = phones.map(p => [p.width, p.height, JSON.stringify(p.safeAreaPortrait), p.formFactor, p.deviceScaleFactor].join('|'));
    expect(new Set(keys).size).toBe(keys.length);
    expect(phones.some(p => p.id.includes('duo'))).toBe(false);
    // every class a developer can meet is covered by some listed phone
    for (const preset of DEVICE_PRESETS.filter(p => !p.id.includes('duo')))
      expect(keys).toContain([preset.width, preset.height, JSON.stringify(preset.safeAreaPortrait), preset.formFactor, preset.deviceScaleFactor].join('|'));
  });

  it('fits one Safari pass in a single run', () => {
    expect(deviceClasses().length).toBeLessThanOrEqual(MAX_VISITS);
  });

  it('reads a list, "all" and rejects unknown ids', () => {
    expect(parseDeviceList('iphone-se-3, iphone-17-pro')).toEqual(['iphone-se-3', 'iphone-17-pro']);
    expect(parseDeviceList('all')).toEqual(deviceClasses().map(p => p.id));
    expect(() => parseDeviceList('iphone-99')).toThrow(/iphone-99/);
  });
});
