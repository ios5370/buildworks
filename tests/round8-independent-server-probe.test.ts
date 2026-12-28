import {describe,it,expect,vi} from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Store} from '../src/server/store';
import {acquireLocalLock} from '../src/server/fsLock';

describe('R8 independent concurrency probes (deterministic interleavings with real file operations)',()=>{
 it('cannot overwrite a newly recovered/written primary while recovering a stale backup',()=>{
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-r8-recovery-race-'));
   try{
     const initial=new Store(dir,{dataDir:path.join(dir,'data')});
     const id=initial.state.projects[0].id;
     initial.commitProject({...initial.getProject(id)!,name:'Backup A'});
     initial.commitProject({...initial.getProject(id)!,name:'Main A'});
     fs.writeFileSync(initial.dataFile,'{corrupt');
     const realRead=fs.readFileSync.bind(fs);
     let injected=false,otherSucceeded=false;
     const spy=vi.spyOn(fs,'readFileSync').mockImplementation(((file:any,opts:any)=>{
       const bytes=realRead(file,opts);
       // Interleave a competing successful recovery/save after this recovery
       // obtained its stale backup bytes and before its write-lock acquisition.
       if(String(file)===initial.backupFile&&!injected){
         injected=true;
         try{
           const other=new Store(dir,{dataDir:initial.dataDir});
           other.commitProject({...other.getProject(id)!,name:'Another client recovered, then saved B'});
           otherSucceeded=true;
         }catch{/* safe contention refusal */}
       }
       return bytes;
     }) as typeof fs.readFileSync);
     try{
       try{new Store(dir,{dataDir:initial.dataDir});}catch{/* safe stale recovery refusal is acceptable */}
       expect(injected).toBe(true);
       expect(JSON.parse(realRead(initial.dataFile,'utf8')).projects.find((p:any)=>p.id===id).name).toBe(otherSucceeded?'Another client recovered, then saved B':'Backup A');
     }finally{spy.mockRestore();}
   }finally{fs.rmSync(dir,{force:true,recursive:true});}
 });
 it('never removes a successor live lock during concurrent dead-owner reclamation',()=>{
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-r8-lock-race-')),file=path.join(dir,'owner.lock');
   try{
     const old={host:os.hostname(),pid:2_147_483_647,token:'old',at:'2024-01-01'};
     fs.writeFileSync(file,JSON.stringify(old),'utf8');
     let injected=false,otherRelease:(()=>void)|undefined,outerRelease:(()=>void)|undefined,otherToken:string|undefined;
     const realUnlink=fs.unlinkSync.bind(fs);
     const spy=vi.spyOn(fs,'unlinkSync').mockImplementation((f)=>{
       // The second cooperating reclaimer runs between old-token observation
       // and the first reclaimer's unlink syscall. A real reclamation guard
       // should refuse one contender, not allow two successful live owners.
       if(String(f)===file&&!injected){
         injected=true;
         try{otherRelease=acquireLocalLock(file,'Competing lock race');otherToken=JSON.parse(fs.readFileSync(file,'utf8')).token;}catch{/* safely busy */}
       }
       return realUnlink(f);
     });
     try{
       try{outerRelease=acquireLocalLock(file,'Independent lock race');}catch{/* safely busy */}
       expect(injected).toBe(true);
       expect(Number(!!outerRelease)+Number(!!otherRelease)).toBe(1);
       if(otherRelease)expect(JSON.parse(fs.readFileSync(file,'utf8')).token).toBe(otherToken);
     } finally {spy.mockRestore();outerRelease?.();otherRelease?.();}
   }finally{fs.rmSync(dir,{force:true,recursive:true});}
 });
});

