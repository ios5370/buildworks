import {describe,it,expect} from 'vitest';
import {createEmptyProject} from '../src/engine/templates';
import {applyOperations} from '../src/engine/operations';
import {analyzeWithoutSearch} from '../src/engine/analyzeCore';
import {buildDefaultCatalog,defaultInventory} from '../src/engine/catalog';
import {evaluateMotionPose,findMaxVerifiedPose,poseSolid} from '../src/engine/mechanisms';
import {resolvePrimitiveGeometry} from '../src/engine/components/composedGeometry';
import {evaluateScene, cloneNodesWithNewIds} from '../src/engine/evaluate';
import type {Project,DesignNode} from '../src/engine/types';
const CAT=buildDefaultCatalog();
function empty():Project {
 return applyOperations(createEmptyProject({name:'R8 measured assemblies'}),[{op:'addComponent',type:'composed.assembly',name:'Measured fixture',placement:{x:100,y:0,z:100,rotY:0}}]).project;
}
function add(p:Project,...prims:Record<string,unknown>[]):Project{
 return applyOperations(p,prims.map(k=>({op:'addComposedPrimitive' as const,nodeId:p.design.nodes[0].id,primitive:{name:k.id,...k}}))).project;
}
const analyze=(p:Project)=>analyzeWithoutSearch(p,defaultInventory(),CAT);
describe('novice-facing geometry and motion claims follow the real model',()=>{
 it('cannot hide a real collision or bounds error using legacy permitContact compatibility flag',()=>{
   // Old imported designs can carry this property; keep the actual solids and surface the error.
   const p=empty();p.design.nodes[0].params.primitives=[
    {id:'rail-a',kind:'board',name:'Rail A',nominal:'2x4',lengthIn:20,centerIn:[0,5,0],permitContact:true},
    {id:'rail-b',kind:'board',name:'Rail B',nominal:'2x4',lengthIn:20,centerIn:[0,5,0]},
    {id:'rail-c',kind:'board',name:'Rail C',nominal:'2x4',lengthIn:20,centerIn:[-100,5,0],permitContact:true}];
   const a=analyze(p);
   expect(a.issues.some(i=>i.code==='space.internal-solid-clash')).toBe(true);
   expect(a.issues.some(i=>i.code==='space.module-outside')).toBe(true);
   expect(a.issues.some(i=>i.code==='composed.contact-bypass')).toBe(true);
 });
 it('does not inherit built-in planter notch allowances merely because a custom part has the same display name',()=>{
   const p=add(empty(),{id:'post-01',kind:'board',name:'Corner post',role:'frame',nominal:'2x4',lengthIn:20,centerIn:[0,10,0]},
    {id:'slat-01',kind:'board',name:'Bottom slat',role:'shelf',nominal:'2x4',lengthIn:20,centerIn:[0,10,0]});
   expect(analyze(p).issues.some(i=>i.code==='space.internal-solid-clash')).toBe(true);
 });
 it('checks bin overlap in the actual oriented coordinate frame with no false negatives or positives',()=>{
   const bin=(id:string,centerIn:number[],rotY=0)=>({id,kind:'reference',role:'bin',sizeIn:[18,6,4],centerIn,rotY});
   const hit=add(empty(),bin('bin-a',[0,10,0],90),bin('bin-b',[0,10,10],90));
   const miss=add(empty(),bin('bin-a',[0,10,0],90),bin('bin-b',[10,10,0],90));
   expect(analyze(hit).issues.some(i=>i.code==='composed.bin-overlap')).toBe(true);
   expect(analyze(miss).issues.some(i=>i.code==='composed.bin-overlap')).toBe(false);
   expect(analyze(miss).issues.some(i=>i.code==='composed.bin-fit')).toBe(true);
 });
 it('normalizes an entered translation direction for actual advertised travel and envelope',()=>{
   const p=add(empty(),{id:'slider',kind:'reference',sizeIn:[2,2,2],centerIn:[0,10,0],motion:{kind:'container',direction:[3,0,4],travelIn:10}});
   const a=analyze(p),s=a.scene.solids[0],m=a.scene.motions[0],d=poseSolid(s,m,1);
   expect(Math.hypot(...d.center.map((x,i)=>x-s.center[i]))).toBeCloseTo(10,9);
   expect(m.directionWorld).toEqual([.6,0,.8]);
   expect(m.envelopes[0].size).toEqual([8,2,10]);
   const max=findMaxVerifiedPose(p,a.scene,m.id,{steps:17});
   expect(max.resolution).toBeCloseTo(1/17);
   expect(max.uncertaintyLabel).toContain('17 intervals');
 });
 it('rejects conflicting definitions on the same moving group and unknown or malformed motion flags',()=>{
   const first={id:'tray-a',kind:'reference',group:'movable',sizeIn:[4,2,2],centerIn:[0,10,0],motion:{kind:'container',direction:[0,0,-1],travelIn:10}};
   const second={...first,id:'tray-b',centerIn:[10,10,0],motion:{kind:'container',direction:[0,0,1],travelIn:25}};
   expect(()=>add(empty(),first,second)).toThrow(/group|motion/i);
   expect(()=>add(empty(),{...first,motion:{kind:'door',angleDeg:90,hingeSign:5}})).toThrow(/hinge|motion/i);
   expect(()=>add(empty(),{...first,motion:{kind:'container',travelIn:0}})).toThrow(/travel|motion/i);
   // Replicated identical declarations (e.g. split pattern) are valid, not last-one-wins ambiguity.
   expect(()=>add(empty(),first,{...first,id:'tray-b',centerIn:[10,10,0]})).not.toThrow();
 });
 it('does not falsely signal a complete move when a user poses a missing or nonmoving item',()=>{
   const p=add(empty(),{id:'tray',kind:'reference',sizeIn:[2,2,2],centerIn:[0,10,0],motion:{kind:'container',travelIn:5}});
   const a=analyze(p),m=a.scene.motions[0];
   expect(()=>evaluateMotionPose(p,a.scene,m.id,.5,{otherMotionId:'missing'})).toThrow(/motion/i);
   expect(()=>findMaxVerifiedPose(p,a.scene,m.id,{steps:0})).toThrow(/steps|interval/i);
 });
 it('reports nested duplicate node identity and does not duplicate its derived fabrication IDs',()=>{
   const p=add(empty(),{id:'rail',kind:'board',nominal:'2x4',lengthIn:20,centerIn:[0,10,0]});
   const first=p.design.nodes[0]; const second=structuredClone(first);
   second.placement.x=50;
   const container={...first,id:'assembly-import',name:'Imported duplicate',kind:'assembly',type:'assembly',assembly:{nodes:[first,second]}} as DesignNode;
   p.design.nodes=[container];
   const scene=evaluateScene(p);
   expect(scene.errors.some(e=>/duplicate/i.test(e.message))).toBe(true);
   expect(new Set(scene.parts.map(x=>x.id)).size).toBe(scene.parts.length);
 });
 it('deep-clones nested primitive params when reusing a design snapshot',()=>{
   const p=add(empty(),{id:'rail',kind:'board',nominal:'2x4',lengthIn:20,centerIn:[0,10,0]});
   const copy=cloneNodesWithNewIds(p.design.nodes);
   (copy[0].params.primitives as any[])[0].lengthIn=12;
   expect((p.design.nodes[0].params.primitives as any[])[0].lengthIn).toBe(20);
 });
});

