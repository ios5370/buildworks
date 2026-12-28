/**
 * External-agent qualification of real BuildWorks HTTP/preview/commit/revision routes.
 * Synthetic owner brief, not a hardcoded local-parser rule or product preset.
 * Run solely against a disposable Store with no provider credentials.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {Store} from '../src/server/store';
import {createApp} from '../src/server/index';
import {chromium} from 'playwright-core';
import type {Operation} from '../src/engine/operations';
const root=process.cwd(),evidence=path.resolve(process.env.BW_R7_EVIDENCE||'docs/round-7/evidence/journey');
fs.mkdirSync(evidence,{recursive:true});
if(!process.env.BUILDWORKS_DATA_DIR||!process.env.BUILDWORKS_EXPORTS_DIR)throw Error('Explicit isolated data and exports directories required');
const store=new Store(root);
const srv=createApp(store).listen(0,'127.0.0.1');await new Promise<void>((resolve,reject)=>{srv.once('listening',()=>resolve());srv.once('error',reject);});
const base='http://127.0.0.1:'+(srv.address() as {port:number}).port;
const transcript:any[]=[];
const write=(name:string,value:unknown)=>fs.writeFileSync(path.join(evidence,name),JSON.stringify(value,null,2));
const api=async (route:string,method='GET',body?:unknown,expected?:number)=>{
 const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const t=await r.text();let j;try{j=JSON.parse(t);}catch{j=t;}
 if(expected!==undefined)assert.equal(r.status,expected,JSON.stringify(j).slice(0,500));
 else if(!r.ok)throw Error(method+' '+route+' '+r.status+' '+JSON.stringify(j).slice(0,600));
 transcript.push({route,method,status:r.status,...(body===undefined?{}:{body}),summary:typeof j==='object'?{revision:j.project?.revisionNumber,changed:j.changed,count:j.analysis?.counts,error:j.error}:String(j).slice(0,100)});
 return j;
};
const create=async(name:string)=>{const r=await api('/api/projects','POST',{empty:true,name});assert.equal(r.project.design.nodes.length,0);return r;};
const op=async(current:any,ops:Operation[],label:string)=>api('/api/projects/'+current.project.id+'/operations','POST',{baseRevision:current.project.revisionNumber,operations:ops,label});
const preview=async(current:any,ops:Operation[],label:string)=>api('/api/projects/'+current.project.id+'/preview','POST',{baseRevision:current.project.revisionNumber,operations:ops,label});
const commit=async(current:any,pv:any)=>api('/api/projects/'+current.project.id+'/preview/'+pv.token+'/commit','POST',{});
const partMap=(a:any)=>Object.fromEntries(a.scene.parts.map((p:any)=>[p.id,p.stock]));
const topHeight=(a:any,node:string)=>Math.max(...a.scene.solids.filter((s:any)=>s.rootNodeId===node&&s.role==='top').map((s:any)=>s.center[1]+s.size[1]/2));
const brief='I need a rolling bench that fits six mismatched lidded tote boxes, with two folding wings, door-first drawers, a removable plain top insert, a fixed finished height of 38.5 inches, and a parked car and return wall. I own a small circular saw and drill. Minimize sheet cuts; do not silently relax the height or doorway clearance. Ask only consequential questions. All dimensions in this qualification are synthetic.';
let browser:any;
try{
 // Natural-language input through the actual web UI. Do not use secrets or fake provider calls.
 const status=await api('/api/provider/status');write('provider-status.json',{hasKey:status.hasKey,enabled:status.enabled,provider:status.provider,note:status.note});
 assert.equal(status.hasKey,false,'qualification store must not contact a hosted provider');
 let chat=await create('R7 conversation trial — empty');
 await api('/api/projects/'+chat.project.id+'/activate','POST',{});
 if(process.env.BUILDWORKS_CHROME){
  browser=await chromium.launch({executablePath:process.env.BUILDWORKS_CHROME,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base,{waitUntil:'networkidle',timeout:60000});
  await page.getByRole('button',{name:/Conversation/}).first().click();await page.locator('.conv-input textarea').fill(brief);await page.locator('.conv-input button').click();
  await page.locator('.conv-bubble.assistant:not(.pending)').last().waitFor({timeout:60000});
  write('conversation-ui.json',{prompt:brief,response:await page.locator('.conv-bubble.assistant:not(.pending)').last().innerText(),pageErrors:errors});
  await page.screenshot({path:path.join(evidence,'01-conversation-local-mode.png')});await page.close();
 }else{
  const reply=await api('/api/projects/'+chat.project.id+'/chat','POST',{message:brief});
  write('conversation-http.json',{prompt:brief,mode:reply.mode,response:reply.assistantMessage?.content,changed:reply.changed});
 }
 // External agent constructs the supplied synthetic brief as actual typed operations,
 // from an independent empty project (not a whole-prompt template).
 let bench=await create('R7 rolling bench — two fold-down wings · planning hold');
 bench=await op(bench,[
  {op:'setSpace',patch:{width:320,depth:320,height:120,label:'Synthetic garage with parked vehicle and return'}},
  {op:'setTools',owned:['circular-saw','drill-driver','tape-measure','square','sawhorses']},
  {op:'addComponent',type:'composed.assembly',name:'Rolling bench with two fold-down leaves',placement:{x:160,y:0,z:260,rotY:0}}
 ],'Start from empty and record garage/tool constraints');
 const node=bench.project.design.nodes[0].id;
 const original=JSON.parse(fs.readFileSync('docs/round-6/examples/novel-bench-primitives-ops.json','utf8')).map((x:any)=>x.primitive);
 const add=(primitive:any):Operation=>({op:'addComposedPrimitive',nodeId:node,primitive});
 const prims:any[]=original.flatMap((raw:any)=>{
  const p=structuredClone(raw);
  if(p.id==='saw-insert'){p.name='Removable plain insert (no saw conversion)';p.group='plain-insert';p.motion.name='Lift out plain insert';p.motion.note='No saw mounting, blade, electrical or guarding changes proposed.';p.notes=p.motion.note;}
  if(p.id==='wing'){
   p.name='Left fold-down leaf';p.centerIn=[-60.5,38.125,0];p.group='wing';p.motion={kind:'door',name:'Fold left wing down',pivotOffsetIn:[12,0,0],pivotAxisIn:[0,0,1],hingeSign:1,angleDeg:90,note:'Fixed-axis geometric screen; remove separate support stand before folding. Connection, stop and load not qualified.'};
   return [p,{...structuredClone(p),id:'wing-right',name:'Right fold-down leaf',group:'wing-right',centerIn:[60.5,38.125,0],motion:{...p.motion,name:'Fold right wing down',pivotOffsetIn:[-12,0,0],hingeSign:-1}}];
  }
  if(p.id==='wing-hinge')return [p,{...p,id:'wing-right-hinge',name:'Right wing hinge planning reference',group:'wing-right',mountPointIn:[50.5,38.1,-11],mountNote:'Verify exact compatible hinge, stops, mounting and support; no rated load.'}];
  if(/^tote-\d+$/.test(p.id)){
   const [w,h,d]=p.sizeIn,[x,y,z]=p.centerIn;const group=p.id;p.group=group;p.sizeIn=[w-.5,h-.75,d-.5];p.centerIn=[x,y-.375,z+.25];p.weightLb=2.2;
   return [p,{id:group+'-lip',name:'Lid lip '+group.slice(-1),kind:'reference',role:'lid',group,sizeIn:[w,.75,d],centerIn:[x,y+h/2-.375,z],weightLb:.55,color:'#65788a'},
    {id:group+'-grip',name:'Handle projection '+group.slice(-1),kind:'reference',role:'decor',group,sizeIn:[2,.5,.5],centerIn:[x,y,z-d/2+.25],weightLb:.1,color:'#344353'}];
  }
  if(/^caster-\d+$/.test(p.id)){p.weightLb=1.8;p.notes='Synthetic 4×5×4 full swivel/plate bounding envelope. Brake pedal, exact mounting and rated capacity unresolved.';}
  return [p];
 });
 // Exact manufacturer identities from catalog require separately selected accessories;
 // no compatibility or capacity approval is claimed. If unavailable, held by analysis.
 const catalogState=await api('/api/state');
 const cat=catalogState.catalog??catalogState.state?.catalog??[];
 const keys=new Set(cat.map((x:any)=>x.itemKey));
 for(const [id,group,key,qty] of [['hinge-plate','door','blum-clip-plate-173h7100',4],['runner-lock-l','drawer','blum-tandem-lock-left',1],['runner-lock-r','drawer','blum-tandem-lock-right',1]] as const)if(keys.has(key))prims.push({id,name:'Documented component identity '+key,kind:'bought',itemKey:key,qty,group,installOrder:28,notes:'Identity only; exact drilling, screws, load and substrate stay unverified.'});
 const pv=await preview(bench,prims.map(add),'Agent proposal: measured-tote bench with two actual fold axes');
 write('bench-preview-summary.json',{counts:pv.analysis.counts,issues:pv.analysis.issues,readiness:pv.analysis.readiness,diff:pv.diff,committed:pv.committed});
 assert.equal(pv.committed,false);bench=await commit(bench,pv);assert.equal(bench.project.design.nodes[0].params.primitives.length,prims.length);
 // Independent removable stand(s) are real board stock; not silently deleted when moving.
 bench=await op(bench,[
  {op:'addComponent',type:'composed.assembly',name:'Left independent support stand (carry separately)',placement:{x:95,y:0,z:260,rotY:0}},
  {op:'addComponent',type:'composed.assembly',name:'Right independent support stand (carry separately)',placement:{x:225,y:0,z:260,rotY:0}},
  {op:'addExistingObject',object:{name:'Parked car (synthetic measured envelope)',category:'Vehicle',width:70,depth:180,height:60,x:280,z:150,y:0,rotY:0,clearance:{front:0,back:0,left:0,right:0,top:0}}},
  {op:'addExistingObject',object:{name:'Return wall (synthetic physical envelope)',category:'wall',width:4,depth:36,height:72,x:69,z:260,y:0,rotY:0,clearance:{front:0,back:0,left:0,right:0,top:0}}}
 ],'Add actual modeled supports and existing obstructions');
 const supportIds=bench.project.design.nodes.slice(1).map((n:any)=>n.id);
 const supports=supportIds.flatMap((nodeId:string)=>[...[-7,7].map((z,i):Operation=>({op:'addComposedPrimitive',nodeId,primitive:{id:'leg-'+i,name:'Independent stand leg',kind:'board',material:'lumber',nominal:'2x4',lengthAxis:'y',lengthIn:37.75,centerIn:[0,18.875,z],role:'frame',notes:'Stand geometry only; bracing, load rating and attachment require responsible design.'}})),
  ...[8,34.5].map((y,i):Operation=>({op:'addComposedPrimitive',nodeId,primitive:{id:'rail-'+i,name:'Stand cross rail',kind:'board',material:'lumber',nominal:'2x4',lengthAxis:'z',lengthIn:10.5,centerIn:[0,y,0],role:'frame',notes:'Flush rail between actual leg faces; connection and lateral bracing not approved.'}}))]);
 bench=await op(bench,supports,'Model two actual standalone support parts each side');
 const moons=bench.analysis.scene.motions.filter((m:any)=>m.rootNodeId===node);
 const wingIds=moons.filter((m:any)=>m.name.startsWith('Fold ')).map((m:any)=>m.id);
 const drawer=moons.find((m:any)=>m.name.startsWith('Pull out drawer 1'));
 const door=moons.find((m:any)=>m.name.startsWith('Open hinged'));
 assert.equal(wingIds.length,2);
 const contacts=[[-45,-10.25],[-45,10.25],[45,-10.25],[45,10.25]],parked=[...contacts,[-65,-7],[-65,7],[65,-7],[65,7]];
 bench=await op(bench,[
  {op:'addConstraint',constraint:{kind:'hard',key:'workingHeightIn',label:'Finished top fixed',source:'system',value:38.5,unit:'in'}},
  {op:'addConstraint',constraint:{kind:'hard',key:'floorSlopePct',label:'Synthetic measured X slope',source:'system',value:1.25,unit:'%'}},
  {op:'addConstraint',constraint:{kind:'hard',key:'floorSlopeZPct',label:'Synthetic measured Z slope',source:'system',value:-.6,unit:'%'}},
  {op:'addConstraint',constraint:{kind:'hard',key:'drillAccessProfiles',label:'Two measured synthetic equal-reach driver envelopes',source:'system',value:[{name:'compact driver',reachIn:2.5,bodyLengthIn:3,bodyWidthIn:3,bodyHeightIn:3.5,bitDiameterIn:.25,chuckDiameterIn:1,chuckLengthIn:1,batteryPresent:false,handSizeIn:[.8,1,1],handOffsetIn:[2,0,1],bothHandsRequired:false,withdrawalIn:1},{name:'large driver',reachIn:2.5,bodyLengthIn:7.5,bodyWidthIn:4,bodyHeightIn:5.5,bitDiameterIn:.25,chuckDiameterIn:1.4,chuckLengthIn:1.5,batteryPresent:true,batterySizeIn:[3,2,3],batteryOffsetIn:[0,-3,4],handSizeIn:[1,1.2,1.5],handOffsetIn:[2.5,0,3],bothHandsRequired:false,withdrawalIn:1}]}},
  {op:'addConstraint',constraint:{kind:'hard',key:'levelingRangeIn',label:'Planning reference - verify actual feet',source:'system',value:1.5,unit:'in'}},
  {op:'addConstraint',constraint:{kind:'preference',key:'minimizeSheetCuts',label:'Prefer fewest sheet cuts and no rips',source:'system',value:true}},
  {op:'addConstraint',constraint:{kind:'hard',key:'supportStabilityCases',label:'Synthetic static support/load screens',source:'system',value:[
   {nodeId:node,label:'Parked leveled, separately supported leaves',supportPointsIn:parked,floorSlopePct:[0,0],payloads:[{label:'synthetic load',weightLb:20,pointIn:[60,39,0]}],minimumMarginIn:1},
   {nodeId:node,label:'Rolled on sloping floor, no payload',supportPointsIn:contacts,floorSlopePct:[1.25,-.6],payloads:[],poses:wingIds.map((motionId:string)=>({motionId,t:1})),minimumMarginIn:1},
   {nodeId:node,label:'Adverse loaded extension without stands — held',supportPointsIn:contacts,floorSlopePct:[1.25,-.6],payloads:[{label:'synthetic adverse load',weightLb:300,pointIn:[100,39,0]}],minimumMarginIn:1}
  ]}},
  {op:'addConstraint',constraint:{kind:'hard',key:'transportOpeningCases',label:'Synthetic measured opening, separately carried stands',source:'system',value:[
   {nodeId:node,label:'Leaves extended, before folding',widthIn:104,heightIn:80,clearanceIn:.5,openingYawDeg:0,poses:[]},
   {nodeId:node,label:'Leaves folded, stands carried separately',widthIn:104,heightIn:80,clearanceIn:.5,openingYawDeg:0,poses:wingIds.map((motionId:string)=>({motionId,t:1}))}
  ]}},
  {op:'addUnknown',unknown:{key:'wing-support-connection',label:'Supports/hinge/caster safety not engineered',whyItMatters:'Support bracing, caster ratings, brake reach, dynamic loads and secure wing stop must be verified for the actual installation; no saw conversion proposed.',resolution:'Confirm actual parts and loads with qualified guidance before buying/cutting.'}}
 ],'Explicit hard height and transport screen; separate preferences and unresolved engineering');
 assert.equal(topHeight(bench.analysis,node),38.5);
 write('bench-before-thickness.json',{counts:bench.analysis.counts,topHeight:topHeight(bench.analysis,node),parts:partMap(bench.analysis),issues:bench.analysis.issues,readiness:bench.analysis.readiness});
 // Actual listing with measured-category mismatch. Select a NEW actual-thickness key;
 // do not substitute a nominal 1/2 inch part silently.
 await api('/api/catalog/import','POST',{items:JSON.parse(fs.readFileSync('docs/round-7/examples/catalog-observations.json','utf8'))});
 const thickness=.472,delta=.75-thickness;
 const edits:Operation[]=[];
 for(const p of prims){
  if(p.id.startsWith('top-')||p.id==='saw-insert'||p.id==='wing'||p.id==='wing-right')edits.push({op:'updateComposedPrimitive',nodeId:node,primitiveId:p.id,patch:{name:p.name.replace(/\(3\/4 plywood\)/g,'').trim()+' · 0.472 in panel',thicknessIn:thickness,centerIn:[p.centerIn[0],38.5-thickness/2,p.centerIn[2]]}});
  if(/^leg-\d+$/.test(p.id))edits.push({op:'updateComposedPrimitive',nodeId:node,primitiveId:p.id,patch:{lengthIn:p.lengthIn+delta,centerIn:[p.centerIn[0],p.centerIn[1]+delta/2,p.centerIn[2]]}});
  if(p.id==='divider')edits.push({op:'updateComposedPrimitive',nodeId:node,primitiveId:p.id,patch:{lengthIn:p.lengthIn+delta,centerIn:[p.centerIn[0],p.centerIn[1]+delta/2,p.centerIn[2]]}});
 }
 for(const n of supportIds)for(let i=0;i<2;i++)edits.push({op:'updateComposedPrimitive',nodeId:n,primitiveId:'leg-'+i,patch:{lengthIn:37.75+delta,centerIn:[0,(37.75+delta)/2,i===0?-7:7]}});
 const revised=await preview(bench,edits,'Compare actual 0.472 inch listed panel; maintain 38.5 finished top');
 assert.ok(Math.abs(topHeight(revised.analysis,node)-38.5)<1e-7);
 const before=partMap(bench.analysis),after=partMap(revised.analysis);const changed=Object.keys(after).filter(k=>JSON.stringify(before[k])!==JSON.stringify(after[k]));
 assert.ok(changed.length>0);write('bench-thickness-diff.json',{topBefore:topHeight(bench.analysis,node),topAfter:topHeight(revised.analysis,node),changed:changed.map(k=>({id:k,before:before[k],after:after[k]})),diff:revised.diff,issues:revised.analysis.issues});
 bench=await commit(bench,revised);
 const newRev=bench.project.revisionNumber;
 const undo=await api('/api/projects/'+bench.project.id+'/undo','POST',{});assert.ok(undo.project.revisionNumber!==newRev);assert.equal(topHeight(undo.analysis,node),38.5);
 bench=await api('/api/projects/'+bench.project.id+'/redo','POST',{});assert.ok(Math.abs(topHeight(bench.analysis,node)-38.5)<1e-7);
 // Model stands moved out of the sweep for transport, not hidden/deleted; keep useful work pose as separate revision.
 const parkedCase=bench.project.constraints.find((c:any)=>c.key==='supportStabilityCases');
 const transportOps:Operation[]=[...supportIds.map((nodeId:string,i:number):Operation=>({op:'setNodePlacement',nodeId,patch:{x:85+i*20,z:170}})),
  {op:'updateConstraint',id:parkedCase.id,patch:{value:parkedCase.value.filter((c:any)=>!c.label.startsWith('Parked'))}},
  {op:'addUnknown',unknown:{key:'stand-parked-state',label:'Detached stands stored separately',whyItMatters:'This revision is the transport-position layout. Do not load either deployed leaf until independently designed support stands are restored; the parked support scenario is in the prior revision.',resolution:'Reopen parked revision only for support placement planning; validate bracing and connections.'}}
 ];
 const transport=await preview(bench,transportOps,'Separate stands physically removed from wing sweep');
 write('transport-stand-removal-preview.json',{counts:transport.analysis.counts,issues:transport.analysis.issues,diff:transport.diff});
 bench=await commit(bench,transport);
 const audit=await api('/api/projects/'+bench.project.id+'/audit');write('bench-audit.json',audit);
 const freeze=await api('/api/projects/'+bench.project.id+'/shopping/freeze','POST',{});write('bench-frozen-shopping.json',freeze);assert.equal(freeze.canReleaseShopping,false);
 const exportResult=await api('/api/projects/'+bench.project.id+'/export','POST',{});write('bench-export-result.json',exportResult);
 // A different geometry, not a parser/template special case. Real typed primitives; the
 // stair envelope is explicitly conservative boxes rather than invented code-compliant framing.
 let stairs=await create('R7 under-stair storage — stepped measured envelope');
 stairs=await op(stairs,[{op:'setSpace',patch:{width:160,depth:120,height:110,label:'Synthetic under-stair alcove'}},{op:'setTools',owned:['circular-saw','drill-driver','tape-measure','square']},{op:'addComponent',type:'composed.assembly',name:'Variable-height storage and removable access panel',placement:{x:75,y:0,z:72,rotY:0}}],'Empty under-stair variant');
 const sn=stairs.project.design.nodes[0].id;
 const board=(id:string,lengthIn:number,centerIn:number[],axis='y')=>({id,name:id,kind:'board',nominal:'2x4',material:'lumber',lengthIn,lengthAxis:axis,centerIn,role:'frame'});
 const panel=(id:string,lengthIn:number,widthIn:number,centerIn:number[],extra={})=>({id,name:id,kind:'panel',material:'plywood',lengthIn,widthIn,thicknessIn:.75,centerIn,role:'shelf',...extra});
 const sp:any[]=[
  board('low-upright-left',22,[-29,11,0]),board('low-upright-right',22,[-11,11,0]),board('middle-upright',38,[11,19,0]),board('tall-upright',52,[29,26,0]),
  panel('low-shelf',18,18,[-20,22.375,0]),panel('mid-shelf',18,18,[20,38.375,0]),
  {id:'small-bin',name:'Small measured bin',kind:'reference',role:'bin',sizeIn:[14,9,12],centerIn:[-20,5,0],motion:{kind:'container',direction:[0,0,-1],travelIn:16}},
  {id:'large-bin',name:'Large measured bin',kind:'reference',role:'bin',sizeIn:[16,14,15],centerIn:[20,8,0],motion:{kind:'container',direction:[0,0,-1],travelIn:20}},
  panel('access-panel',18,18,[0,22,-10],{sizeIn:[18,18,.75],lengthAxis:'x',thicknessAxis:'z',group:'service-panel',role:'panel',motion:{kind:'container',name:'Withdraw removable service panel',direction:[0,0,-1],travelIn:16,note:'No wiring, panel placement or electrical working-clearance approval.'}}),
  panel('return-wall-door',18,28,[20,24,-10],{sizeIn:[18,28,.75],lengthAxis:'x',thicknessAxis:'z',role:'door',group:'door',motion:{kind:'door',name:'Open access door past return wall',pivotOffsetIn:[9,0,0],angleDeg:100,hingeSign:-1}}),
  {id:'door-hinge',name:'Planning hinge',kind:'bought',itemKey:'utility-hinge-pair',qty:1,group:'door',notes:'Product identity and exact fasteners unverified.'}
 ];
 const stOps:Operation[]=[
 ...sp.map(primitive=>({op:'addComposedPrimitive' as const,nodeId:sn,primitive})),
 {op:'addExistingObject',object:{name:'Stair underside low segment (conservative synthetic box)',category:'obstruction',width:20,depth:24,height:80,x:55,z:72,y:24,rotY:0,clearance:{front:0,back:0,left:0,right:0,top:0}}},
 {op:'addExistingObject',object:{name:'Stair underside high segment (conservative synthetic box)',category:'obstruction',width:22,depth:24,height:50,x:95,z:72,y:55,rotY:0,clearance:{front:0,back:0,left:0,right:0,top:0}}},
 {op:'addExistingObject',object:{name:'Return wall',category:'wall',width:4,depth:18,height:80,x:118,z:60,y:0,rotY:0,clearance:{front:0,back:0,left:0,right:0,top:0}}},
 {op:'addExistingObject',object:{name:'Electrical service box reference — access not approved',category:'utility',width:12,depth:4,height:15,x:75,z:76,y:15,rotY:0,clearance:{front:30,back:0,left:0,right:0,top:0}}},
 {op:'addUnknown',unknown:{key:'stairs-utility-clearance',label:'Stair structure and electrical working clearance unverified',whyItMatters:'Step boxes are measured envelope approximations, not actual stair structure. Do not obstruct service access or modify electrical installation.',resolution:'Verify actual geometry and required code/qualified electrical access.'}}
 ];
 const sv=await preview(stairs,stOps,'External agent under-stair variant');stairs=await commit(stairs,sv);
 write('under-stair-analysis.json',{counts:stairs.analysis.counts,issues:stairs.analysis.issues,readiness:stairs.analysis.readiness,parts:partMap(stairs.analysis)});
 // Resolve the actual shelf overlap and keep the electrical-service working
 // zone clear by physically parking the removable panel away from access.
 const sc=await preview(stairs,[
  {op:'updateComposedPrimitive',nodeId:sn,primitiveId:'mid-shelf',patch:{lengthIn:16.5}},
  {op:'updateComposedPrimitive',nodeId:sn,primitiveId:'access-panel',patch:{centerIn:[-33,22,-22],notes:'Removed from service opening; parked separate panel. Do not obstruct required access.'}}
 ],'Correct interfering shelf and park removable panel outside service zone');
 write('under-stair-correction.json',{counts:sc.analysis.counts,issues:sc.analysis.issues,diff:sc.diff});
 stairs=await commit(stairs,sc);
 // Held-back targeted edit: change one shelf width while all unrelated cuts remain intact.
 const st2=await preview(stairs,[{op:'updateComposedPrimitive',nodeId:sn,primitiveId:'mid-shelf',patch:{widthIn:16}}],'Held-back follow-up: narrower middle shelf');
 const x=partMap(stairs.analysis),y=partMap(st2.analysis);const diff=Object.keys(y).filter(k=>JSON.stringify(x[k])!==JSON.stringify(y[k]));assert.equal(diff.length,1);write('under-stair-dependent-change.json',{changed:diff,diff:st2.diff});
 stairs=await commit(stairs,st2);write('under-stair-export-result.json',await api('/api/projects/'+stairs.project.id+'/export','POST',{}));
 // Return to useful new bench design and capture actual display layouts.
 await api('/api/projects/'+bench.project.id+'/activate','POST',{});
 if(browser){
  for(const [label,width,height] of [['laptop',1366,768],['125pct-equivalent',1093,614],['phone',390,844]] as const){
   const page=await browser.newPage({viewport:{width,height},isMobile:label==='phone',hasTouch:label==='phone'});
   const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base,{waitUntil:'networkidle',timeout:60000});await page.locator('.viewport3d-canvas canvas').waitFor({timeout:30000});await page.screenshot({path:path.join(evidence,'02-bench-'+label+'.png')});
   const metrics=await page.evaluate(()=>{const bar=document.querySelector('.topbar')?.getBoundingClientRect(),pills=document.querySelector('.status-pills')?.getBoundingClientRect(),mode=document.querySelector('.mode-bar')?.getBoundingClientRect();return {horizontalOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,headerContained:!!bar&&!!pills&&pills.bottom<=bar.bottom+1,nonOverlapping:!!bar&&!!mode&&bar.bottom<=mode.top+1,devicePixelRatio:window.devicePixelRatio,innerWidth:window.innerWidth};});
   write('viewport-'+label+'.json',{width,height,...metrics,errors});assert.equal(metrics.headerContained,true);assert.equal(metrics.nonOverlapping,true);
   if(label==='laptop'){
    const focus=page.getByRole('button',{name:'Focus',exact:true}).first();if(await focus.count()){await focus.click();await page.waitForTimeout(900);const clear=page.getByRole('checkbox',{name:'Clearances'});if(await clear.count())await clear.uncheck();await page.screenshot({path:path.join(evidence,'03-bench-focused.png')});}
    // Try actual browser keyboard zoom; report only the observed DPI/viewport change.
    await page.keyboard.press('Control++').catch(()=>{});await page.keyboard.press('Control++').catch(()=>{});await page.waitForTimeout(300);
    const observed=await page.evaluate(()=>({devicePixelRatio:window.devicePixelRatio,innerWidth:window.innerWidth,scale:visualViewport?.scale}));
    write('zoom-attempt.json',{baseline:metrics,observed,verified:observed.devicePixelRatio!==metrics.devicePixelRatio||observed.innerWidth!==metrics.innerWidth});
   }
   await page.close();
  }
 }
 write('summary.json',{benchId:bench.project.id,benchRev:bench.project.revisionNumber,stairsId:stairs.project.id,stairsRev:stairs.project.revisionNumber,benchCounts:bench.analysis.counts,stairsCounts:stairs.analysis.counts,mode:'actual external agent HTTP operations + key-free conversation, not live hosted provider',hold:'planning only; no manufacturer load/structural/code release'});
 // Prove the durable state backup can reopen in another private directory without modifying source.
 const backupDir=path.join(path.dirname(store.dataDir),'restore-probe-'+Date.now());fs.mkdirSync(backupDir,{recursive:true});fs.copyFileSync(store.dataFile,path.join(backupDir,'buildworks.json'));
 const restored=new Store(root,{dataDir:backupDir});assert.equal(restored.getProject(bench.project.id)?.revisionNumber,bench.project.revisionNumber);assert.equal(restored.getProject(stairs.project.id)?.revisionNumber,stairs.project.revisionNumber);write('restore-proof.json',{projects:restored.state.projects.length,benchRevision:bench.project.revisionNumber,stairsRevision:stairs.project.revisionNumber});
 console.log('Round 7 real HTTP journey completed; see '+evidence);
}finally{write('http-transcript.json',transcript);if(browser)await browser.close();srv.close();}