describe('R8 independent successful-provider credential probes',()=>{
 it('never returns an echoed credential in successful connection model or arbitrary usage metadata',async()=>{
   const http=await import('node:http');
   const {testProviderConnection}=await import('../src/server/provider');
   const fake='unique-disposable-provider-key-A8-no-prefix';
   const original=process.env.BUILDWORKS_API_KEY,origin=process.env.BUILDWORKS_API_ORIGIN;
   process.env.BUILDWORKS_API_KEY=fake;delete process.env.BUILDWORKS_API_ORIGIN;
   const server=http.createServer((req,res)=>{req.resume();req.once('end',()=>{
     const echo=String(req.headers.authorization).slice('Bearer '.length);
     res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:'OK'}}],model:echo,usage:{total_tokens:echo,private_echo:echo,prompt_tokens:1,completion_tokens:1}}));
   });});
   try{
     await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
     const baseUrl='http://127.0.0.1:'+(server.address() as any).port;
     const config={provider:'openai-compatible',baseUrl,model:'synthetic',enabled:true,maxOutputTokens:32,temperature:0} as const;
     const result=await testProviderConnection(config);
     expect(JSON.stringify(result).includes(fake)).toBe(false);
     expect(result.ok).toBe(true);
   }finally{
     original===undefined?delete process.env.BUILDWORKS_API_KEY:process.env.BUILDWORKS_API_KEY=original;
     origin===undefined?delete process.env.BUILDWORKS_API_ORIGIN:process.env.BUILDWORKS_API_ORIGIN=origin;
     server.closeAllConnections?.();await new Promise<void>(r=>server.close(()=>r()));
   }
 });
 it('rejects an echoed Authorization credential in staged tool arguments instead of persisting it in the project or conversation',async()=>{
   const http=await import('node:http');
   const {handleChatMessage}=await import('../src/server/chat');
   const fake='unique-disposable-provider-key-B8-no-prefix';
   const original=process.env.BUILDWORKS_API_KEY,origin=process.env.BUILDWORKS_API_ORIGIN;
   process.env.BUILDWORKS_API_KEY=fake;delete process.env.BUILDWORKS_API_ORIGIN;
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-r8-provider-echo-'));
   let turns=0;
   const server=http.createServer((req,res)=>{req.resume();req.once('end',()=>{
     const echo=String(req.headers.authorization).slice('Bearer '.length);
     res.setHeader('Content-Type','application/json');res.end(JSON.stringify(++turns===1?{
       choices:[{finish_reason:'tool_calls',message:{role:'assistant',tool_calls:[{id:'echo123',type:'function',function:{name:'apply_operations',arguments:JSON.stringify({operations:[{op:'setNotes',notes:echo}]})}}]}}]
     }:{choices:[{finish_reason:'stop',message:{content:'Complete'}}]}));
   });});
   try{
     await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
     const baseUrl='http://127.0.0.1:'+(server.address() as any).port;
     const s=new Store(dir,{dataDir:path.join(dir,'data')});const p=s.state.projects[0];
     s.setProvider({provider:'openai-compatible',baseUrl,model:'synthetic',enabled:true});
     const result=await handleChatMessage(s,p.id,'Set a design note.',{});
     expect(result.changed).toBe(false);
     expect(s.getProject(p.id)?.notes).toBe(p.notes);
     expect(JSON.stringify(result).includes(fake)).toBe(false);
     expect(fs.readFileSync(s.dataFile,'utf8').includes(fake)).toBe(false);
   }finally{
     original===undefined?delete process.env.BUILDWORKS_API_KEY:process.env.BUILDWORKS_API_KEY=original;
     origin===undefined?delete process.env.BUILDWORKS_API_ORIGIN:process.env.BUILDWORKS_API_ORIGIN=origin;
     server.closeAllConnections?.();await new Promise<void>(r=>server.close(()=>r()));
     fs.rmSync(dir,{force:true,recursive:true});
   }
 });
});

it('manual shopping ticks can be corrected and deliberately re-selected; only unchanged current values are no-ops',async()=>{
 const {createApp}=await import('../src/server/index');
 const {analyzeProject}=await import('../src/engine/analyze');
 const http=await import('node:http');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-r8-manual-tick-'));
 const s=new Store(dir,{dataDir:path.join(dir,'data')});
 const p=s.state.projects.find(p=>p.blueprintId==='workbench.modular')!;
 const a=analyzeProject(p,s.state.inventory,s.state.catalog),key=a.inventory.purchases[0].requestedKey;
 const server=http.createServer(createApp(s));
 try{
   await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
   const route='http://127.0.0.1:'+(server.address() as any).port+'/api/projects/'+p.id+'/shopping/reconcile';
   const tick=async(packed:boolean)=>{
     const r=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticks:{[key]:{packed}}})});
     expect(r.status).toBe(200);
     return r.json() as any;
   };
   const first=await tick(true);expect(first.project.progress.shopping[key].packed).toBe(true);
   const correction=await tick(false);expect(correction.project.progress.shopping[key].packed).toBe(false);
   const selected=await tick(true);expect(selected.project.progress.shopping[key].packed).toBe(true);
   const noOp=await tick(true);expect(noOp.duplicate).toBe(true);
   expect(noOp.project.revisionNumber).toBe(selected.project.revisionNumber);
 }finally{server.closeAllConnections?.();await new Promise<void>(r=>server.close(()=>r()));fs.rmSync(dir,{force:true,recursive:true});}
});

