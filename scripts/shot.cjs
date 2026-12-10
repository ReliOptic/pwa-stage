// One-command device screenshot for agents and CI: npm run shot -- --url <URL> [options]. See docs/AGENT-CLI.md.
const MISSING = {
  ok: false, code: 'BUILD_MISSING', exitCode: 6, message: 'The simulator has not been built (dist-electron/cli/shot-launcher.js is missing).',
  recovery: 'Run `npm ci && npm run build` in the pwa-stage checkout once.'
};
let launcher;
try {
  launcher = require('../dist-electron/cli/shot-launcher');
} catch (error) {
  if (error && error.code === 'MODULE_NOT_FOUND' && /shot-launcher/.test(error.message)) {
    process.stdout.write(JSON.stringify(MISSING) + '\n');
    process.exit(MISSING.exitCode);
  }
  throw error;
}
launcher.main(process.argv.slice(2)).then(code => process.exit(code), error => {
  process.stdout.write(JSON.stringify({ ok: false, code: 'INTERNAL', exitCode: 1, message: String(error && error.message || error), recovery: 'Read the JSON log lines on stderr.' }) + '\n');
  process.exit(1);
});
