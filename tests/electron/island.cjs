// Real Electron check: the Dynamic Island grows to Apple's compact / expanded sizes and paints.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { app, BrowserWindow } = require('electron');
const root = process.env.SIMULATOR_TEST_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'pwa-island-'));
fs.mkdirSync(root, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(root, 'island-data-')));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
setTimeout(() => { console.log('ISLAND_TIMEOUT'); app.exit(2); }, 50000);

const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Island</title><body style="background:#fff">Island probe</body>');
});

const present = (win, value) => win.webContents.executeJavaScript(
  `window.dispatchEvent(new CustomEvent('sim:island-presentation',{detail:${JSON.stringify(value)}}))`
);
const measure = win => win.webContents.executeJavaScript(`(() => {
  const el = document.querySelector('.island-activity');
  const screen = document.querySelector('.ios-overlay-scaler');
  if (!el || !screen) return null;
  return { width: parseFloat(el.style.width), height: parseFloat(el.style.height), opacity: el.style.opacity, screenW: parseFloat(screen.style.width) };
})()`);
// Runs the transition in the page and samples it every animation frame for 900 ms.
const sampleMotion = (win, value) => win.webContents.executeJavaScript(`new Promise(resolve => {
  const el = document.querySelector('.island-activity');
  const body = el.querySelector('.island-activity-expanded-body');
  const row = el.querySelector('.island-activity-compact-row');
  const samples = [];
  const t0 = performance.now();
  window.dispatchEvent(new CustomEvent('sim:island-presentation', { detail: ${JSON.stringify(value)} }));
  const tick = () => {
    const t = performance.now() - t0;
    const r = el.getBoundingClientRect();
    samples.push({ t, w: r.width, h: r.height, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius), expandedOpacity: Number(getComputedStyle(body).opacity), compactOpacity: Number(getComputedStyle(row).opacity) });
    if (t < 900) requestAnimationFrame(tick); else resolve(samples);
  };
  requestAnimationFrame(tick);
})`);
// Smooth = it passes through in-between sizes, no single frame covers most of the distance
// (an instant jump), it overshoots only a little (spring), and it settles within 800 ms.
function checkMotion(name, samples) {
  const first = samples[0].w, last = samples[samples.length - 1].w;
  const span = Math.abs(last - first);
  assert.ok(span > 20, `${name}: width barely changed (${first} -> ${last})`);
  const between = samples.filter(s => Math.abs(s.w - first) > span * 0.1 && Math.abs(s.w - last) > span * 0.1);
  assert.ok(between.length >= 5, `${name}: only ${between.length} in-between frames, island jumps instead of animating`);
  let maxStep = 0;
  for (let i = 1; i < samples.length; i++) maxStep = Math.max(maxStep, Math.abs(samples[i].w - samples[i - 1].w));
  assert.ok(maxStep < span * 0.5, `${name}: one frame moved ${Math.round(maxStep)} of ${Math.round(span)}pt`);
  const overshoot = Math.max(...samples.map(s => (last > first ? s.w - last : last - s.w)));
  assert.ok(overshoot < span * 0.1, `${name}: overshoots by ${Math.round(overshoot)}pt`);
  const reach = samples.find(s => Math.abs(s.w - last) <= span * 0.02 && samples.filter(o => o.t >= s.t).every(o => Math.abs(o.w - last) <= span * 0.05));
  assert.ok(reach && reach.t < 800, `${name}: not settled within 800 ms`);
  return { frames: samples.length, inBetween: between.length, settleMs: Math.round(reach.t), overshootPt: +overshoot.toFixed(1), from: Math.round(first), to: Math.round(last) };
}
const shot = async (win, name) => fs.writeFileSync(path.join(root, name), (await win.webContents.capturePage()).toPNG());

server.listen(0, '127.0.0.1', async () => {
  process.env.SIMULATOR_DEFAULT_URL = 'http://127.0.0.1:' + server.address().port + '/';
  process.env.SIMULATOR_ALWAYS_ON_TOP = 'false';
  require(path.resolve(__dirname, '../../dist-electron/index.js'));
  await app.whenReady();
  try {
    let win;
    let idle;
    for (let i = 0; i < 150 && !idle; i++) {
      win = BrowserWindow.getAllWindows().find(w => w.webContents.getType() === 'window');
      idle = win && await measure(win).catch(() => null);
      if (!idle) await sleep(100);
    }
    assert.ok(idle, 'island overlay never rendered (default preset must have a Dynamic Island)');
    assert.equal(idle.opacity, '0', 'idle island must be invisible so the hardware cutout shows');
    await sleep(1500); // let the guest page paint so the capture shows the island against content
    const motion = {};
    const toCompact = await sampleMotion(win, 'compact');
    motion.idleToCompact = checkMotion('idle→compact', toCompact);
    const compact = await measure(win);
    assert.ok(compact.width > idle.width, `compact ${compact.width} must exceed idle ${idle.width}`);
    assert.equal(compact.opacity, '1');
    await shot(win, 'island-compact.png');
    const toExpanded = await sampleMotion(win, 'expanded');
    motion.compactToExpanded = checkMotion('compact→expanded', toExpanded);
    // Content cross-fades: the compact row fades out while the expanded body fades in, never both solid.
    assert.ok(toExpanded.some(s => s.expandedOpacity > 0.1 && s.expandedOpacity < 0.9), 'expanded content does not cross-fade');
    assert.ok(toExpanded[toExpanded.length - 1].expandedOpacity > 0.99 && toExpanded[toExpanded.length - 1].compactOpacity < 0.01);
    // Corner radius morphs from a pill to the expanded shape.
    assert.ok(toExpanded.some(s => s.radius > 19 && s.radius < 43), 'corner radius does not animate');
    const expanded = await measure(win);
    assert.equal(expanded.width, expanded.screenW - 22, 'expanded width = screen width − 22 (HIG 371 on 393)');
    assert.ok(expanded.height >= 84 && expanded.height <= 160);
    await shot(win, 'island-expanded.png');
    const toIdle = await sampleMotion(win, 'idle');
    motion.expandedToIdle = checkMotion('expanded→idle', toIdle);
    assert.equal((await measure(win)).opacity, '0');
    console.log('REVIEW_RESULT ' + JSON.stringify({ idle, compact, expanded, motion }));
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
