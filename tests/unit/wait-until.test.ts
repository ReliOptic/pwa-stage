import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STEP_FOR, waitUntil } from '../../src/services/wait-until';

/** A page's main thread held for a while: what was asked of it is answered only after. */
const heldFor = (ms:number,value:unknown=true) => () => new Promise(resolve=>setTimeout(()=>resolve(value),ms));
const signal = new AbortController().signal;

describe('waiting for a page', () => {
  beforeEach(()=>{vi.useFakeTimers();});
  afterEach(()=>{vi.useRealTimers();});

  it('waits out a page that is busy for longer than one read used to be given', async () => {
    const done=waitUntil(heldFor(12000,'here'),'the installed icon',{signal,failure:()=>''});
    await vi.advanceTimersByTimeAsync(12000);
    await expect(done).resolves.toBe('here');
  });

  it('gives every step a minute: a heavy 3D page in software answers late, and is not broken', async () => {
    const done=waitUntil(heldFor(45000,'here'),'website details',{signal,failure:()=>''});
    await vi.advanceTimersByTimeAsync(45000);
    await expect(done).resolves.toBe('here');
    expect(STEP_FOR).toBe(60000);
  });

  it('gives the reading of the layout the same minute', () => {
    const session=readFileSync(new URL('../../src/services/stage-session.ts',import.meta.url),'utf8');
    expect(session).toMatch(/layoutProbeExpression\(insets,island\),returnByValue:true\s*\}\),STEP_FOR\)/);
  });

  it('still fails a page that never answers, once its whole time is spent', async () => {
    const start=Date.now(), done=waitUntil(()=>new Promise(()=>{}),'the installed icon',{signal,failure:()=>'',timeout:22000})
      .then(()=>'answered',error=>error.message+' '+(Date.now()-start));
    await vi.advanceTimersByTimeAsync(60000);
    expect(await done).toBe('The test page did not respond in time. 22000');
  });

  it('names what never came on a page that does answer', async () => {
    const done=waitUntil(()=>false,'the share sheet',{signal,failure:()=>'',timeout:3000}).catch(error=>error.message);
    await vi.advanceTimersByTimeAsync(4000);
    expect(await done).toBe('Timed out waiting for the share sheet.');
  });

  it('stops at once on a failure already known', async () => {
    await expect(waitUntil(()=>true,'x',{signal,failure:()=>'The page returned HTTP 500.'})).rejects.toThrow('The page returned HTTP 500.');
  });
});
