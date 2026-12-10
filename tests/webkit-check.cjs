// The WebKit cross-check from a terminal: sizes, user agent, appearance, measurements and screenshots per phone.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-webkit-evidence-'));
const seen = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/seen') { seen.push(Object.fromEntries(url.searchParams)); res.writeHead(204).end(); return; }
  if (url.pathname === '/missing') { res.writeHead(404).end('Missing'); return; }
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>Market hours</title><style>body{margin:32px;font:18px system-ui}</style>
    <main><h1>Market hours</h1><div style="margin:0 -32px;width:390px;height:20px;background:#c33">wide</div></main>
    <script>console.error("planted-error");fetch('/seen?'+new URLSearchParams({ua:navigator.userAgent,w:innerWidth,dpr:devicePixelRatio,dark:matchMedia('(prefers-color-scheme: dark)').matches}));</script>`);
});

async function run(args, expected) {
  const child = spawn(process.execPath, [path.join(root, 'scripts/webkit-check.cjs'), ...args], {cwd: out, env: {...process.env, INIT_CWD: out}});
  let stdout = '', stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  const code = await new Promise(resolve => {
    const timer = setTimeout(() => child.kill('SIGTERM'), 240000);
    child.once('close', status => { clearTimeout(timer); resolve(status); });
  });
  assert.equal(code, expected, stdout + '\n' + stderr.slice(-3000));
  if (expected === 2) return {stdout};
  const file = stdout.split(/\r?\n/).find(line => line.endsWith(path.sep + 'report.json'));
  return {stdout, file, report: JSON.parse(fs.readFileSync(file, 'utf8'))};
}

server.listen(0, '127.0.0.1', async () => {
  try {
    const addr = ':' + server.address().port;
    // Only the 375pt-wide phone overflows a 390pt element.
    const sweep = await run([addr, '--device', 'iphone-se-3,iphone-17-pro', '--appearance', 'dark', '--out', 'reports'], 1);
    assert.match(sweep.report.engine, /^WebKit /);
    const [se, pro] = sweep.report.visits;
    assert.equal(se.passed, false); assert.equal(pro.passed, true);
    assert.match(se.checks.find(c => c.id === 'overflow').detail, /wider than the 375pt/);
    assert(!se.checks.some(c => c.id === 'safe-area'), 'no safe-area claim from an engine without insets');
    assert.match(pro.checks.find(c => c.id === 'console').detail, /planted-error/);
    for (const visit of sweep.report.visits) {
      const png = fs.readFileSync(path.resolve(path.dirname(sweep.file), visit.screenshot));
      assert.equal(png.subarray(1, 4).toString(), 'PNG');
    }
    const reading = seen.find(r => r.w === '402');
    assert(reading && /iPhone; CPU iPhone OS .* Safari/.test(reading.ua) && reading.dpr === '3' && reading.dark === 'true', JSON.stringify(seen));
    assert(sweep.stdout.includes('warn 1 console error'), sweep.stdout);
    await run([addr + '/missing', '--device', 'iphone-17-pro'], 1);
    await run([addr, '--device', 'missing-device'], 2);
    console.log('PASS WebKit cross-check · device size, Safari user agent, dark mode, sideways scroll, console errors, screenshots, HTTP 404 and invalid input. Evidence: ' + out);
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { server.close(); server.closeAllConnections(); }
});
