import {describe, it, expect, vi} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {Store} from '../src/server/store';
import {acquireWorkspaceLock, createApp} from '../src/server/index';
import {providerStatus, testProviderConnection, configureStoredProviderKey} from '../src/server/provider';
import {providerOrigin} from '../src/server/providerOrigin';
import {handleChatMessage} from '../src/server/chat';
import {createEmptyProject} from '../src/engine/templates';
import {analyzeProject} from '../src/engine/analyze';
import {shoppingFingerprint} from '../src/engine/portableChecklist';
import {applyOperations} from '../src/engine/operations';
import {createExportBundle} from '../src/server/exports';

const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'bw-r8-root-'));
const fixture=()=>{const dir=tmp();return {dir,store:new Store(dir,{dataDir:path.join(dir,'data')})};};
const cleanup=(dir:string)=>fs.rmSync(dir,{recursive:true,force:true});
const keys=['DEEPSEEK_API_KEY','OPENAI_API_KEY','BUILDWORKS_API_KEY','BUILDWORKS_API_ORIGIN'] as const;
function isolatedEnv(){const original=keys.map(k=>process.env[k]);keys.forEach(k=>delete process.env[k]); configureStoredProviderKey(undefined); return ()=>keys.forEach((k,i)=>original[i]===undefined?delete process.env[k]:process.env[k]=original[i]!);}
async function bind(server:http.Server){await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+(server.address() as any).port;}
async function close(server:http.Server){server.closeAllConnections?.();await new Promise<void>(r=>server.close(()=>r()));}
function request(base:string, route:string, body:unknown, method='POST'){return fetch(base+route,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
const reply=(content:string)=>({choices:[{finish_reason:'stop',message:{content,role:'assistant'}}]});
const call=(name:string,args:any,id='t')=>({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id,type:'function',function:{name,arguments:JSON.stringify(args)}}]}}]});
function mock(handler:(body:any,req:http.IncomingMessage,res:http.ServerResponse)=>void){return http.createServer((req,res)=>{let s='';req.on('data',c=>s+=c);req.on('end',()=>handler(JSON.parse(s||'{}'),req,res));});}
function json(res:http.ServerResponse,data:unknown){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));}

