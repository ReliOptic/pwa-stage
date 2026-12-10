// pwa:check's Dynamic Island check, end to end on a real page: text below the island passes (even in a padded box),
// text or a control under the island warns. Runs scripts/check-pwa.cjs against a local page, 17 Pro, Home Screen app.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { app } = require('electron');

const root = path.join(__dirname, '../..');
const page = (pad, linkTop) => `<!doctype html><meta name="viewport" content="width=device-width,viewport-fit=cover"><link rel="manifest" href="/m.json"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><title>t</title><body style="margin:0;background:#123"><div style="position:fixed;top:0;left:0;right:0;padding:${pad}px 16px 8px;color:#fff;font:600 17px sans-serif;text-align:center">header</div><a href="/x" style="position:fixed;top:${linkTop}px;left:190px;color:#fff">go</a>`;
const manifest = JSON.stringify({ name: 't', short_name: 't', start_url: '/', scope: '/', display: 'standalone', icons: [{ src: '/i.png', sizes: '192x192', type: 'image/png' }] });
const cases = [
  { name: 'header text below the island, padded box', pad: 62, link: 90, warns: false },
  { name: 'header text under the island', pad: 20, link: 90, warns: true },
  { name: 'a link under the island', pad: 62, link: 20, warns: true },
];

app.whenReady().then(async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'island-probe-'));
  let current = cases[0];
  const server = http.createServer((q, r) => {
    if (q.url === '/m.json') { r.setHeader('content-type', 'application/manifest+json'); r.end(manifest); return; }
    r.setHeader('content-type', 'text/html'); r.end(page(current.pad, current.link));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let failed = 0;
  for (const c of cases) {
    current = c;
    const r = await new Promise((resolve) => {
      const child = require('node:child_process').spawn('node', [path.join(root, 'scripts/check-pwa.cjs'), url, '--device', 'iphone-17-pro', '--browser', 'safari', '--out', out], { cwd: root });
      let text = '';
      child.stdout.on('data', (d) => (text += d)); child.stderr.on('data', (d) => (text += d));
      child.on('close', (code) => resolve({ code, text }));
    });
    const warned = /Content under the Dynamic Island/.test(r.text);
    try { assert.equal(warned, c.warns, `${c.name}: expected warn=${c.warns}\n${r.text.slice(-600)}`); console.log(JSON.stringify({ level: 'info', event: 'island_probe_case_ok', case: c.name })); }
    catch (e) { failed++; console.error(String(e.message)); }
  }
  server.close();
  app.exit(failed ? 1 : 0);
});
setTimeout(() => app.exit(2), 240000);
