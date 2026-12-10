import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * .github/workflows/iphone-check.yml lets an agent with no Node or Electron ask GitHub for the iPhone check of a URL.
 * The repository is public: this holds what must stay true of a workflow anyone's input reaches and whose output
 * anyone can read.
 */
// A Windows checkout has CRLF line endings; the patterns below are written for LF.
const text = readFileSync(join(__dirname, '../../.github/workflows/iphone-check.yml'), 'utf8').replace(/\r\n/g, '\n');
const runBlocks = [...text.matchAll(/^\s+run: \|\n((?:\s{10,}.*\n?)+)/gm)].map((m) => m[1]);
const body = text.replace(/^#.*$/gm, '');

describe('the on-demand iPhone check workflow', () => {
  it('starts only by hand, never from a push or a pull request', () => {
    expect(body).toMatch(/^on:\n  workflow_dispatch:/m);
    expect(body).not.toMatch(/^\s+(push|pull_request|pull_request_target|schedule):/m);
  });

  it('takes the page as a required input, with the public warning where the caller reads it', () => {
    expect(body).toMatch(/url:\n\s+description: '[^']*PUBLIC[^']*'\n\s+type: string\n\s+required: true/);
  });

  it('never puts an input inside a shell script: inputs reach it through env only', () => {
    expect(runBlocks.length).toBeGreaterThan(1);
    for (const block of runBlocks) expect(block, block).not.toMatch(/\$\{\{/);
    expect(body).toMatch(/URL: \$\{\{ inputs\.url \}\}/);
  });

  it('validates the address and the device list before using them', () => {
    expect(body).toContain('^https?://[^[:space:]]+$');
    expect(body).toContain('^[a-z0-9,-]+$');
    expect(body.indexOf('Validate the inputs')).toBeLessThan(body.indexOf('actions/checkout'));
  });

  it('reads the repository only and runs the generalised script', () => {
    expect(body).toMatch(/permissions:\n  contents: read/);
    expect(body).toContain('scripts/iphone-check.sh');
    expect(body).not.toMatch(/secrets\./);
  });

  it('uploads the screens even when the check fails, and keeps them only briefly', () => {
    expect(body).toMatch(/upload-artifact@v4\n\s+if: always\(\)/);
    const days = Number(/retention-days: (\d+)/.exec(body)?.[1]);
    expect(days).toBeGreaterThan(0);
    expect(days).toBeLessThanOrEqual(3);
  });
});
