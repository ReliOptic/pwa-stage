import type { DevicePreset } from '../types/device.types';
import type { SimulatorState } from '../types/simulator.types';

/**
 * What the installation check emulates on its guest. The status bar style must travel with it: it decides the
 * page's safe-area top (62pt under `black-translucent`, 0 under `default`) and so where the app draws its header.
 * Leaving it out emulates `default` while the shell lays the page out edge-to-edge, and the header lands
 * under the status bar and the Dynamic Island.
 */
export function stageProfile(
  preset: DevicePreset,
  state: SimulatorState,
  env: { readonly safariIosVersion: string; readonly chromeIosVersion: string }
) {
  return {
    preset,
    orientation: state.orientation,
    shellMode: state.shellMode,
    darkMode: state.darkMode,
    previewLanguage: state.previewLanguage,
    previewTimeZone: state.previewTimeZone,
    pwaStatusBarStyle: state.pwaStatusBarStyle,
    safariIosVersion: env.safariIosVersion,
    chromeIosVersion: env.chromeIosVersion
  };
}
