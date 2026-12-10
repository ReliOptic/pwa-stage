// Runs the real `npm run shot` CLI against a loopback fixture and checks the PNG and the output contract.
const { app, nativeImage } = require('electron');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const out = process.env.SIMULATOR_TEST_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'pwa-shot-'));
fs.mkdirSync(out, { recursive: true });
setTimeout(() => app.exit(2), 240000);

const server = http.createServer((_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shot</title>
<style>body{margin:0;min-height:100vh;background:linear-gradient(#ffe29a,#ff7e5f);font:20px system-ui}h1{margin:90px 24px 0}</style><h1>Shot fixture</h1>`);
});

function run(args) {
  // The CLI is a plain Node script; this Electron main process runs it as Node and never inherits a display from the test.
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', INIT_CWD: out };
  const child = spawn(process.execPath, [path.join(root, 'scripts/shot.cjs'), ...args], { env, cwd: out });
  let stdout = '', stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  return new Promise(resolve => child.once('close', code => resolve({ code, stdout, stderr })));
}

// Distinct opaque pixels near the fixture's warm gradient prove the guest was composited into the PNG.
function auditPng(file) {
  const image = nativeImage.createFromPath(file), { width, height } = image.getSize(), bitmap = image.toBitmap();
  const colors = new Set();
  let warm = 0, opaque = 0;
  for (let i = 0; i < bitmap.length; i += 4 * 7) {
    const [b, g, r, a] = bitmap.subarray(i, i + 4);
    if (a < 250) continue;
    opaque++; colors.add((r >> 3) << 10 | (g >> 3) << 5 | (b >> 3));
    if (r > 230 && g > 110 && g < 230 && b > 80 && b < 170) warm++;
  }
  return { width, height, opaque, colors: colors.size, warm };
}

function oneLine(result) {
  const lines = result.stdout.split('\n').filter(Boolean);
  assert.equal(lines.length, 1, 'stdout must be exactly one line: ' + result.stdout);
  return JSON.parse(lines[0]);
}

server.listen(0, '127.0.0.1', async () => {
  try {
    const site = `http://127.0.0.1:${server.address().port}/`;
    const file = path.join(out, 'shot-fixture.png');
    const ok = await run(['--url', site, '--device', 'iphone-17-pro', '--dpr', '2', '--wait-ms', '300', '--out', file]);
    assert.equal(ok.code, 0, ok.stdout + ok.stderr.slice(-3000));
    const result = oneLine(ok);
    assert.deepEqual([result.ok, result.path, result.device, result.url], [true, file, 'iphone-17-pro', site]);
    assert.equal(result.status, 200);
    assert(fs.existsSync(file) && result.w > 700 && result.h > 1500, JSON.stringify(result));
    const audit = auditPng(file);
    assert.deepEqual([audit.width, audit.height], [result.w, result.h]);
    assert(audit.colors > 60 && audit.warm > audit.opaque * 0.2, 'PNG looks blank: ' + JSON.stringify(audit));
    assert(ok.stderr.split('\n').filter(l => l.startsWith('{')).every(l => { JSON.parse(l); return true; }), 'stderr JSON logs');

    const duoFile = path.join(out, 'shot-duo.png');
    const duo = oneLine(await run(['--url', site, '--device', 'iphone-duo-unfolded', '--browser', 'webapp', '--out', duoFile]));
    assert.equal(duo.ok, true, JSON.stringify(duo));
    const duoAudit = auditPng(duoFile);
    assert(duoAudit.warm > 20000, 'Duo capture missing the page: ' + JSON.stringify(duoAudit));

    const closed = await new Promise(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
    const unreachable = await run(['--url', `http://127.0.0.1:${closed}/`, '--out', path.join(out, 'never.png'), '--timeout-ms', '30000']);
    assert.equal(unreachable.code, 3, unreachable.stdout);
    assert.deepEqual([oneLine(unreachable).ok, oneLine(unreachable).code], [false, 'URL_UNREACHABLE']);
    assert(oneLine(unreachable).recovery.length > 10);
    assert(!fs.existsSync(path.join(out, 'never.png')));

    const badArgs = await run(['--url', site, '--device', 'no-such-device']);
    assert.equal(badArgs.code, 2);
    assert.equal(oneLine(badArgs).code, 'BAD_ARGS');
    console.log('SHOT_PASS ' + JSON.stringify({ result, audit, duoAudit }));
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
  finally { server.close(); }
});
