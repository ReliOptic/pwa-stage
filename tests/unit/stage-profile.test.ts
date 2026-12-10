import { describe, expect, it } from 'vitest';
import { stageProfile } from '../../src/services/stage-profile';
import { buildEmulationProfile } from '../../src/services/emulation';
import { getDevicePresetById } from '../../src/config/device-presets.config';
import { DeviceModelId, Orientation } from '../../src/types/device.types';
import { BrowserShellMode } from '../../src/types/simulator.types';
import type { SimulatorState } from '../../src/types/simulator.types';

const preset = getDevicePresetById(DeviceModelId.IPHONE_18_PRO);
const env = { safariIosVersion: '27.3', chromeIosVersion: '140.0.0.0' };
const state = (style: SimulatorState['pwaStatusBarStyle']): SimulatorState => ({
  orientation: Orientation.PORTRAIT,
  shellMode: BrowserShellMode.PWA_STANDALONE,
  darkMode: true,
  pwaStatusBarStyle: style
} as SimulatorState);

describe('installation check emulation profile', () => {
  it('carries the status bar style so a translucent app gets its real safe-area top', () => {
    const profile = stageProfile(preset, state('black-translucent'), env);
    expect(profile.pwaStatusBarStyle).toBe('black-translucent');
    expect(buildEmulationProfile(profile).pageSafeArea.top).toBe(62);
  });

  it('gives an opaque status bar a zero safe-area top (the page starts below it)', () => {
    expect(buildEmulationProfile(stageProfile(preset, state('default'), env)).pageSafeArea.top).toBe(0);
  });
});
