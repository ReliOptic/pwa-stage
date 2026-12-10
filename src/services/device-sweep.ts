import { DEVICE_PRESETS } from '../config/device-presets.config';
import type { DeviceModelId, DevicePreset } from '../types/device.types';

const classKey = (p: DevicePreset) =>
  [p.width, p.height, JSON.stringify(p.safeAreaPortrait), p.formFactor, p.deviceScaleFactor].join('|');

/** One phone per screen class (same viewport, safe areas, chassis kind and pixel ratio). Foldables are named explicitly. */
export function deviceClasses(): DevicePreset[] {
  const seen = new Set<string>();
  return DEVICE_PRESETS.filter(p => {
    if (p.id.includes('duo')) return false;
    const key = classKey(p);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** `all` means every screen class; otherwise a comma-separated list of preset ids. */
export function parseDeviceList(value: string): DeviceModelId[] {
  const text = value.trim();
  if (text === 'all') return deviceClasses().map(p => p.id);
  const ids = text.split(',').map(id => id.trim()).filter(Boolean);
  const unknown = ids.filter(id => !DEVICE_PRESETS.some(p => p.id === id));
  if (!ids.length || unknown.length) throw Error('Unknown device ' + (unknown.join(', ') || '(none given)') + '. Run --list-devices.');
  return ids as DeviceModelId[];
}
