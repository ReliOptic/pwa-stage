// Serves docs/fidelity and saves the probe's reading, so Xcode's iOS Simulator can be compared without copying numbers by hand.
//   node scripts/fidelity-collect.cjs --out xcode-iphone-17-pro.json [--port 8765]
//   xcrun simctl openurl booted "http://localhost:8765/probe.html?post"      (add &statusbar=default for an opaque bar)
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { parseArgs } = require('node:util');

const { values } = parseArgs({ options: { out: { type: 'string' }, port: { type: 'string', default: '8765' } } });
if (!values.out) { console.error('usage: node scripts/fidelity-collect.cjs --out <file.json> [--port 8765]'); process.exit(2); }
const root = path.join(__dirname, '../docs/fidelity');
const log = (event, extra) => console.log(JSON.stringify({ level: 'info', event, ...extra }));

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/result') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const reading = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        fs.writeFileSync(values.out, JSON.stringify(reading, null, 1) + '\n');
        log('reading_saved', { out: values.out, env: reading.env, inner: reading.inner, userAgent: reading.userAgent });
        res.writeHead(204).end();
        server.close();
      } catch (error) {
        console.error(JSON.stringify({ level: 'error', event: 'reading_rejected', message: String(error.message) }));
        res.writeHead(400).end();
      }
    });
    return;
  }
  const file = path.join(root, url.pathname === '/' ? 'probe.html' : path.basename(url.pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html' : 'application/json' }).end(fs.readFileSync(file));
});
server.listen(Number(values.port), () => log('listening', { url: `http://localhost:${values.port}/probe.html?post` }));