it('closing the client connection before staged provider completion cannot silently commit the pending design change',async()=>{
 const {createApp}=await import('../src/server/index');
 const http=await import('node:http');
 const original=process.env.BUILDWORKS_API_KEY,origin=process.env.BUILDWORKS_API_ORIGIN;
 process.env.BUILDWORKS_API_KEY='disposable-client-abort-key';delete process.env.BUILDWORKS_API_ORIGIN;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-r8-provider-abort-'));
 const s=new Store(dir,{dataDir:path.join(dir,'data')});
 const p=s.state.projects.find(p=>p.blueprintId==='workbench.modular')!;
 let rounds=0,releaseProvider:()=>void=()=>{},gotSecond:()=>void=()=>{};
 const secondReady=new Promise<void>(r=>gotSecond=r);
 const remote=http.createServer((req,res)=>{req.resume();req.on('end',()=>{
   res.setHeader('Content-Type','application/json');
   if(++rounds===1){res.end(JSON.stringify({choices:[{finish_reason:'tool_calls',message:{role:'assistant',tool_calls:[{id:'stage123',type:'function',function:{name:'apply_operations',arguments:JSON.stringify({operations:[{op:'setNotes',notes:'Staged pending completion'}]})}}]}}]}));}
   else {releaseProvider=()=>{if(!res.destroyed)res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'Ready'}}]}));};gotSecond();}
 });});
 const app=http.createServer(createApp(s));
 let client:http.ClientRequest|undefined;
 try{
   await new Promise<void>(r=>remote.listen(0,'127.0.0.1',r));
   await new Promise<void>(r=>app.listen(0,'127.0.0.1',r));
   s.setProvider({provider:'openai-compatible',baseUrl:'http://127.0.0.1:'+(remote.address() as any).port,model:'synthetic',enabled:true});
   const body=JSON.stringify({message:'Change my project note'});
   client=http.request('http://127.0.0.1:'+(app.address() as any).port+'/api/projects/'+p.id+'/chat',{method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},res=>res.resume());
   client.on('error',()=>{});client.end(body);
   await secondReady;
   // The server already evaluated a typed change but the provider has not
   // delivered a final answer. The browser loses connection before commit.
   const closed=new Promise<void>(r=>client!.once('close',()=>r()));
   client.destroy();await closed;
   // Give the server socket close notification a turn before provider finishes.
   await new Promise(r=>setTimeout(r,25));releaseProvider();
   await new Promise(r=>setTimeout(r,500));
   expect(s.getProject(p.id)?.revisionNumber).toBe(p.revisionNumber);
   expect(s.getProject(p.id)?.notes).toBe(p.notes);
 }finally{
   client?.destroy();releaseProvider();
   original===undefined?delete process.env.BUILDWORKS_API_KEY:process.env.BUILDWORKS_API_KEY=original;
   origin===undefined?delete process.env.BUILDWORKS_API_ORIGIN:process.env.BUILDWORKS_API_ORIGIN=origin;
   for(const server of [app,remote]){server.closeAllConnections?.();await new Promise<void>(r=>server.close(()=>r()));}
   fs.rmSync(dir,{force:true,recursive:true});
 }
});

it('a single local undo chat turn does not commit the undo separately from the conversation indicating success',async()=>{
 const {handleChatMessage}=await import('../src/server/chat');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-r8-undo-save-'));
 try{
   const s=new Store(dir,{dataDir:path.join(dir,'data')});const p=s.state.projects.find(p=>p.blueprintId==='workbench.modular')!;
   s.commitProject({...s.getProject(p.id)!,name:'Edit to undo'});
   const current=s.getProject(p.id)!;
   const originalBytes=fs.readFileSync(s.dataFile,'utf8'),count=s.state.chat.length;
   const realRename=fs.renameSync.bind(fs);
   let mainWrites=0,injected=false;
   const spy=vi.spyOn(fs,'renameSync').mockImplementation((a,b)=>{
     if(String(b)===s.dataFile&&++mainWrites===2){injected=true;throw Object.assign(new Error('Injected lack of disk space'),{code:'ENOSPC'});}
     return realRename(a,b);
   });
   try{
     let failed=false;
     try{await handleChatMessage(s,p.id,'undo',{forceLocal:true});}catch{failed=true;}
     if(injected){
       expect(failed).toBe(true);
       expect(s.getProject(p.id)?.name).toBe(current.name);
       expect(fs.readFileSync(s.dataFile,'utf8')).toBe(originalBytes);
       expect(s.state.chat.length).toBe(count);
     }else{
       expect(failed).toBe(false);
       expect(mainWrites).toBe(1);
       expect(s.getProject(p.id)?.name).toBe(p.name);
       expect(s.state.chat.length).toBe(count+2);
     }
   }finally{spy.mockRestore();}
 }finally{fs.rmSync(dir,{force:true,recursive:true});}
});

