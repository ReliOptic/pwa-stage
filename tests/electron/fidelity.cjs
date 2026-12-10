// The page is told the right safe area and viewport on every device and shell: scripts/fidelity-baseline.cjs --check.
process.argv.push('--check');
require('../../scripts/fidelity-baseline.cjs');
