// Records what this simulator claims for the fidelity probe (docs/fidelity/probe.html), per device and shell mode.
//   npm run build && npx electron --enable-unsafe-swiftshader scripts/fidelity-baseline.cjs [outDir]
// Output: <outDir>/<device>--<shell>.json, default docs/fidelity/baseline. Load the same probe in Xcode's iOS
// Simulator, save the page's JSON, and compare with scripts/fidelity-diff.cjs.
//   ... scripts/fidelity-baseline.cjs --check   re-measures into a temp dir and fails (exit 1) when any reading
// differs from the committed baseline: the guard that a page is still told the right safe area on every device.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, webContents } = require('electron');

const CHECK = process.argv.includes('--check');
const BASELINE = path.join(__dirname, '../docs/fidelity/baseline');
const { compare } = require('./fidelity-diff.cjs');
const OUT = CHECK ? fs.mkdtempSync(path.join(os.tmpdir(), 'fidelity-check-'))
  : path.resolve(process.argv.slice(1).find((a) => !a.startsWith('-') && path.resolve(a) !== __filename) || BASELINE);
const DEVICES = ['iphone-18-pro-max', 'iphone-18-pro', 'iphone-17-pro', 'iphone-17', 'iphone-16', 'iphone-14', 'iphone-se-3'];
const SHELLS = [
  { name: 'safari', patch: { shellMode: 'ios-safari' } },
  { name: 'standalone-translucent', patch: { shellMode: 'pwa-standalone', pwaStatusBarStyle: 'black-translucent' } },
  { name: 'standalone-default', query: '?statusbar=default', patch: { shellMode: 'pwa-standalone', pwaStatusBarStyle: 'default' } },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (event, extra) => console.log(JSON.stringify({ level: 'info', event, ...extra }));
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'fidelity-baseline-')));
setTimeout(() => { log('timeout'); app.exit(2); }, 240000);

const probeHtml = fs.readFileSync(path.join(__dirname, '../docs/fidelity/probe.html'), 'utf8');
const server = http.createServer((_req, res) => { res.setHeader('content-type', 'text/html'); res.end(probeHtml); });
const guestOf = () => webContents.getAllWebContents().find((w) => w.getType() === 'webview');

server.listen(0, '127.0.0.1', async () => {
  const site = `http://127.0.0.1:${server.address().port}/`;
  process.env.SIMULATOR_DEFAULT_URL = site;
  process.env.SIMULATOR_ALWAYS_ON_TOP = 'false';
  require(path.resolve(__dirname, '../dist-electron/index.js'));
  await app.whenReady();
  try {
    let win;
    for (let i = 0; i < 150 && !(win && guestOf()); i++) { win = BrowserWindow.getAllWindows().find((w) => w.webContents.getType() === 'window'); await sleep(100); }
    const initial = (await win.webContents.executeJavaScript('window.simulatorBridge.getInitialPayload()')).value.state;
    fs.mkdirSync(OUT, { recursive: true });
    const drift = [];
    for (const device of DEVICES) for (const shell of SHELLS) {
      win.webContents.send('simulator:external-state', { ...initial, orientation: 'portrait', selectedDeviceId: device, currentUrl: site + (shell.query || ''), ...shell.patch });
      await sleep(2500);
      await guestOf().executeJavaScript(`location.href = ${JSON.stringify(site + (shell.query || ''))}`);
      await sleep(1800);
      const reading = await guestOf().executeJavaScript('window.__fidelity');
      if (!reading) throw new Error(`no probe reading for ${device}/${shell.name}`);
      const file = path.join(OUT, `${device}--${shell.name}.json`);
      fs.writeFileSync(file, JSON.stringify(reading, null, 1) + '\n');
      log('baseline_written', { device, shell: shell.name, env: reading.env, inner: reading.inner });
      if (CHECK) {
        const committed = JSON.parse(fs.readFileSync(path.join(BASELINE, path.basename(file)), 'utf8'));
        for (const row of compare(committed, reading)) drift.push({ device, shell: shell.name, ...row });
      }
    }
    if (drift.length) { console.error(JSON.stringify({ level: 'error', event: 'fidelity_drift', drift })); app.exit(1); return; }
    app.exit(0);
  } catch (error) {
    console.error(JSON.stringify({ level: 'error', event: 'baseline_failed', message: String(error && error.message) }));
    app.exit(1);
  }
});
