import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

/** Exclusive lock shared by local processes, without relying on ports or elapsed wall time.
 * A stale lock can be reclaimed only if its owner is demonstrably dead on the same host.
 * Any ambiguity fails closed; no broad path deletion or timeout-based stealing. */
export function acquireLocalLock(file: string, description: string): () => void {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const token=crypto.randomUUID(), host=os.hostname();
  const record={pid:process.pid,host,token,at:new Date().toISOString()};
  const create=()=>{
    const fd=fs.openSync(file,'wx',0o600);
    try{fs.writeFileSync(fd,JSON.stringify(record),'utf8');fs.fsyncSync(fd);}
    catch(err){try{fs.unlinkSync(file);}catch{/* preserve original error */}throw err;}
    finally{fs.closeSync(fd);}
  };
  try{create();}
  catch(err){
    if((err as NodeJS.ErrnoException).code!=='EEXIST')throw err;
    // Serialize reclaimers without stealing the reclamation guard. Ordinary contenders may
    // create a new lock if the previous one has been removed, but we never unlink that new lock.
    const guard=file+'.reclaim';
    let guardFd: number;
    try { guardFd=fs.openSync(guard,'wx',0o600); }
    catch (guardError) {
      if((guardError as NodeJS.ErrnoException).code!=='EEXIST')throw guardError;
      throw new Error(`${description}: recovery is in progress or its guard is stale. Retry; if it remains blocked, verify no writer is running before recovering the workspace.`);
    }
    try {
      if(!fs.existsSync(file)){create();return release();}
      let old:{pid?:number;host?:string;token?:string};
      try{old=JSON.parse(fs.readFileSync(file,'utf8'));}catch{throw new Error(`${description}: lock unreadable or another process is opening it. Retry after the owner finishes; no data were changed.`);}
      if(old.host!==host||!Number.isSafeInteger(old.pid)||Number(old.pid)<1||typeof old.token!=='string')throw new Error(`${description}: lock has an uncertain owner. Do not delete it while another workspace may be open.`);
      let dead=false;try{process.kill(Number(old.pid),0);}catch(e){dead=(e as NodeJS.ErrnoException).code==='ESRCH';}
      if(!dead)throw new Error(`${description}: already open or saving (process ${old.pid}). Retry from a fresh workspace.`);
      const observed=JSON.parse(fs.readFileSync(file,'utf8'));
      if(observed.token!==old.token)throw new Error(`${description}: owner changed. Retry safely.`);
      fs.unlinkSync(file);
      create(); // if an ordinary contender won, this fails without deleting its live lock
    } finally {
      fs.closeSync(guardFd);
      try{fs.unlinkSync(guard);}catch{/* no stale guard stealing */}
    }
  }
  function release():()=>void { return ()=>{try{if(JSON.parse(fs.readFileSync(file,'utf8')).token===token)fs.unlinkSync(file);}catch{/* never delete another process's lock */}}; }
  return release();
}
