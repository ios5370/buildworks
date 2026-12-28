import { describe,it,expect } from 'vitest';
import { ICF_DEFAULTS,ICF_STRAIGHT,ICF_CORNER,planIcf } from '../src/engine/components/icf';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { applyOperations } from '../src/engine/operations';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { buildDefaultCatalog,defaultInventory } from '../src/engine/catalog';
const cat=buildDefaultCatalog(),stock=defaultInventory();
describe('Round 7 ICF form reservations',()=>{
 it('straight form geometry reconciles published width, length, course and approx core volume',()=>{
   const p=planIcf({length:48,returnLength:0,courses:1,opening:false}).plan!;
   expect(p.forms).toHaveLength(1);expect(p.straight).toBe(1);expect(p.cuts).toBe(0);
   expect(p.forms[0].rects.map(r=>r.d)).toEqual([2.625,6,2.625]);
   expect(p.coreCuYd).toBeCloseTo(.099,3);
 });
 it('alternating corner forms partition exact outer envelope without overlaps; distinct core quantity matches engineering geometry',()=>{
   const p=planIcf({length:144,returnLength:96,courses:4,opening:false}).plan!;
   expect(p.corner).toBe(4);const corners=p.forms.filter(f=>f.kind==='corner');
   expect(corners.map(f=>[f.length,f.returnLength])).toEqual([[38,22],[22,38],[38,22],[22,38]]);
   const cornerCore=corners[0].rects.filter(r=>r.material==='core').reduce((v,r)=>v+r.w*r.d*16,0)/46656;
   // Idealized geometry vs rounded manufacturer .101 yd³.
   expect(Math.abs(cornerCore-.101)).toBeLessThan(.001);
   for(let i=0;i<4;i++){
     const rects=p.forms.filter(f=>f.course===i).flatMap(f=>f.rects);
     expect(rects.reduce((a,r)=>a+r.w*r.d,0)).toBeCloseTo(11.25*(144+96-11.25),8);
     for(let j=0;j<rects.length;j++)for(let k=j+1;k<rects.length;k++){
       const a=rects[j],b=rects[k];
       expect(Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>1e-8&&Math.min(a.z+a.d,b.z+b.d)-Math.max(a.z,b.z)>1e-8).toBe(false);
     }
   }
   expect(p.straight).toBe(p.forms.filter(f=>f.kind==='straight').length);
   expect(p.cuts).toBe(p.forms.filter(f=>f.cut).length);
   expect(p.wasteLength).toBeCloseTo(p.forms.filter(f=>f.cut).reduce((v,f)=>v+48-f.length,0),8);
 });
 it('opening removes actual reserved volume and input errors are not silently corrected',()=>{
   const p=planIcf(ICF_DEFAULTS).plan!,q=planIcf({...ICF_DEFAULTS,opening:false}).plan!;
   expect(q.coreCuYd-p.coreCuYd).toBeCloseTo(32*2*16*6/46656,8);
   for(const r of p.forms.filter(f=>f.course>=2&&f.course<4&&f.wall==='main').flatMap(f=>f.rects))
     expect(r.x+r.w<=64+1e-8||r.x>=96-1e-8).toBe(true);
   for(const patch of [{length:32},{returnLength:18},{openingOffset:20},{openingWidth:200},{openingCourses:10},{courses:1.5},{opening:'false'}])
      expect(planIcf({...ICF_DEFAULTS,...patch}).error).toBeTruthy();
 });
 it('blueprint, item count, honest hold and normal editing use the same real generator',()=>{
   const p=createProjectFromBlueprint({blueprintId:'masonry.icf'}),a=analyzeWithoutSearch(p,stock,cat),expected=planIcf(ICF_DEFAULTS).plan!;
   expect(a.scene.solids.filter(s=>s.id.includes(':icf-form-'))).toHaveLength(expected.forms.flatMap(f=>f.rects).length);
   expect(a.inventory.purchases.find(r=>r.requestedKey===ICF_STRAIGHT)?.packsToBuy).toBe(expected.straight);
   expect(a.inventory.purchases.find(r=>r.requestedKey===ICF_CORNER)?.packsToBuy).toBe(expected.corner);
   expect(a.inventory.purchases.find(r=>r.requestedKey===ICF_STRAIGHT)?.priceConfidence).toBe('unknown');
   expect(a.issues.some(i=>i.code==='icf.engineering-hold'&&i.severity==='error')).toBe(true);
   expect(a.issues.some(i=>i.code==='icf.opening-support')).toBe(true);
   const q=applyOperations(p,[{op:'setParamsForType',type:'masonry.icf',patch:{opening:false,returnLength:0,courses:2}}]).project;
   const b=analyzeWithoutSearch(q,stock,cat);
   expect(b.inventory.purchases.some(r=>r.requestedKey===ICF_CORNER)).toBe(false);
   expect(b.issues.some(i=>i.code==='icf.opening-support')).toBe(false);
   expect(b.issues.some(i=>i.code==='icf.engineering-hold')).toBe(true);
 });
});