it('a shed rotated to a new room heading keeps the same actual member fit verdict',async()=>{
 const {createProjectFromBlueprint}=await import('../src/engine/templates');
 const p=createProjectFromBlueprint({blueprintId:'shed.gable',name:'Room heading'});
 p.space={...p.space,width:400,depth:400,height:400};
 p.design.nodes[0].placement={x:200,y:0,z:200,rotY:0};
 const straight=analyze(p);
 const rotated=structuredClone(p);rotated.design.nodes[0].placement.rotY=37;
 const next=analyze(rotated);
 const collision=(a:ReturnType<typeof analyze>)=>a.issues.filter(i=>i.code==='space.internal-solid-clash').map(i=>i.title);
 expect(collision(next)).toEqual(collision(straight));
});

it('accepts only the explicitly relaxed rule, preserving actual tool ownership and acquisition advice', async()=>{
 const {createProjectFromBlueprint}=await import('../src/engine/templates');
 const p=applyOperations(createProjectFromBlueprint({blueprintId:'shed.gable'}),[
  {op:'setTools',owned:['tape-measure']},
  {op:'setShedConstraints',patch:{noRips:true,requireOwnedTools:true}}
 ]).project;
 const rips=applyOperations(p,[{op:'acceptRelaxation',key:'no-rips',label:'Allow measured sheet cuts'}]).project;
 expect(rips.shed.noRips).toBe(false);
 expect(rips.shed.requireOwnedTools).toBe(true);
 expect(rips.tools.owned).toEqual(['tape-measure']);
 const tools=applyOperations(p,[{op:'acceptRelaxation',key:'owned-tools',label:'Arrange borrowed tools'}]).project;
 expect(tools.shed.noRips).toBe(true);
 expect(tools.shed.requireOwnedTools).toBe(false);
 expect(tools.tools.owned).toEqual(['tape-measure']);
 const a=analyze(tools);
 expect(a.toolReport.missing.length).toBeGreaterThan(0);
 const status=a.statuses.find(s=>s.id==='tools');
 expect(status?.state).toBe('warn');
 expect(status?.details.join(' ')).toMatch(/borrow\/rent\/acquire/);
});