describe('R8 durable state and real workspace isolation',()=>{
 it('refuses a changed primary and preserves the other writer and both in-memory views',()=>{
  const {dir,store:s}=fixture();
  try{
   const p=s.state.projects[0];const other=new Store(dir,{dataDir:s.dataDir});
   other.commitProject({...other.getProject(p.id)!,name:'Other writer saved'},{expectedBaseRevision:p.revisionNumber});
   const bytes=fs.readFileSync(s.dataFile,'utf8');
   expect(()=>s.commitProject({...p,name:'Stale replacement'},{expectedBaseRevision:p.revisionNumber})).toThrow(/changed on disk/);
   expect(s.getProject(p.id)?.name).toBe(p.name);expect(fs.readFileSync(s.dataFile,'utf8')).toBe(bytes);
   expect(new Store(dir,{dataDir:s.dataDir}).getProject(p.id)?.name).toBe('Other writer saved');
  }finally{cleanup(dir);}
 });
 it('atomic batch failure cannot leave new project or partial catalogue/message writes',()=>{
  const {dir,store:s}=fixture();try{
   const before=fs.readFileSync(s.dataFile,'utf8'), count=s.state.projects.length;
   expect(()=>s.runAtomic(()=>{const p=s.addNewProject(createEmptyProject({name:'Should roll back'}));s.addChatMessage({projectId:p.id,role:'user',content:'Should not persist'});throw new Error('late failure');})).toThrow('late failure');
   expect(fs.readFileSync(s.dataFile,'utf8')).toBe(before);expect(s.state.projects.length).toBe(count);expect(s.state.chat.some(x=>x.content==='Should not persist')).toBe(false);
  }finally{cleanup(dir);}
 });
 it('never overwrites the last good backup with corrupt bytes; missing primary recovers',()=>{
  const {dir,store:s}=fixture();try{
   const p=s.state.projects[0];s.commitProject({...p,name:'Good save 1'});s.commitProject({...s.getProject(p.id)!,name:'Good save 2'});
   const goodBackup=fs.readFileSync(s.backupFile,'utf8');
   fs.writeFileSync(s.dataFile,'{ damaged');
   const restored=new Store(dir,{dataDir:s.dataDir});
   expect(restored.getProject(p.id)?.name).toBe('Good save 1');expect(fs.readFileSync(s.backupFile,'utf8')).toBe(goodBackup);
   expect(fs.readdirSync(s.dataDir).some(x=>x.includes('.corrupt-'))).toBe(true);
   fs.unlinkSync(s.dataFile);expect(new Store(dir,{dataDir:s.dataDir}).getProject(p.id)?.name).toBe('Good save 1');
  }finally{cleanup(dir);}
 });
 it('preserves the exact unreadable binary bytes of a damaged primary',()=>{
  const {dir,store:s}=fixture();try {
   const p=s.state.projects[0];s.commitProject({...p,name:'checkpoint'});
   const broken=Buffer.from([0xff,0xfe,0x00,0x80,0x7b]);fs.writeFileSync(s.dataFile,broken);
   new Store(dir,{dataDir:s.dataDir});
   const files=fs.readdirSync(s.dataDir).filter(f=>f.includes('.corrupt-'));
   expect(files.some(f=>fs.readFileSync(path.join(s.dataDir,f)).equals(broken))).toBe(true);
  }finally{cleanup(dir);}
 });
 it('fails closed on malformed primary and backup and preserves bytes instead of seeding a fake empty workspace',()=>{
  const {dir,store:s}=fixture();try{
   fs.writeFileSync(s.dataFile,'{}');fs.writeFileSync(s.backupFile,'{ bad');expect(()=>new Store(dir,{dataDir:s.dataDir})).toThrow(/no empty workspace was created/);
   expect(fs.readFileSync(s.dataFile,'utf8')).toBe('{}');expect(fs.readFileSync(s.backupFile,'utf8')).toBe('{ bad');
   fs.writeFileSync(s.dataFile,JSON.stringify({...s.state,schemaVersion:99}));const future=fs.readFileSync(s.dataFile,'utf8');
   expect(()=>new Store(dir,{dataDir:s.dataDir})).toThrow(/Unsupported workspace schema/);expect(fs.readFileSync(s.dataFile,'utf8')).toBe(future);
  }finally{cleanup(dir);}
 });
 it('server ownership is per data location, not per port, and same-process owner release enables a new instance',()=>{
  const dir=tmp();try{
   const unlock=acquireWorkspaceLock(dir);
   expect(()=>acquireWorkspaceLock(dir)).toThrow(/already open/);unlock();
   const next=acquireWorkspaceLock(dir);expect(fs.existsSync(path.join(dir,'server-owner.lock'))).toBe(true);next();expect(fs.existsSync(path.join(dir,'server-owner.lock'))).toBe(false);
  }finally{cleanup(dir);}
 });
});

