import {it,expect} from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Store} from '../src/server/store';
import {handleChatMessage} from '../src/server/chat';
import {createEmptyProject} from '../src/engine/templates';
it('fake local provider tool succeeds then HTTP failure: staged edits never commit',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-r7-provider-'));
 const store=new Store(dir,{dataDir:path.join(dir,'data')});
 const p=store.addNewProject(createEmptyProject({name:'atomic provider trial'}),'test');
 let calls=0,advertised=false;const server=http.createServer((req,res)=>{
  let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{
   const j=JSON.parse(raw);calls++;
   if(calls===1){
    advertised=JSON.stringify(j.tools).includes('addComposedPrimitive')&&JSON.stringify(j.messages).includes('composed.assembly');
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{role:'assistant',content:null,tool_calls:[{id:'t',type:'function',function:{name:'apply_operations',arguments:JSON.stringify({operations:[{op:'setNotes',notes:'DO NOT COMMIT staged note'}]})}}]}}]}));
   }else{res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:{message:'simulated later failure'}}));}
  });
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const port=(server.address() as any).port;const old=process.env.BUILDWORKS_API_KEY;
 process.env.BUILDWORKS_API_KEY='synthetic-local-not-live';
 try{
  store.setProvider({enabled:true,provider:'openai-compatible',baseUrl:'http://127.0.0.1:'+port+'/v1',model:'synthetic'});
  const r=await handleChatMessage(store,p.id,'Staged synthetic edit');
  expect(calls).toBe(2);expect(advertised).toBe(true);expect(r.changed).toBe(false);expect(r.assistantMessage.error).toBe(true);expect(r.assistantMessage.content).toMatch(/NOT committed/);
  expect(store.getProject(p.id)?.revisionNumber).toBe(p.revisionNumber);expect(store.getProject(p.id)?.notes).not.toContain('DO NOT COMMIT');
 }finally{if(old===undefined)delete process.env.BUILDWORKS_API_KEY;else process.env.BUILDWORKS_API_KEY=old;await new Promise<void>(r=>server.close(()=>r()));}
});