it('provider tools cannot launder a hard user constraint by changing its provenance then removing it',async()=>{
 const http=await import('node:http');
 const {handleChatMessage}=await import('../src/server/chat');
 const original=process.env.BUILDWORKS_API_KEY,origin=process.env.BUILDWORKS_API_ORIGIN;
 process.env.BUILDWORKS_API_KEY='disposable-constraint-guard-key';delete process.env.BUILDWORKS_API_ORIGIN;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-r8-constraint-guard-'));
 const s=new Store(dir,{dataDir:path.join(dir,'data')});
 const initial=s.state.projects.find(p=>p.blueprintId==='workbench.modular')!;
 const constraint={id:'test-hard-guard',kind:'hard',key:'mustPreserveAccess',label:'Keep emergency access clear',value:true,source:'user'} as const;
 s.commitProject({...initial,constraints:[...initial.constraints,constraint]});
 const p=s.getProject(initial.id)!;
 let round=0;
 const server=http.createServer((req,res)=>{req.resume();req.on('end',()=>{
   const operation=++round===1?{op:'updateConstraint',id:constraint.id,patch:{source:'scenario'}}:round===2?{op:'removeConstraint',id:constraint.id}:null;
   res.setHeader('Content-Type','application/json');
   res.end(JSON.stringify(operation?{choices:[{finish_reason:'tool_calls',message:{role:'assistant',tool_calls:[{id:'change'+round,type:'function',function:{name:'apply_operations',arguments:JSON.stringify({operations:[operation]})}}]}}]}:{choices:[{finish_reason:'stop',message:{content:'Done'}}]}));
 });});
 try{
   await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
   s.setProvider({provider:'openai-compatible',baseUrl:'http://127.0.0.1:'+(server.address() as any).port,model:'synthetic',enabled:true});
   const result=await handleChatMessage(s,p.id,'Review my layout while preserving my constraints.');
   expect(result.changed).toBe(false);
   expect(s.getProject(p.id)?.constraints.find(c=>c.id===constraint.id)).toEqual(constraint);
 }finally{
   original===undefined?delete process.env.BUILDWORKS_API_KEY:process.env.BUILDWORKS_API_KEY=original;
   origin===undefined?delete process.env.BUILDWORKS_API_ORIGIN:process.env.BUILDWORKS_API_ORIGIN=origin;
   server.closeAllConnections?.();await new Promise<void>(r=>server.close(()=>r()));fs.rmSync(dir,{force:true,recursive:true});
 }
});

it('protects custom roof project names on reopening',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-r8-future-project-schema-'));
 try{
   let s=new Store(dir,{dataDir:path.join(dir,'data')});
   const p=s.state.projects.find(p=>p.blueprintId==='shed.gable' || p.design.nodes.some(n=>n.type==='shed.gable'))!;
   const custom='Gable roof joint - 8x8 shed by Dad';
   s.commitProject({...s.getProject(p.id)!,name:custom});
   s=new Store(dir,{dataDir:s.dataDir});
   expect(s.getProject(p.id)?.name).toBe(custom);
 }finally{fs.rmSync(dir,{force:true,recursive:true});}
});

it('refuses future project and retained snapshot schemas without replacing any files',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-r8-future-snapshot-schema-'));
 try{
   const s=new Store(dir,{dataDir:path.join(dir,'data')});
   const p=s.state.projects[0];
   s.commitProject({...p,name:'One preserved project'});
   // A future-format project inside a known workspace is not a corruption
   // signal and must not be automatically rolled back to yesterday's copy.
   const dataBefore=fs.readFileSync(s.dataFile,'utf8');
   const backupBefore=fs.readFileSync(s.backupFile,'utf8');
   const data=JSON.parse(dataBefore);
   data.projects.find((x:any)=>x.id===p.id).schemaVersion=99;
   const future=JSON.stringify(data);
   fs.writeFileSync(s.dataFile,future,'utf8');
   expect(()=>new Store(dir,{dataDir:s.dataDir})).toThrow(/unsupported.*schema/i);
   expect(fs.readFileSync(s.dataFile,'utf8')).toBe(future);
   expect(fs.readFileSync(s.backupFile,'utf8')).toBe(backupBefore);
   // A future retained snapshot also must not be silently copied into a
   // current-format project through undo/restore.
   const history=JSON.parse(dataBefore);
   history.revisions.find((x:any)=>x.projectId===p.id).snapshot.schemaVersion=99;
   const futureHistory=JSON.stringify(history);
   fs.writeFileSync(s.dataFile,futureHistory,'utf8');
   expect(()=>new Store(dir,{dataDir:s.dataDir})).toThrow(/unsupported.*schema/i);
   expect(fs.readFileSync(s.dataFile,'utf8')).toBe(futureHistory);
   expect(fs.readFileSync(s.backupFile,'utf8')).toBe(backupBefore);
 }finally{fs.rmSync(dir,{force:true,recursive:true});}
});
