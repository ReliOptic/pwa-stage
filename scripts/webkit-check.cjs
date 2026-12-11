// Second opinion from another engine: open the page in Playwright's WebKit with an iPhone's size, pixel ratio and
// Safari user agent, measure the same things as pwa:check and keep a screenshot. WebKit on Linux cannot install to the
// Home Screen or run standalone and has no safe-area insets, so this complements pwa:check and never replaces it.
const { parseArgs } = require('node:util');
const { existsSync, mkdirSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

const usage = `npm run pwa:webkit -- <url> [options]

  --device <ids>      Device preset, a comma-separated list, or all = one phone per screen class
                      (default: all)
  --appearance <m>    light or dark (default: light)
  --orientation <o>   portrait (the preset's own size, default) or landscape (turned: the iPhone Duo inner display
                      stood upright is 669x951)
  --language <tag>    Website language, e.g. ko-KR
  --timezone <zone>   IANA time zone, e.g. Asia/Seoul
  --out <directory>   Parent for the per-run report and screens (default: pwa-stage-reports)
  --help              Show this help

Exit codes: 0 passed, 1 a page did not open or scrolls sideways, 2 usage or runner error.`;

async function launch(webkit) {
  try { return await webkit.launch(); } catch (error) {
    if (!/Executable doesn't exist|install/i.test(error.message)) throw error;
  }
  // First run: fetch WebKit (and, as root on Linux, the system libraries it needs).
  console.error('Fetching Playwright WebKit (first run)...');
  const cli = path.join(path.dirname(require.resolve('playwright-core/package.json')), 'cli.js');
  const asRoot = process.platform === 'linux' && process.getuid?.() === 0;
  execFileSync(process.execPath, [cli, 'install', ...(asRoot ? ['--with-deps'] : []), 'webkit'], {stdio: ['ignore', 2, 2]});
  return webkit.launch();
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: {
      device: {type: 'string', default: 'all'}, appearance: {type: 'string', default: 'light'}, orientation: {type: 'string', default: 'portrait'},
      language: {type: 'string', default: ''}, timezone: {type: 'string', default: ''},
      out: {type: 'string', default: 'pwa-stage-reports'}, help: {type: 'boolean', short: 'h'}
    }
  });
  if (values.help) { console.log(usage); return 0; }
  if (!['portrait', 'landscape'].includes(values.orientation)) throw Error('Choose portrait or landscape for --orientation.');
  const root = path.resolve(__dirname, '..');
  if (!existsSync(path.join(root, 'dist-electron/services/layout-probe.js'))) throw Error('Build PWA Stage first with npm run build.');
  if (positionals.length !== 1) throw Error(usage);
  if (!['light', 'dark'].includes(values.appearance)) throw Error('Choose light or dark for --appearance.');
  const { parseDeviceList } = require('../dist-electron/services/device-sweep');
  const { getDevicePresetById } = require('../dist-electron/config/device-presets.config');
  const { buildMobileUserAgent } = require('../dist-electron/services/emulation');
  const { layoutChecks, layoutProbeExpression } = require('../dist-electron/services/layout-probe');
  const { parseWebsiteAddress } = require('../dist-electron/utils/website-address.util');
  const { loadSimulatorEnvConfig } = require('../dist-electron/config/env.config');
  const url = parseWebsiteAddress(positionals[0]);
  if (!url || url.username || url.password) throw Error('Use an HTTP or HTTPS website without embedded credentials.');
  const devices = parseDeviceList(values.device).map(getDevicePresetById);
  const config = loadSimulatorEnvConfig({});
  if (!config.ok) throw Error(config.error.message);
  const agent = buildMobileUserAgent('ios-safari', config.value.safariIosVersion, config.value.chromeIosVersion);
  const { webkit } = require('playwright-core');
  const id = randomUUID(), directory = path.resolve(process.env.INIT_CWD || process.cwd(), values.out, id);
  mkdirSync(path.join(directory, 'screens'), {recursive: true});
  const browser = await launch(webkit);
  const visits = [];
  try {
    for (const preset of devices) {
      const visit = {persona: preset.name + ' · WebKit', source: url.origin + url.pathname, checks: [], passed: true, note: ''};
      visits.push(visit);
      const size = values.orientation === 'landscape' ? {width: preset.height, height: preset.width} : {width: preset.width, height: preset.height};
      const context = await browser.newContext({
        viewport: size, screen: size,
        deviceScaleFactor: preset.deviceScaleFactor, isMobile: true, hasTouch: true, userAgent: agent,
        colorScheme: values.appearance, ...(values.language && {locale: values.language}), ...(values.timezone && {timezoneId: values.timezone})
      });
      const page = await context.newPage();
      const signals = {consoleErrors: [], failedRequests: []};
      let status = 0;
      page.on('console', m => {
        const text = m.text().replace(/\s+/g, ' ').slice(0, 160);
        if (m.type() === 'error' && signals.consoleErrors.length < 5 && !signals.consoleErrors.includes(text)) signals.consoleErrors.push(text);
      });
      page.on('response', r => {
        if (r.request().frame() === page.mainFrame() && r.request().resourceType() === 'document') { status = r.status(); return; }
        const note = 'HTTP ' + r.status() + ' ' + r.url().slice(0, 120);
        if (r.status() >= 400 && signals.failedRequests.length < 5 && !signals.failedRequests.includes(note)) signals.failedRequests.push(note);
      });
      try {
        await page.goto(url.href, {waitUntil: 'load', timeout: 30000});
        if (status >= 400) throw Error('The page returned HTTP ' + status + '.');
        await page.waitForLoadState('networkidle', {timeout: 5000}).catch(() => {});
        await page.waitForTimeout(1500);
        const insets = {top: 0, bottom: 0};
        const reading = await page.evaluate(layoutProbeExpression(insets));
        // No safe-area insets exist in WebKit on Linux, so that check says nothing here.
        visit.checks = layoutChecks(reading, signals, insets).filter(c => c.id !== 'safe-area');
        visit.path = new URL(page.url()).pathname;
        const file = 'screens/' + (preset.id + '-webkit') + '.png';
        await page.screenshot({path: path.join(directory, file)});
        visit.screenshot = file;
        visit.passed = !visit.checks.some(c => c.level === 'fail');
      } catch (error) {
        visit.passed = false;
        visit.note = error.message.split('\n')[0];
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  const engine = 'WebKit ' + browser.version() + ' (Playwright, ' + process.platform + ')';
  console.log('Checking ' + url.origin + ' in ' + engine + ' · ' + values.appearance);
  const warnings = new Map();
  for (const visit of visits) {
    const fails = visit.checks.filter(c => c.level === 'fail').map(c => c.title + ' · ' + c.detail);
    console.log((visit.passed ? 'PASS ' : 'FAIL ') + visit.persona + ' · ' + (visit.passed ? visit.path : visit.note || fails.join(' | ')));
    for (const c of visit.checks) if (c.level === 'warn') (warnings.get(c.title) ?? warnings.set(c.title, {detail: c.detail, visits: []}).get(c.title)).visits.push(visit.persona);
  }
  for (const [title, {detail, visits: where}] of warnings)
    console.log('warn ' + title + ' · ' + detail + ' [' + (where.length === visits.length ? 'all ' + where.length : where.length + ' of ' + visits.length + ': ' + where.join(', ')) + ']');
  const passed = visits.every(v => v.passed);
  const limits = 'WebKit on Linux: no Home Screen install, no standalone mode, no safe-area insets; not the iOS build of Safari.';
  writeFileSync(path.join(directory, 'report.json'), JSON.stringify({schemaVersion: 1, engine, passed, limits, appearance: values.appearance, visits}, null, 2) + '\n');
  for (const v of visits) if (v.screenshot) console.log('screen ' + path.join(directory, v.screenshot));
  console.log(path.join(directory, 'report.json'));
  return passed ? 0 : 1;
}
main().then(code => { process.exitCode = code; }).catch(error => { console.error(error.message); process.exitCode = 2; });
