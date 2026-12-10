import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '../..');
const css = readFileSync(join(root, 'src/renderer/styles/simulator.css'), 'utf8');
const tsx = readFileSync(join(root, 'src/renderer/components/BrowserShellOverlay.tsx'), 'utf8');

// Measured from a real iPhone 17 Pro screenshot at 3x: time ink 12.7pt tall (17pt semibold), signal bars 19.3x13pt,
// battery 24.5x13pt, glyph gap about 7pt, time starting 47.7pt from the left, cluster ending 35pt from the right.
describe('island status bar matches the real-device measurement', () => {
  it('sets the time at 17pt semibold', () => {
    expect(css).toMatch(/\.ios-status-time \{ font-size: 17px; font-weight: 600;/);
  });

  it('sizes the right cluster glyphs from the measurement', () => {
    expect(tsx).toContain("width: '19.5px', height: '13px'");
    expect(tsx).toContain("width: '17px', height: '13px'");
    expect(tsx).toContain("width: '26px', height: '13.5px'");
    expect(tsx).toContain('STATUS_GAP_PT = 7');
  });

  it('keeps the time and the cluster against the edges, not centred in the ears', () => {
    expect(css).toMatch(/\.ios-status-ear-left \{ justify-content: flex-start; padding-left: 47px;/);
    expect(css).toMatch(/\.ios-status-ear-right \{ justify-content: flex-end; padding-right: 35px;/);
  });
});
