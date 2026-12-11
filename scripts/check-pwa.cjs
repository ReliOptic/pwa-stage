// Start the installation check from the project's terminal or a CI job.
const { parseArgs } = require('node:util');
const { existsSync, mkdtempSync } = require('node:fs');
const { rm } = require('node:fs/promises');
const { spawn } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');

const usage = `npm run pwa:check -- <preview-url> [options]

  --device <ids>      Device preset, a comma-separated list, or all = one phone per screen class
                      (default: iphone-17-pro)
  --browser <name>    safari, chrome, or both (default: both; safari when several devices)
  --appearance <m>    light or dark (default: light)
  --orientation <o>   portrait (the preset's own size, default) or landscape (the preset turned: the iPhone Duo inner
                      display, 951x669, stood upright is 669x951)
  --language <tag>    Website language, e.g. ar-EG
  --timezone <zone>   IANA time zone, e.g. Africa/Cairo
  --out <directory>   Parent for per-run HTML and JSON (default: pwa-stage-reports)
  --list-devices      Print available device IDs
  --verbose           Show Chromium and Stage logs (hidden unless the run errors)
  --help              Show this help

Exit codes: 0 passed, 1 project check failed, 2 usage or runner error.`;

const SANDBOX_FATAL = /FATAL:.*sandbox|No usable sandbox/i;
const NOISE = [
  /^\[\d+:\d{4}\/\d+\.\d+:FATAL:.*sandbox/i,
  /^The SUID sandbox helper|^No usable sandbox/,
  /^\[\d+:\d{4}\/\d+\.\d+:(ERROR|WARNING|INFO|VERBOSE\d*):/,
  /^\{"timestamp":"[^"]+","level":"(info|debug)"/
];

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: {
      device:{type:'string',default:'iphone-17-pro'}, browser:{type:'string',default:''}, appearance:{type:'string',default:'light'}, orientation:{type:'string',default:'portrait'},
      language:{type:'string',default:''}, timezone:{type:'string',default:''},
      out:{type:'string',default:'pwa-stage-reports'}, 'list-devices':{type:'boolean'}, verbose:{type:'boolean'}, help:{type:'boolean',short:'h'}
    }
  });
  if (values.help) { console.log(usage); return 0; }
  const root = path.resolve(__dirname, '..');
  const entry = path.join(root, 'dist-electron/check-pwa.js');
  if (!existsSync(entry) || !existsSync(path.join(root,'dist/index.html'))) throw Error('Build PWA Stage first with npm run build.');
  if (values['list-devices']) {
    const { DEVICE_PRESETS } = require('../dist-electron/config/device-presets.config');
    for (const preset of DEVICE_PRESETS) console.log(preset.id + '  ' + preset.name);
    return 0;
  }
  if (positionals.length !== 1) throw Error(usage);
  const { parseDeviceList } = require('../dist-electron/services/device-sweep');
  const devices = parseDeviceList(values.device);
  const choice = values.browser || (devices.length > 1 ? 'safari' : 'both');
  if (!['safari','chrome','both'].includes(choice)) throw Error('Choose safari, chrome, or both for --browser.');
  if (!['light','dark'].includes(values.appearance)) throw Error('Choose light or dark for --appearance.');
  if (!['portrait','landscape'].includes(values.orientation)) throw Error('Choose portrait or landscape for --orientation.');
  if (!values.out.trim()) throw Error('Choose a directory for --out.');
  const binary = require('electron');
  const { stageRequest } = require('../dist-electron/services/journey-planner');
  const { regionLanguage, regionTimeZone } = require('../dist-electron/utils/region.util');
  const request = stageRequest({
    addresses: positionals, devices,
    browsers: choice === 'both' ? ['ios-safari','ios-chrome'] : ['ios-'+choice]
  });
  const language = regionLanguage(values.language), timeZone = regionTimeZone(values.timezone);
  if (language === null || timeZone === null) throw Error('Use a supported BCP 47 language and IANA time zone.');
  const output = path.resolve(process.env.INIT_CWD || process.cwd(), values.out);
  const switches = [];
  if (process.platform === 'linux') {
    switches.push('--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader');
    // Cloud workspaces and containers run as root, where Chromium refuses to start with its sandbox.
    // Electron's own check is bypassed only for root; other users keep the normal sandbox.
    if (process.getuid?.() === 0) {
      switches.push('--no-sandbox');
      console.error('Running as root: Chromium sandbox is off for this check (a disposable runner is expected).');
    }
    if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
      // Electron's headless display otherwise clamps hidden windows to 1 × 1.
      switches.push('--ozone-platform=headless','--ozone-override-screen-size=1920,1200');
    }
  }
  const profile = mkdtempSync(path.join(os.tmpdir(),'pwa-stage-check-'));
  const launch = async extra => {
    const child = spawn(binary,[...extra,...switches,entry],{stdio:['inherit','pipe','pipe'],env:{
      ...process.env, PWA_STAGE_CHECK:JSON.stringify({request,language,timeZone,output,profile,dark:values.appearance==='dark',orientation:values.orientation})
    }});
    // Chromium's GPU/D-Bus errors and Stage's info log lines outnumber the result several times over in a
    // headless container. Hide them unless asked; keep them so a runner error can still show what happened.
    const hidden = [];
    const forward = (stream, target) => {
      let pending = '';
      const line = text => {
        if (!values.verbose && NOISE.some(pattern => pattern.test(text))) { hidden.push(text); if (hidden.length > 200) hidden.shift(); return; }
        target.write(text + '\n');
      };
      stream.setEncoding('utf8');
      stream.on('data', chunk => {
        pending += chunk;
        const lines = pending.split('\n');
        pending = lines.pop();
        lines.forEach(line);
      });
      stream.on('end', () => { if (pending) line(pending); });
    };
    forward(child.stdout, process.stdout);
    forward(child.stderr, process.stderr);
    const interrupt = () => child.kill('SIGINT');
    const terminate = () => child.kill('SIGTERM');
    process.once('SIGINT',interrupt);
    process.once('SIGTERM',terminate);
    try {
      const code = await new Promise((resolve,reject) => {
        child.once('error',reject);
        child.once('close',(code,signal)=>resolve(code ?? (signal==='SIGINT' ? 130 : signal==='SIGTERM' ? 143 : 2)));
      });
      return {code,hidden};
    } finally {
      process.off('SIGINT',interrupt);
      process.off('SIGTERM',terminate);
    }
  };
  try {
    let {code,hidden} = await launch([]);
    // A GitHub runner or a locked-down container has no usable Chromium sandbox for an ordinary user.
    // Say so and run again without it; the first attempt never reached a page.
    if (code !== 0 && code !== 1 && process.platform === 'linux' && !switches.includes('--no-sandbox') && hidden.some(line => SANDBOX_FATAL.test(line))) {
      console.error('No usable Chromium sandbox here: running again with it off (a disposable runner is expected).');
      ({code,hidden} = await launch(['--no-sandbox']));
    }
    if (code !== 0 && code !== 1 && hidden.length) {
      console.error('Runner log (hidden lines, last '+Math.min(hidden.length,40)+'):');
      console.error(hidden.slice(-40).join('\n'));
    }
    return code;
  } finally {
    await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:100});
  }
}
main().then(code=>{process.exitCode=code;}).catch(error=>{console.error(error.message);process.exitCode=2;});
