import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compare } from '../../scripts/fidelity-diff.cjs';

const root = join(__dirname, '../..');
const doc = readFileSync(join(root, 'docs/FIDELITY.md'), 'utf8');
const section = /^## 2\. Ledger$([\s\S]*?)^## 3\./m.exec(doc)?.[1] ?? '';
const rows = section.split('\n').filter((l) => l.startsWith('|')).slice(2).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));

describe('fidelity ledger', () => {
  it('has rows, each with the six columns', () => {
    expect(rows.length).toBeGreaterThan(15);
    for (const r of rows) expect(r, r[1]).toHaveLength(6);
  });

  it('gives every claim an evidence grade and a source', () => {
    for (const r of rows) {
      expect(r[2], r[1]).toMatch(/^[A-E]/);
      expect(r[3].length, r[1]).toBeGreaterThan(3);
    }
  });

  it('only cites guards that exist, and every A/B claim has one', () => {
    for (const r of rows) {
      const paths = [...r[5].matchAll(/`([^`]+)`/g)].map((m) => m[1]);
      for (const p of paths) expect(existsSync(join(root, p)), `${r[1]}: ${p}`).toBe(true);
      if (/^(A|B)/.test(r[2]) && !/n\/a/.test(r[4] + r[5])) expect(paths.length, `${r[1]} is ${r[2]} but unguarded`).toBeGreaterThan(0);
    }
  });

  it('keeps every referenced script and doc in the repository', () => {
    const cited = [...doc.matchAll(/`((?:scripts|docs|tests|src)\/[^`\s]+)`/g)].map((m) => m[1]).filter((p) => !p.includes('<') && !p.includes('*'));
    expect(cited.length).toBeGreaterThan(10);
    for (const p of cited) expect(existsSync(join(root, p)), p).toBe(true);
  });
});

describe('fidelity baseline', () => {
  const dir = join(root, 'docs/fidelity/baseline');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  const read = (f: string): any => JSON.parse(readFileSync(join(dir, f), 'utf8'));

  it('covers every device in three shells', () => {
    expect(files.length).toBe(21);
    for (const shell of ['safari', 'standalone-translucent', 'standalone-default']) expect(files.filter((f) => f.endsWith(`--${shell}.json`))).toHaveLength(7);
  });

  it('never tells a translucent Home Screen app a safe-area top that is under the island', () => {
    for (const f of files.filter((x) => x.endsWith('standalone-translucent.json'))) {
      const r = read(f);
      expect(r.env.top, f).toBeGreaterThan(0);
      expect(r.inner.height, f).toBe(r.screen.height);
    }
  });

  it('puts an opaque-bar app below the bar: env 0 and the height reduced by the inset', () => {
    for (const f of files.filter((x) => x.endsWith('standalone-default.json'))) {
      const r = read(f);
      const translucent = read(f.replace('standalone-default', 'standalone-translucent'));
      expect(r.env.top, f).toBe(0);
      expect(r.inner.height, f).toBe(translucent.inner.height - translucent.env.top);
    }
  });

  it('diff finds a changed safe area and ignores an identical reading', () => {
    const r = read('iphone-17-pro--standalone-translucent.json');
    expect(compare(r, r)).toEqual([]);
    expect(compare(r, { ...r, env: { ...r.env, top: 0 } }).map((d: { key: string }) => d.key)).toEqual(['env.top']);
  });
});
