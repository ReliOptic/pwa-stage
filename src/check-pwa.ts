import { app, screen } from 'electron';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadSimulatorEnvConfig } from './config/env.config';
import { createInstallReport, runInstallChecks } from './services/install-check';
import { reportHtml } from './services/journey-report';
import { createDefaultSimulatorState } from './services/storage';
import { Orientation } from './types/device.types';
import type { JourneyReport, JourneyVisit, StageCheckRequest } from './types/journey.types';

interface CheckOptions {
  request: StageCheckRequest;
  language: string;
  timeZone: string;
  output: string;
  profile: string;
  dark?: boolean;
  orientation?: Orientation;
}

function checkFailure(visit: JourneyVisit): string | null {
  if (visit.outcome !== 'verified') return visit.note || 'Home Screen launch could not be verified.';
  if (!visit.installation?.manifest) return visit.note || 'No readable manifest.';
  const failures = visit.installation.checks?.filter(check => check.level === 'fail') ?? [];
  return failures.length ? failures.map(check => check.title + ' · ' + check.detail).join('\n') : null;
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

async function save(output: string, report: JourneyReport, images: Map<number,string>, stills: Map<number,Buffer>, passed: boolean) {
  const directory = path.join(output,report.id);
  const temporary = await mkdtemp(path.join(output,'.pending-'));
  try {
    const html = reportHtml(report,images,new Map());
    // The installed app on each device as a PNG an agent can open, next to the report.
    await mkdir(path.join(temporary,'screens'));
    const used = new Set<string>();
    const visits = await Promise.all(report.visits.map(async visit => {
      const frame = visit.frames.find(f => stills.has(f.id));
      let screenshot: string | undefined;
      if (frame) {
        let name = slug(visit.persona) || 'visit', n = 1;
        while (used.has(name)) name = slug(visit.persona) + '-' + ++n;
        used.add(name);
        screenshot = 'screens/' + name + '.png';
        await writeFile(path.join(temporary,screenshot),stills.get(frame.id)!);
      }
      return {...visit, passed:checkFailure(visit) === null, screenshot};
    }));
    const json = JSON.stringify({schemaVersion:1, engine:'Chromium ' + process.versions.chrome, passed, ...report, visits},null,2) + '\n';
    await writeFile(path.join(temporary,'report.html'),html);
    await writeFile(path.join(temporary,'report.json'),json);
    await rename(temporary,directory);
    return {directory, screens: visits.map(v => v.screenshot && path.join(directory,v.screenshot))};
  } finally {
    await rm(temporary,{force:true,recursive:true});
  }
}

async function main(): Promise<number> {
  const options: CheckOptions = JSON.parse(process.env.PWA_STAGE_CHECK || '{}');
  delete process.env.PWA_STAGE_CHECK;
  app.setPath('userData',options.profile);
  app.setPath('sessionData',options.profile);
  // A hidden Stage window is closed between browser runs.
  app.on('window-all-closed',()=>{});
  const controller = new AbortController();
  process.once('SIGINT',()=>controller.abort());
  process.once('SIGTERM',()=>controller.abort());
  const config = loadSimulatorEnvConfig({});
  if (!config.ok) throw Error(config.error.message);
  await mkdir(options.output,{recursive:true});
  await app.whenReady();
  const display = screen.getPrimaryDisplay().size;
  if (display.width <= 1 || display.height <= 1) throw Error('Electron could not create a display for device captures.');
  // Each run opens the supplied URL, even when a dev server uses the desktop start page's address.
  const env = {...config.value, quickBookmarks:[]};
  const state = {...createDefaultSimulatorState(env), previewLanguage:options.language, previewTimeZone:options.timeZone, darkMode:options.dark === true, orientation:options.orientation === Orientation.LANDSCAPE ? Orientation.LANDSCAPE : Orientation.PORTRAIT};
  const report = createInstallReport(options.request,state);
  console.log('Checking ' + report.origin + ' · ' + report.device);
  const images = new Map<number,string>();
  const stills = new Map<number,Buffer>();
  await runInstallChecks(options.request,report,state,env,images,controller.signal,undefined,stills);
  let failures = 0;
  const warnings = new Map<string,{detail:string; visits:string[]}>();
  for (const visit of report.visits) {
    const failure = checkFailure(visit);
    if (failure !== null) failures++;
    console.log((failure === null ? 'PASS ' : 'FAIL ') + visit.persona + ' · ' + (failure ?? visit.installation?.path));
    for (const check of visit.installation?.checks ?? []) {
      if (check.level === 'warn') (warnings.get(check.title) ?? warnings.set(check.title,{detail:check.detail,visits:[]}).get(check.title)!).visits.push(visit.persona);
    }
  }
  // Warnings do not fail the run, but a terminal reader should not have to open the JSON to see them.
  // A warning shared by every visit is printed once.
  for (const [title,{detail,visits}] of warnings) {
    const where = visits.length === report.visits.length ? 'all ' + visits.length : visits.length + ' of ' + report.visits.length + ': ' + visits.join(', ');
    console.log('warn ' + title + ' · ' + detail + ' [' + where + ']');
  }
  report.status = 'completed';
  report.message = (report.iterations - failures) + ' of ' + report.iterations + ' PWA checks passed';
  const {directory, screens} = await save(options.output,report,images,stills,failures===0);
  for (const file of screens) if (file) console.log('screen ' + file);
  console.log(path.join(directory,'report.html'));
  console.log(path.join(directory,'report.json'));
  return failures === 0 ? 0 : 1;
}
main().then(code=>app.exit(code)).catch(error=>{console.error(error.message);app.exit(2);});
