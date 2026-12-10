// Compare two fidelity-probe results (docs/fidelity/probe.html): node scripts/fidelity-diff.cjs <reference.json> <candidate.json>
// Exit 0: every compared number is within tolerance; 1: differences; 2: usage or unreadable input.
const { readFileSync } = require('node:fs');

// Numbers that must match exactly (layout facts) and those that may differ by a fraction of a point.
const EXACT = ['devicePixelRatio', 'screen.width', 'screen.height', 'inner.width', 'inner.height', 'client.width', 'client.height',
  'env.top', 'env.right', 'env.bottom', 'env.left', 'units.svh100', 'units.lvh100', 'units.dvh100', 'standalone', 'orientation'];
const NEAR = ['visualViewport.width', 'visualViewport.height', 'visualViewport.scale', 'units.vh100', 'units.dvw100'];
const NEAR_TOLERANCE = 0.5;

function pick(obj, dotted) { return dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }

function compare(reference, candidate) {
  const rows = [];
  for (const key of EXACT) {
    const a = pick(reference, key), b = pick(candidate, key);
    if (a !== b) rows.push({ key, reference: a, candidate: b, kind: 'exact' });
  }
  for (const key of NEAR) {
    const a = pick(reference, key), b = pick(candidate, key);
    if (typeof a !== 'number' || typeof b !== 'number' ? a !== b : Math.abs(a - b) > NEAR_TOLERANCE) rows.push({ key, reference: a, candidate: b, kind: 'near' });
  }
  return rows;
}

function main(argv) {
  if (argv.length !== 2) { console.error('usage: node scripts/fidelity-diff.cjs <reference.json> <candidate.json>'); return 2; }
  let ref, cand;
  try { ref = JSON.parse(readFileSync(argv[0], 'utf8')); cand = JSON.parse(readFileSync(argv[1], 'utf8')); }
  catch (e) { console.error(JSON.stringify({ level: 'error', event: 'fidelity_diff_unreadable', message: String(e.message) })); return 2; }
  const rows = compare(ref, cand);
  for (const r of rows) console.log(`${r.key}: reference ${JSON.stringify(r.reference)} · candidate ${JSON.stringify(r.candidate)} (${r.kind})`);
  console.log(rows.length ? `${rows.length} difference(s)` : 'match');
  return rows.length ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { compare };