describe('R8 provider boundaries and staged work',()=>{
 it('validates parsed origin, never sends a named provider secret to the other host and does not silently fall back',async()=>{
  expect(()=>providerOrigin('http://localhost.attacker.invalid/v1')).toThrow();expect(()=>providerOrigin('https://secret@api.deepseek.com')).toThrow();expect(()=>providerOrigin('https://api.openai.com/v1?key=foo')).toThrow();
  const reset=isolatedEnv();const {dir,store:s}=fixture();
  let hits=0;const server=mock((_b,_req,res)=>{hits++;json(res,reply('OK'));});const base=await bind(server);
  try{
   process.env.DEEPSEEK_API_KEY='named-provider-demo-not-a-real-key';
   s.setProvider({baseUrl:base,provider:'openai-compatible',model:'fake',enabled:true});
   expect(providerStatus(s.state.provider).hasKey).toBe(false);expect(providerStatus(s.state.provider).configurationBlocked).toBe(true);
   const p=s.state.projects[0];const r=await handleChatMessage(s,p.id,'Rename this project');
   expect(r.changed).toBe(false);expect(r.mode).toBe('provider');expect(hits).toBe(0);expect(r.assistantMessage.content).toMatch(/No request or local fallback/);
   process.env.BUILDWORKS_API_KEY='explicit-local-fake';expect((await testProviderConnection(s.state.provider)).ok).toBe(true);expect(hits).toBe(1);
  }finally{reset();await close(server);cleanup(dir);}
 });
 it('redacts an arbitrary key echoed by the provider, and refuses redirects before the other endpoint',async()=>{
  const reset=isolatedEnv();const {dir,store:s}=fixture();let bHits=0;
  const b=mock((_j,_q,r)=>{bHits++;json(r,reply('OK'));});const second=await bind(b);
  const secret='secret-exact-non-sk-test-only';let step=0;
  const a=mock((_j,_q,r)=>{step++;if(step===1){r.writeHead(403);r.end(JSON.stringify({error:{message:'Bad credential '+secret}}));}else{r.writeHead(307,{Location:second+'/v1/chat/completions'});r.end();}});const first=await bind(a);
  try{
   process.env.BUILDWORKS_API_KEY=secret;s.setProvider({provider:'openai-compatible',baseUrl:first,model:'fake'});
   const bad=await testProviderConnection(s.state.provider);expect(bad.ok).toBe(false);expect(bad.message).not.toContain(secret);expect(bad.message).toContain('[REDACTED]');
   expect((await testProviderConnection(s.state.provider)).ok).toBe(false);expect(bHits).toBe(0);
  }finally{reset();await close(a);await close(b);cleanup(dir);}
 });
 it('valid scoped project state is returned for a long real project and tool failure cannot partially commit',async()=>{
  const reset=isolatedEnv();const {dir,store:s}=fixture();const p0=createEmptyProject({name:'Provider integrity test'});
  const p=s.addNewProject({...p0,description:'A'.repeat(50000),shed:{...p0.shed,noRips:true}});
  let step=0, parsed=false;
  const server=mock((body,_req,res)=>{
   step++;
   if(step===1)json(res,call('get_project_state',{},'read'));
   else if(step===2){const last=body.messages.at(-1);parsed=!!JSON.parse(last.content).digest;json(res,call('apply_operations',{operations:[{op:'setNotes',notes:'staged note'}]},'first'));}
   else if(step===3)json(res,call('apply_operations',{operations:[{op:'setConstraintByKey',key:'noRips',value:false}]},'unsafe'));
   else json(res,reply('Done'));
  });const base=await bind(server);
  try{
   process.env.BUILDWORKS_API_KEY='synthetic-long-design-token';s.setProvider({provider:'openai-compatible',baseUrl:base,model:'fake'});
   const r=await handleChatMessage(s,p.id,'Describe this, preserve my hard constraints.');
   expect(parsed).toBe(true);expect(step).toBe(4);expect(r.changed).toBe(false);expect(r.assistantMessage.error).toBe(true);
   expect(s.getProject(p.id)?.revisionNumber).toBe(p.revisionNumber);expect(s.getProject(p.id)?.shed.noRips).toBe(true);expect(s.getProject(p.id)?.notes).not.toContain('staged note');
   expect(await handleChatMessage(s,'not-a-project','Change dimensions',{forceLocal:true}).catch(e=>e.message)).toMatch(/No other project was edited/);
  }finally{reset();await close(server);cleanup(dir);}
 });
});

