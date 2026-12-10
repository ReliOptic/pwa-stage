// Measures the simulator's status bar glyphs the way the real-device screenshot was measured (bright ink on a dark page):
//   npx electron --enable-unsafe-swiftshader scripts/status-bar-measure.cjs [device-id] [out.png]
// Prints one JSON line: ink boxes in points from the screen's left/top edge.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, webContents } = require('electron');

const device = process.argv.slice(1).find((a) => /^iphone-/.test(a)) || 'iphone-17-pro';
const png = process.argv.slice(1).find((a) => a.endsWith('.png'));
const SCREEN_WIDTH_PT = { 'iphone-17-pro': 402, 'iphone-17': 402, 'iphone-16': 393, 'iphone-14': 390, 'iphone-18-pro': 402, 'iphone-18-pro-max': 440 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'sb-measure-')));
setTimeout(() => app.exit(2), 90000);
const guestOf = () => webContents.getAllWebContents().find((w) => w.getType() === 'webview');
const server = http.createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><meta name="viewport" content="width=device-width,viewport-fit=cover"><body style="margin:0;background:#2a2a2a">'); });

server.listen(0, '127.0.0.1', async () => {
  const site = `http://127.0.0.1:${server.address().port}/`;
  process.env.SIMULATOR_DEFAULT_URL = site; process.env.SIMULATOR_ALWAYS_ON_TOP = 'false';
  require(path.resolve(__dirname, '../dist-electron/index.js'));
  await app.whenReady();
  let win;
  for (let i = 0; i < 150 && !(win && guestOf()); i++) { win = BrowserWindow.getAllWindows().find((w) => w.webContents.getType() === 'window'); await sleep(100); }
  const st = (await win.webContents.executeJavaScript('window.simulatorBridge.getInitialPayload()')).value.state;
  win.webContents.send('simulator:external-state', { ...st, selectedDeviceId: device, scale: 2, shellMode: 'pwa-standalone', pwaStatusBarStyle: 'black-translucent', darkMode: true, currentUrl: site });
  await sleep(3500);
  if (png) fs.writeFileSync(png, (await win.webContents.capturePage()).toPNG());
  // DOM boxes in points from the screen's left/top edge (the status bar row spans the full screen width).
  const boxes = await win.webContents.executeJavaScript(`(() => {
    const row = document.querySelector('.ios-status-horizontal');
    if (!row) return null;
    const r = row.getBoundingClientRect(); const k = r.width / ${SCREEN_WIDTH_PT[device] || 402};
    const pt = (e) => { const b = e.getBoundingClientRect(); return { x0: +((b.left - r.left) / k).toFixed(1), x1: +((b.right - r.left) / k).toFixed(1), w: +(b.width / k).toFixed(1), h: +(b.height / k).toFixed(1), cy: +(((b.top + b.bottom) / 2 - r.top) / k).toFixed(1) }; };
    const time = row.querySelector('.ios-status-time');
    const range = document.createRange(); range.selectNodeContents(time);
    const out = { timeFontPx: parseFloat(getComputedStyle(time).fontSize), time: pt({ getBoundingClientRect: () => range.getBoundingClientRect() }), icons: [...row.querySelectorAll('img')].map((i) => ({ alt: i.alt, ...pt(i) })) };
    return out;
  })()`);
  console.log('SB ' + JSON.stringify({ device, boxes }));
  app.exit(0);
});
