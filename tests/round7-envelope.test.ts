import { describe, it, expect } from 'vitest';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { applyOperations } from '../src/engine/operations';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { buildDefaultCatalog, defaultInventory } from '../src/engine/catalog';
import { envelopeAreas } from '../src/engine/envelope';
import { buildFabricationManifest } from '../src/engine/fabricationManifest';
import { auditFabricationPacket } from '../src/audit/fabricationAudit';
import { planShedRearWindow, WINDOW_SIZING_SOURCE } from '../src/engine/components/shedWindow';
import type { Project } from '../src/engine/types';
const catalog=buildDefaultCatalog(), inventory=defaultInventory();
function project(patch:Record<string,unknown>={}) {
 const original=createProjectFromBlueprint({blueprintId:'shed.gable',name:'Rear window test'});
 return applyOperations(original,[{op:'setParamsForType',type:'shed.gable',patch:{width:96,depth:96,wallHeight:96,windowProduct:'andersen-100-sh-2030',ridgeNominal:'2x8',...patch}}]).project;
}
const analyze=(p:Project)=>analyzeWithoutSearch(p,inventory,catalog);
describe('Round 7 rear window opening planning fixture',()=>{
 it('derives documented model minimum RO and rejects unresolved/mismatched geometry',()=>{
   const {plan}=planShedRearWindow({windowProduct:'andersen-100-sh-2030'},95.125,9.75,102.75,[-30,-14,2,18,34]);
   expect(plan?.product.frameW).toBe(23.5);expect(plan?.width).toBe(24);expect(plan?.height).toBe(36);
   expect(plan?.regularXs).toEqual([-30,18,34]);expect(plan?.crippleXs).toEqual([2]);
   for (const patch of [{windowOffsetIn:40},{windowProduct:'missing-product'},{windowAllowanceIn:-.25},{windowSillIn:60}]) {
     expect(planShedRearWindow({windowProduct:'andersen-100-sh-2030',...patch},95.125,9.75,102.75,[]).error).toBeTruthy();
   }
   expect(planShedRearWindow({windowProduct:'none'},95.125,9.75,102.75,[])).toEqual({});
 });
 it('actual framing and rear panel solids leave a clear opening; every new fabricated piece has matching stock',()=>{
   const p=project(),a=analyze(p);
   const byName=(s:string)=>a.scene.solids.find(x=>x.id.endsWith(':shed-s-window-'+s))!;
   const kings=[byName('king-left'),byName('king-right')],jacks=[byName('jack-left'),byName('jack-right')];
   const window=byName('product-reference');
   expect(window.visualOnly).toBe(true);expect(window.size.slice(0,2)).toEqual([23.5,35.5]);
   const x0=jacks[0].center[0]+jacks[0].size[0]/2,x1=jacks[1].center[0]-jacks[1].size[0]/2;
   const y0=byName('sill').center[1]+byName('sill').size[1]/2;
   const y1=byName('header-0').center[1]-byName('header-0').size[1]/2;
   expect(x1-x0).toBeCloseTo(24,9);expect(y1-y0).toBeCloseTo(36,9);
   expect(kings[0].center[0]+.75).toBeCloseTo(jacks[0].center[0]-.75,9);
   expect(byName('header-0').size[0]).toBe(27);
   expect(a.scene.solids.some(s=>s.id.endsWith(':shed-s-sheath-back'))).toBe(false);
   const panels=a.scene.solids.filter(s=>s.id.includes(':shed-s-window-sheathing-'));
   expect(panels.length).toBeGreaterThanOrEqual(4);
   const overlapsRO=(s:typeof a.scene.solids[number])=>
     Math.min(s.center[0]+s.size[0]/2,x1)-Math.max(s.center[0]-s.size[0]/2,x0)>1e-6 &&
     Math.min(s.center[1]+s.size[1]/2,y1)-Math.max(s.center[1]-s.size[1]/2,y0)>1e-6;
   expect(panels.every(s=>!overlapsRO(s))).toBe(true);
   expect(a.scene.solids.filter(s=>s.id.includes(':shed-s-stud-back-')).every(s=>!overlapsRO(s))).toBe(true);
   for (const s of a.scene.solids.filter(s=>s.id.includes(':shed-s-window-')&&!s.visualOnly)) {
     expect(s.partIds).toHaveLength(1);
     const part=a.scene.parts.find(x=>x.id===s.partIds[0])!;
     expect(part).toBeTruthy();expect(part.qty).toBe(1);
     const dims=part.stock.kind==='linear'?[part.stock.width,part.stock.thickness,part.stock.length]:[part.stock.width,part.stock.length,part.stock.thickness];
     expect([...s.size].sort((a,b)=>a-b).map(x=>x.toFixed(6))).toEqual(dims.sort((a,b)=>a-b).map(x=>x.toFixed(6)));
   }
   expect(a.issues.some(i=>i.code==='shed.window-product-install'&&i.data?.source===WINDOW_SIZING_SOURCE)).toBe(true);
   expect(a.issues.some(i=>i.code==='shed.window-support')).toBe(true);
   const purchase=a.inventory.purchases.find(x=>x.requestedKey==='andersen-100-sh-2030');
   expect(purchase).toBeTruthy();expect(purchase?.packsToBuy).toBe(1);expect(purchase?.priceConfidence).toBe('unknown');
   const manifest=buildFabricationManifest(p,a);
   expect(JSON.stringify(manifest)).toContain('shed-window-sheathing-');
 });
 it('switching products regenerates opening, stock and pricing; removing window restores rear wall',()=>{
   const p=project(),a=analyze(p);
   const p2=applyOperations(p,[{op:'setParamsForType',type:'shed.gable',patch:{windowProduct:'andersen-100-sh-3030'}}]).project;
   const a2=analyze(p2);
   expect(a2.scene.solids.find(s=>s.id.endsWith(':shed-s-window-sill'))?.size[0]).toBe(36);
   expect(a2.scene.solids.find(s=>s.id.endsWith(':shed-s-window-header-0'))?.size[0]).toBe(39);
   expect(a2.inventory.purchases.some(x=>x.requestedKey==='andersen-100-sh-2030')).toBe(false);
   expect(a2.inventory.purchases.some(x=>x.requestedKey==='andersen-100-sh-3030')).toBe(true);
   const p3=applyOperations(p2,[{op:'setParamsForType',type:'shed.gable',patch:{windowProduct:'none'}}]).project;
   const a3=analyze(p3);
   expect(a3.scene.solids.some(s=>s.id.endsWith(':shed-s-sheath-back'))).toBe(true);
   expect(a3.scene.solids.some(s=>s.id.includes(':shed-s-window-'))).toBe(false);
   expect(envelopeAreas(p3,a3.scene).wallSqFt).toBeGreaterThan(envelopeAreas(p,a.scene).wallSqFt);
 });
 it('continuous exterior insulation and wall sheathing edits propagate through draft trim, opening and stock',()=>{
   let p=applyOperations(project(),[{op:'applyEnvelopePreset',preset:'shed-intermittent-workshop'}]).project;
   const a=analyze(p),first=a.scene.solids.find(s=>s.id.endsWith(':shed-s-window-trim-head'))!;
   const q=applyOperations(p,[{op:'setContinuousInsulation',system:'wall',thicknessIn:2}]).project;
   const b=analyze(q),second=b.scene.solids.find(s=>s.id.endsWith(':shed-s-window-trim-head'))!;
   expect(second.center[2]-first.center[2]).toBeCloseTo(2,8);
   const beforeDepth=a.scene.solids.find(s=>s.id.endsWith(':shed-s-window-extension-left'))!.size[2];
   expect(b.scene.solids.find(s=>s.id.endsWith(':shed-s-window-extension-left'))!.size[2]-beforeDepth).toBeCloseTo(2,8);
   expect(b.inventory.purchases.some(x=>x.requestedKey==='eps-rigid-2in-4x8')).toBe(true);
   const r=applyOperations(q,[{op:'setMaterialOverride',override:{id:'thicker',target:'shed.sheathing',name:'Half-inch measured panel',material:'osb',source:'field',thicknessIn:.5}}]).project;
   const c=analyze(r),s=c.scene.solids.find(s=>s.id.includes(':shed-s-window-sheathing-'))!;
   expect(s.size[2]).toBe(.5);
   expect(c.scene.parts.find(x=>x.id===s.partIds[0])?.stock.thickness).toBe(.5);
   expect(c.scene.solids.find(s=>s.id.endsWith(':shed-s-window-sill'))?.size[0]).toBe(24);
   const invalid=applyOperations(p,[{op:'setParamsForType',type:'shed.gable',patch:{windowOffsetIn:42}}]).project;
   const bad=analyze(invalid);
   expect(bad.issues.some(i=>i.code==='shed.window-fit'&&i.severity==='error')).toBe(true);
   expect(bad.scene.solids.some(s=>s.id.includes(':shed-s-window-'))).toBe(false);
 });
 it('hard no-rip and space constraints stay held; independent packet checks detect missing/shifted opening members and wrong product',()=>{
   const p0=project();
   const blocked=analyze(p0);
   expect(blocked.issues.some(i=>i.code==='constraint.no-rips-violated')).toBe(true);
   expect(blocked.issues.some(i=>i.code==='space.module-outside')).toBe(true);
   const p=applyOperations(p0,[
      {op:'setSpace',patch:{width:440,depth:440,height:180,label:'Synthetic test pad'}},
      {op:'setNodePlacement',nodeId:p0.design.nodes[0].id,patch:{x:200,z:200}},
      {op:'acceptRelaxation',key:'no-rips',label:'Explicit synthetic test-only allowance for panel cuts'},
   ]).project;
   const a=analyze(p),manifest=buildFabricationManifest(p,a);
   const audit=(m:typeof manifest)=>auditFabricationPacket({manifest:m,projectJson:{project:p},shoppingCsv:''});
   const good=audit(manifest);
   expect(good.issues.filter(x=>x.code.startsWith('WINDOW_')&&x.severity==='error')).toEqual([]);
   expect(good.issues.some(x=>x.code==='WINDOW_INSTALLATION_UNVERIFIED')).toBe(true);
   for (const [mutate,expected] of [
     [(m:typeof manifest)=>{m.geometry.find(g=>g.solidId.endsWith(':shed-s-window-jack-left'))!.center[0]+=.5;},'WINDOW_MEMBER_MISMATCH'],
     [(m:typeof manifest)=>{m.geometry=m.geometry.filter(g=>!g.solidId.endsWith(':shed-s-window-header-0'));},'WINDOW_MEMBER_MISSING'],
     [(m:typeof manifest)=>{m.geometry.find(g=>g.solidId.includes(':shed-s-window-sheathing-'))!.center[0]+=12;},'WINDOW_OPENING_BLOCKED'],
     [(m:typeof manifest)=>{m.hardware=m.hardware.filter(h=>h.itemKey!=='andersen-100-sh-2030');},'WINDOW_PRODUCT_LINE'],
     [(m:typeof manifest)=>{m.geometry=m.geometry.filter(g=>!g.solidId.endsWith(':shed-s-window-sheathing-0'));},'WINDOW_PANEL_AREA'],
   ] as const){
     const m=structuredClone(manifest);mutate(m);expect(audit(m).issues.some(i=>i.code===expected)).toBe(true);
   }
   // Same local frame after a rotated direct placement.
   const rotated=applyOperations(p,[{op:'setNodePlacement',nodeId:p.design.nodes[0].id,patch:{rotY:37}}]).project;
   const ra=analyze(rotated);const rm=buildFabricationManifest(rotated,ra);
   expect(auditFabricationPacket({manifest:rm,projectJson:{project:rotated},shoppingCsv:''}).issues.filter(i=>i.code.startsWith('WINDOW_')&&i.severity==='error')).toEqual([]);
 });

});