describe('R8 actual HTTP paths and export integrity',()=>{
 it('rejects DNS-rebinding Host, stale/cross-project tick imports, malformed tick values and duplicate inventory deduction',async()=>{
  const {dir,store:s}=fixture();const app=createApp(s);const server=http.createServer(app);const base=await bind(server);
  try{
   const wrong=await new Promise<number|undefined>((resolve,reject)=>{const req=http.get(base+'/api/state',{headers:{Host:'attacker.invalid'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);});expect(wrong).toBe(403);
   const p=s.state.projects.find(p=>p.blueprintId==='workbench.modular')!;
   const a=analyzeProject(p,s.state.inventory,s.state.catalog);
   const requested=a.inventory.purchases[0].requestedKey;
   const envelope={format:'buildworks-shopping-ticks',projectId:p.id,revisionNumber:p.revisionNumber,fingerprint:shoppingFingerprint(p,a),ticks:{[requested]:{packed:true}}};
   const route='/api/projects/'+p.id+'/shopping/reconcile';
   const cross=await request(base,route,{...envelope,projectId:'other'});expect(cross.status).toBe(409);
   const malformed=await request(base,route,{...envelope,ticks:{[requested]:{packed:'false'}}});expect(malformed.status).toBe(400);
   const r=await request(base,route,envelope);expect(r.status).toBe(200);
   const success=await r.json() as any;expect(success.project.progress.shopping[requested].packed).toBe(true);
   const same=await (await request(base,route,envelope)).json() as any;expect(same.duplicate).toBe(true);
   const changed=await request(base,route,{...envelope,ticks:{[requested]:{packed:false}}});expect(changed.status).toBe(409);
   expect(s.getProject(p.id)?.revisionNumber).toBe(p.revisionNumber+1);
   const q=s.getProject(p.id)!;const aq=analyzeProject(q,s.state.inventory,s.state.catalog);
   const deductRoute='/api/projects/'+p.id+'/apply-inventory';
   expect((await request(base,deductRoute,{})).status).toBe(409);
   const args={expectedRevision:q.revisionNumber,expectedInputFingerprint:aq.inputFingerprint};
   const deducted=await request(base,deductRoute,args);expect(deducted.status).toBe(200);
   const data=await deducted.json() as any;expect(data.receipt.rows.length).toBeGreaterThan(0);
   const qty=s.state.inventory.map(x=>x.qty);
   const duplicate=await (await request(base,deductRoute,args)).json() as any;expect(duplicate.duplicate).toBe(true);expect(s.state.inventory.map(x=>x.qty)).toEqual(qty);
   const post=analyzeProject(q,s.state.inventory,s.state.catalog);
   expect((await request(base,deductRoute,{expectedRevision:q.revisionNumber,expectedInputFingerprint:post.inputFingerprint})).status).toBe(409);
  }finally{await close(server);cleanup(dir);}
 });
 it('explicit what-if chat registers an actual preview, leaves committed revision untouched, and commits only by token',async()=>{
  const reset=isolatedEnv();const {dir,store:s}=fixture();const server=http.createServer(createApp(s));const base=await bind(server);
  try{
   const p=s.state.projects.find(p=>p.blueprintId==='workbench.modular')!;
   const route='/api/projects/'+p.id;
   const before=p.revisionNumber;
   const r=await request(base,route+'/chat',{message:'Preview make it one foot wider'});
   expect(r.status).toBe(200);const body=await r.json() as any;
   expect(body.changed).toBe(false);expect(body.preview.token).toMatch(/^pv_/);expect(s.getProject(p.id)?.revisionNumber).toBe(before);
   expect(body.preview.changes.length).toBeGreaterThan(0);expect(body.preview.baseRevision).toBe(before);
   const token=body.preview.token;
   const commit=await request(base,route+'/preview/'+token+'/commit',{});expect(commit.status).toBe(200);expect(s.getProject(p.id)?.revisionNumber).toBe(before+1);
   expect((await request(base,route+'/preview/'+token+'/commit',{})).status).not.toBe(200);
  }finally{reset();await close(server);cleanup(dir);}
 });
 it('deduplicates an identical chat intent across reopen even if response was lost, and refuses ID reuse for another message',async()=>{
  const reset=isolatedEnv();const {dir,store:s}=fixture();let server=http.createServer(createApp(s));let base=await bind(server);
  try{
   const p=s.state.projects.find(p=>p.blueprintId==='workbench.modular')!, route='/api/projects/'+p.id+'/chat';
   const original=analyzeProject(p,s.state.inventory,s.state.catalog);
   const intent={message:'Make it one foot wider',requestId:'synthetic-intent-1A2B3C4D',expectedRevision:p.revisionNumber,expectedInputFingerprint:original.inputFingerprint};
   const first=await request(base,route,intent);expect(first.status).toBe(200);const done=await first.json() as any;expect(done.changed).toBe(true);
   const exact=s.getProject(p.id)!.revisionNumber;
   await close(server); const reopened=new Store(dir,{dataDir:s.dataDir}); server=http.createServer(createApp(reopened));base=await bind(server);
   const r=await request(base,route,intent);expect(r.status).toBe(200);const replay=await r.json() as any;
   expect(replay.duplicate).toBe(true);expect(replay.changed).toBe(false);expect(reopened.getProject(p.id)?.revisionNumber).toBe(exact);
   const other=await request(base,route,{...intent,message:'Make it two feet wider'});expect(other.status).toBe(409);expect(reopened.getProject(p.id)?.revisionNumber).toBe(exact);
  }finally{reset();await close(server);cleanup(dir);}
 });
 it('rejects duplicate/malformed catalogue import without writing the first valid row',async()=>{
  const {dir,store:s}=fixture();const server=http.createServer(createApp(s));const base=await bind(server);
  try{
   const n=s.state.catalog.length;
   const r=await request(base,'/api/catalog/import',{items:[{itemKey:'valid-new-item',kind:'item',name:'Synthetic item',price:1,packQty:1},{itemKey:'valid-new-item',kind:'item',name:'Duplicate'}]});
   expect(r.status).toBe(400);expect(s.state.catalog.length).toBe(n);expect(s.state.catalog.some(x=>x.itemKey==='valid-new-item')).toBe(false);
  }finally{await close(server);cleanup(dir);}
 });
 it('makes distinct complete same-second exports and refuses unsafe folder names',async()=>{
  const {dir,store:s}=fixture();try{
   const p=s.state.projects[0],a=analyzeProject(p,s.state.inventory,s.state.catalog);const out=path.join(dir,'exports');
   const first=await createExportBundle(p,a,out,{folderName:'draft'});
   const next=await createExportBundle(p,a,out,{folderName:'draft'});
   expect(first.folder).not.toBe(next.folder);for(const e of [first,next]){expect(fs.existsSync(path.join(out,e.zip))).toBe(true);expect(fs.existsSync(path.join(e.path,'fabrication-manifest.json'))).toBe(true);}
   await expect(createExportBundle(p,a,out,{folderName:'../unsafe'})).rejects.toThrow(/Invalid export folder/);
   expect(fs.readdirSync(out).some(x=>x.startsWith('.staging-'))).toBe(false);
  }finally{cleanup(dir);}
 });
 it('returns 400 for invalid inventory and provider input without changing state',async()=>{
  const {dir,store:s}=fixture();const server=http.createServer(createApp(s));const base=await bind(server);
  try{
   const inventoryBefore=JSON.stringify(s.state.inventory);
   const duplicate=await request(base,'/api/inventory',{inventory:[...s.state.inventory,{...s.state.inventory[0]}]},'PUT');
   expect(duplicate.status).toBe(400);expect(JSON.stringify(s.state.inventory)).toBe(inventoryBefore);
   const providerBefore=JSON.stringify(s.state.provider);
   for(const baseUrl of ['http://localhost.attacker.invalid/v1','https://user:pass@api.deepseek.com','ftp://127.0.0.1/v1']){
    const bad=await request(base,'/api/provider',{baseUrl},'PUT');
    expect(bad.status).toBe(400);
   }
   const disabled=await request(base,'/api/provider',{enabled:'true'},'PUT');expect(disabled.status).toBe(400);
   expect(JSON.stringify(s.state.provider)).toBe(providerBefore);
  }finally{await close(server);cleanup(dir);}
 });
});

describe('R8 frozen checklist file durability',()=>{
 it('removes partially written checklist pairs after a late I/O failure and allows a safe distinct retry',async()=>{
  const {dir,store:s}=fixture(),server=http.createServer(createApp(s)),base=await bind(server);
  const p=s.state.projects[0],route='/api/projects/'+p.id+'/shopping/freeze',folder=path.join(s.dataDir,'shopping-revisions');
  try{
   const prior=await (await request(base,route,{})).json() as any;
   const preserved=fs.readFileSync(path.join(folder,prior.htmlFile));
   const priorFiles=fs.readdirSync(folder).sort();
   const realOpen=fs.openSync.bind(fs), realWrite=fs.writeFileSync.bind(fs);
   const descriptors=new Map<number,string>(); let injected=false;
   const opening=vi.spyOn(fs,'openSync').mockImplementation(((f:any,...args:any[])=>{
     const descriptor=(realOpen as any)(f,...args);
     if(typeof f==='string'&&f.startsWith(folder+path.sep))descriptors.set(descriptor,f);
     return descriptor;
   }) as typeof fs.openSync);
   const writing=vi.spyOn(fs,'writeFileSync').mockImplementation(((f:any,value:any,opts:any)=>{
     const current=typeof f==='number'?descriptors.get(f):String(f);
     if(current?.startsWith(folder+path.sep)&&current.includes('.html')&&!injected){
      injected=true;realWrite(f,'partial output',opts);throw Object.assign(new Error('Injected disk full after partial write'),{code:'ENOSPC'});
     }
     return realWrite(f,value,opts);
   }) as typeof fs.writeFileSync);
   try{const failed=await request(base,route,{});expect(failed.status).toBeGreaterThanOrEqual(400);expect(injected).toBe(true);}
   finally{writing.mockRestore();opening.mockRestore();}
   expect(fs.readdirSync(folder).sort()).toEqual(priorFiles);
   expect(fs.readFileSync(path.join(folder,prior.htmlFile))).toEqual(preserved);
   const retried=await (await request(base,route,{})).json() as any;
   expect(retried.base).not.toBe(prior.base);expect(fs.existsSync(path.join(folder,retried.jsonFile))).toBe(true);expect(fs.existsSync(path.join(folder,retried.htmlFile))).toBe(true);
  }finally{await close(server);cleanup(dir);}
 });
});
