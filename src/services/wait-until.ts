import { setTimeout as delay } from 'node:timers/promises';

/** What one step of a check may take. A heavy 3D page drawn in software holds its main thread for some 15 s of its first 20. */
export const STEP_FOR = 60000;

export async function deadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Error('The test page did not respond in time.')),ms);
    })]);
  } finally { clearTimeout(timer); }
}

/**
 * Asks until there is an answer or the whole time is spent. One read may take all the time that is left: a page drawing
 * 3D in software holds its main thread for seconds and then answers, and only one that never answers is broken.
 */
export async function waitUntil<T>(read:()=>Promise<T>|T,label:string,
  {signal,failure,timeout=STEP_FOR}:{signal:AbortSignal;failure:()=>string;timeout?:number}):Promise<NonNullable<T>> {
  const end=Date.now()+timeout;
  while(Date.now()<end){
    signal.throwIfAborted();
    const known=failure();
    if(known) throw Error(known);
    const value=await deadline(Promise.resolve(read()),end-Date.now());
    if(value)return value as NonNullable<T>;
    await delay(100,undefined,{signal});
  }
  throw Error('Timed out waiting for '+label+'.');
}