it('orders motion verification after member and hardware installation without duplicate install demands',()=>{
 const p=add(empty(),
  {id:'slider',kind:'panel',lengthAxis:'x',thicknessAxis:'y',lengthIn:12,widthIn:14,thicknessIn:.75,centerIn:[0,20,0],group:'drawer',motion:{kind:'drawer',travelIn:3}},
  {id:'slider-rails',kind:'bought',group:'drawer',itemKey:'drawer-slide-18',qty:1});
 const steps=evaluateScene(p).steps;
 const member=steps.find(s=>s.id.endsWith(':cmp-step-slider'))!;
 const hardware=steps.find(s=>s.id.endsWith(':cmp-step-slider-rails'))!;
 const verify=steps.find(s=>s.id.endsWith(':cmp-verify-motion-drawer'))!;
 expect(steps.filter(s=>s.hardware.includes('drawer-slide-18'))).toHaveLength(1);
 expect(verify.dependsOn).toEqual(expect.arrayContaining([member.id,hardware.id]));
 expect(steps.indexOf(verify)).toBeGreaterThan(steps.indexOf(member));
 expect(steps.indexOf(verify)).toBeGreaterThan(steps.indexOf(hardware));
});

it('independent packet audit rejects frozen source pose/axis drift, even when adjacent manifest records agree',async()=>{
 const {buildFabricationManifest}=await import('../src/engine/fabricationManifest');
 const {auditFabricationPacket}=await import('../src/audit/fabricationAudit');
 const {shoppingCsv}=await import('../src/engine/reports');
 const p=add(empty(),
  {id:'rail',kind:'board',name:'Measured rail',nominal:'2x4',lengthIn:18,centerIn:[0,10,0],rotY:14},
  {id:'panel',kind:'panel',name:'Attached panel',lengthIn:20,widthIn:11,thicknessIn:.75,canRotate:false,attach:{to:'rail',face:'top'}});
 const child=p.design.nodes[0];
 child.placement={x:0,y:0,z:0,rotY:22};
 p.design.nodes=[{...child,id:'parent-import',type:'assembly',kind:'assembly',name:'Reusable module',params:{},placement:{x:100,y:0,z:100,rotY:37},assembly:{nodes:[child]}} as DesignNode];
 const a=analyze(p),m=buildFabricationManifest(p,a);
 const audit=(manifest:typeof m)=>auditFabricationPacket({manifest,projectJson:{project:p},shoppingCsv:shoppingCsv(p,a)} as any);
 expect(audit(m).issues).toEqual([]);
 for(const mutate of [
  (g:typeof m.geometry[number])=>{g.center[0]+=1;},
  (g:typeof m.geometry[number])=>{g.rotY+=6;},
  (g:typeof m.geometry[number])=>{[g.size[0],g.size[1]]=[g.size[1],g.size[0]];}
 ]){
  const altered=structuredClone(m);
  mutate(altered.geometry.find(g=>g.solidId.endsWith(':cmp-s-panel'))!);
  expect(audit(altered).issues.some(i=>i.code==='COMPOSED_POSE_MISMATCH')).toBe(true);
 }
 const missing=structuredClone(m);
 missing.geometry=missing.geometry.filter(g=>!g.solidId.endsWith(':cmp-s-panel'));
 expect(audit(missing).issues.some(i=>i.code==='COMPOSED_SOLID_MISSING')).toBe(true);
 const badDependency=structuredClone(m);
 badDependency.steps.find(s=>s.stepId.endsWith(':cmp-step-panel'))!.dependsOn=[];
 expect(audit(badDependency).issues.some(i=>i.code==='COMPOSED_ATTACHMENT_STEP_MISSING')).toBe(true);
 const badRotation=structuredClone(m);
 const cut=badRotation.cuts.find(c=>c.partId.endsWith(':cmp-part-panel'))!;
 cut.rotated=true; [cut.widthIn,cut.heightIn]=[cut.heightIn,cut.widthIn];
 expect(audit(badRotation).issues.some(i=>i.code==='CUT_ROTATION_FORBIDDEN')).toBe(true);
});

