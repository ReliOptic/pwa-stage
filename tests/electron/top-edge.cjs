// Real Electron check of the Safari 26 status-bar area: fixed-container tint, else soft blur.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { app, BrowserWindow, webContents } = require('electron');
const root = process.env.SIMULATOR_TEST_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'pwa-top-edge-'));
fs.mkdirSync(root, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(root, 'top-edge-data-')));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
setTimeout(() => { console.log('TOP_EDGE_TIMEOUT'); app.exit(2); }, 70000);

const filler = '<div style="height:2000px;padding:80px 16px">Article body</div>';
const pages = {
  '/fixed': `<body style="margin:0;background:#fafafa"><header id="h" style="position:fixed;top:0;left:0;right:0;height:64px;background:rgb(10,100,200)">Header</header>${filler}`,
  '/plain': `<body style="margin:0;background:#fafafa"><h1 style="margin:0;padding:6px 16px;font:700 28px system-ui">Page title under the fog</h1>${filler}`,
  '/dark': `<body style="margin:0;background:#0f0f10;color:#fff"><h1 style="margin:0;padding:80px 16px 6px;font:700 28px system-ui">Header under the pocket</h1>${filler}`,
  '/glass': `<body style="margin:0;background:#fafafa"><header style="position:fixed;top:0;left:0;right:0;height:64px;background:rgba(255,255,255,.5);backdrop-filter:blur(10px)">Header</header>${filler}`
};
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  // Like a real Home Screen web app: content may run under the status bar (viewport-fit=cover + black-translucent).
  res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><title>Edge</title>${pages[req.url] ?? pages['/plain']}`);
});

const guestOf = () => webContents.getAllWebContents().find(w => w.getType() === 'webview');
const inGuest = expr => guestOf().debugger.sendCommand('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }).then(r => r.result.value);
const readEdge = win => win.webContents.executeJavaScript(`(() => {
  const el = document.querySelector('.ios-browser-top-backdrop');
  const cs = el && getComputedStyle(el);
  return { cls: el ? el.className : '', bg: el ? (el.style.background || cs.backgroundColor) : '', backdrop: cs ? cs.backdropFilter : '',
    fade: !!document.querySelector('.ios-top-edge-fade'), pocket: !!document.querySelector('.ios-standalone-pocket') };
})()`);
async function waitEdge(win, predicate, label) {
  for (let i = 0; i < 60; i++) {
    const edge = await readEdge(win).catch(() => null);
    if (edge && predicate(edge)) return edge;
    await sleep(150);
  }
  throw new Error('top edge never reached: ' + label + ' ' + JSON.stringify(await readEdge(win)));
}
const shot = async (win, name) => { await sleep(500); fs.writeFileSync(path.join(root, name), (await win.webContents.capturePage()).toPNG()); };

server.listen(0, '127.0.0.1', async () => {
  const site = 'http://127.0.0.1:' + server.address().port;
  process.env.SIMULATOR_DEFAULT_URL = site + '/fixed';
  process.env.SIMULATOR_ALWAYS_ON_TOP = 'false';
  require(path.resolve(__dirname, '../../dist-electron/index.js'));
  await app.whenReady();
  try {
    let win;
    for (let i = 0; i < 150 && !(win && guestOf()); i++) {
      win = BrowserWindow.getAllWindows().find(w => w.webContents.getType() === 'window');
      await sleep(100);
    }
    const st = await win.webContents.executeJavaScript('window.simulatorBridge.getInitialPayload()');
    win.webContents.send('simulator:external-state', { ...st.value.state, shellMode: 'ios-safari', currentUrl: site + '/fixed' });
    await sleep(2500);
    await inGuest('location.reload()');
    const fixed = await waitEdge(win, e => e.cls.includes('ios-top-edge-solid') && e.bg.includes('rgb(10, 100, 200)'), 'solid header colour');
    assert.equal(fixed.fade, false, 'a tinted edge must not show the blur fade');
    await shot(win, 'top-edge-fixed.png');

    // Live: WebKit keeps resampling, so a colour change follows within a moment.
    await inGuest(`document.getElementById('h').style.background = 'rgb(200, 30, 60)'`);
    await waitEdge(win, e => e.bg.includes('rgb(200, 30, 60)'), 'live colour change');

    await inGuest(`location.href = '/plain'`);
    const top = await waitEdge(win, e => e.cls.includes('ios-top-edge-solid') && e.bg.includes('rgb(250, 250, 250)'), 'plain page at the top: nothing beneath the status bar, so no blur');
    assert.equal(top.fade, false, 'Safari 26 does not paint under the status bar: no fog until content is scrolled beneath it');
    await inGuest('window.scrollTo(0, 300)');
    const plain = await waitEdge(win, e => e.cls.includes('ios-top-edge-soft'), 'soft blur once content is scrolled beneath the status bar');
    assert.equal(plain.fade, true, 'blur fade zone must be present');
    assert.equal(plain.bg, 'rgb(250, 250, 250)', 'status-bar area is the opaque page background');
    await shot(win, 'top-edge-plain.png');

    await inGuest(`location.href = '/glass'`);
    const glass = await waitEdge(win, e => e.cls.includes('ios-top-edge-solid') && e.bg.includes('rgb(250, 250, 250)'), 'backdrop-filter header → page background fill');
    assert.equal(glass.fade, false);

    // Home Screen app, translucent status bar: the page runs under the status bar, so the pocket exists
    // exactly when no fixed container supplies a colour.
    const current = await win.webContents.executeJavaScript('window.simulatorBridge.getInitialPayload()');
    win.webContents.send('simulator:external-state', { ...current.value.state, shellMode: 'pwa-standalone', pwaStatusBarStyle: 'black-translucent', currentUrl: site + '/dark' });
    await sleep(2500);
    await inGuest(`location.href = '/dark'`);
    const pwaPlain = await waitEdge(win, e => e.pocket && e.fade, 'Home Screen app with no fixed top container shows the pocket');
    await shot(win, 'top-edge-pwa-plain.png');
    await inGuest(`location.href = '/fixed'`);
    const pwaFixed = await waitEdge(win, e => !e.pocket && !e.fade, 'a fixed top container replaces the pocket');
    console.log('REVIEW_RESULT ' + JSON.stringify({ fixed, top, plain, glass, pwaPlain, pwaFixed }));
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