it('requires unambiguous stock axes for directional requirements before generating cut demands',()=>{
 const panel={id:'panel',kind:'panel',thicknessIn:.75,lengthIn:12,widthIn:12,sizeIn:[12,.75,12]};
 expect(()=>add(empty(),{...panel,stockQualification:{strengthAxis:'width'}})).toThrow();
 expect(()=>add(empty(),{...panel,lengthAxis:'x',grain:'none',stockQualification:{strengthAxis:'width'}})).toThrow();
 const p=add(empty(),{...panel,lengthAxis:'x',grain:'width',stockQualification:{strengthAxis:'width'}});
 const part=evaluateScene(p).parts[0];
 expect(part.canRotate).toBe(false);
 expect(part.stock.strengthAxis).toBe('width');
});

it('rejects ambiguous serialized on/off rule values instead of coercing false to true',()=>{
 expect(()=>applyOperations(empty(),[{op:'setConstraintByKey',key:'noRips',value:'false'}])).toThrow(/on or off/);
 expect(()=>applyOperations(empty(),[{op:'setConstraintByKey',key:'requireOwnedTools',value:'false'}])).toThrow(/on or off/);
});

it('keeps deliberate component position, orientation and chosen details through resizing, space changes and candidate application',async()=>{
 const {createProjectFromBlueprint}=await import('../src/engine/templates');
 const p=createProjectFromBlueprint({blueprintId:'shed.gable'});
 const n=p.design.nodes[0];
 const placed=applyOperations(p,[
  {op:'setNodePlacement',nodeId:n.id,patch:{x:110,z:130,rotY:31}},
  {op:'setNodeParam',nodeId:n.id,key:'doorOffset',value:5},
  {op:'setNodeParam',nodeId:n.id,key:'roofOverhangEnd',value:3},
  {op:'setNodeParam',nodeId:n.id,key:'depth',value:108},
  {op:'setSpace',patch:{width:320,depth:340}},
  {op:'adjustShedSize',deltaDepth:12},
  {op:'applyShedCandidate',params:{width:108,depth:96}}
 ]).project;
 expect(placed.design.nodes[0].placement).toEqual({x:110,y:0,z:130,rotY:31});
 expect(placed.design.nodes[0].params).toMatchObject({doorOffset:5,roofOverhangEnd:3,width:108,depth:96});
 const auto=applyOperations(p,[{op:'adjustShedSize',deltaDepth:24}]).project;
 expect(auto.design.nodes[0].placement.z).toBeLessThan(p.design.nodes[0].placement.z);
});

it('checks more than the first conveniently selected door and pull-out pair',()=>{
 const p=add(empty(),
  {id:'door-1',kind:'reference',name:'First door',sizeIn:[2,2,2],centerIn:[-25,15,-20],motion:{kind:'door',angleDeg:5,pivotOffsetIn:[0,0,0]}},
  {id:'drawer-1',kind:'reference',name:'First tray',sizeIn:[2,2,2],centerIn:[-25,15,0],motion:{kind:'drawer',direction:[0,0,1],travelIn:5}},
  {id:'door-2',kind:'reference',name:'Second door',sizeIn:[2,2,2],centerIn:[20,15,8],motion:{kind:'door',angleDeg:5,pivotOffsetIn:[0,0,0]}},
  {id:'drawer-2',kind:'reference',name:'Second tray',sizeIn:[2,2,2],centerIn:[20,15,0],motion:{kind:'drawer',direction:[0,0,1],travelIn:8}});
 const a=analyze(p);
 expect(a.issues.some(i=>i.code==='composed.motion-joint-clear'&&String(i.data?.drawerMotionId).endsWith('drawer-1')&&String(i.data?.doorMotionId).endsWith('door-1'))).toBe(true);
 expect(a.issues.some(i=>i.code==='composed.motion-interference'&&String(i.data?.drawerMotionId).endsWith('drawer-2')&&String(i.data?.doorMotionId).endsWith('door-2'))).toBe(true);
});
