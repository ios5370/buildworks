import { describe,it,expect } from 'vitest';
import { MASONRY_DEFAULTS,planMasonry,CMU_FULL,CMU_HALF,CMU_JOINT } from '../src/engine/components/masonry';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { applyOperations } from '../src/engine/operations';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { buildDefaultCatalog,defaultInventory } from '../src/engine/catalog';
const catalog=buildDefaultCatalog(),stock=defaultInventory();
describe('Round 7 modular masonry planning',()=>{
 it('alternates corner ownership without physical overlap and uses exact module unit count',()=>{
   for(const length of [32,40,96,104])for(const returnLength of [0,24,48,64]){
     const {plan}=planMasonry({length,returnLength,courses:4,opening:false});
     expect(plan).toBeTruthy();const p=plan!;
     expect(p.full*2+p.half).toBe(4*(length+returnLength-(returnLength?8:0))/8);
     for(let c=0;c<4;c++){
       const row=p.blocks.filter(b=>b.course===c);
       expect(row.some(b=>b.wall==='main'&&b.start===0)).toBe(!returnLength||c%2===0);
       if(returnLength)expect(row.some(b=>b.wall==='return'&&b.start===0)).toBe(c%2===1);
       for(let i=0;i<row.length;i++)for(let j=i+1;j<row.length;j++){
         const [a,b]=[row[i],row[j]];
         const overlaps=a.center.every((x,k)=>Math.abs(x-b.center[k])<(a.size[k]+b.size[k])/2-1e-8);
         expect(overlaps).toBe(false);
       }
     }
   }
 });
 it('opening removes exact reserved grid modules and has no intrusive full/half unit envelope',()=>{
   const p=planMasonry(MASONRY_DEFAULTS).plan!;
   const closed=planMasonry({...MASONRY_DEFAULTS,opening:false}).plan!;
   expect(closed.full*2+closed.half-(p.full*2+p.half)).toBe(5*32/8);
   const x0=-p.length/2+32-CMU_JOINT,x1=-p.length/2+64;
   for(const b of p.blocks.filter(b=>b.wall==='main'&&b.course>=4&&b.course<9)){
      expect(b.center[0]+b.size[0]/2<=x0+1e-8||b.center[0]-b.size[0]/2>=x1-1e-8).toBe(true);
   }
 });
 it('rejects off-grid or impossible input rather than rounding/creating cuts',()=>{
   for(const patch of [{length:98},{returnLength:16},{courses:4.5},{openingOffset:12},{openingWidth:25},{openingCourses:13},{length:NaN},{opening:'true'}]){
     expect(planMasonry({...MASONRY_DEFAULTS,...patch}).error).toBeTruthy();
   }
 });
 it('blueprint and editable operations regenerate real model units and unknown-price shopping while keeping construction held',()=>{
   const p=createProjectFromBlueprint({blueprintId:'masonry.cmu'}),a=analyzeWithoutSearch(p,stock,catalog),expected=planMasonry(MASONRY_DEFAULTS).plan!;
   expect(a.scene.solids.filter(s=>s.id.includes(':cmu-unit-'))).toHaveLength(expected.blocks.length);
   for(const [key,count] of [[CMU_FULL,expected.full],[CMU_HALF,expected.half]] as const){
      const purchase=a.inventory.purchases.find(x=>x.requestedKey===key);
      expect(purchase?.packsToBuy).toBe(count);expect(purchase?.priceConfidence).toBe('unknown');
   }
   expect(a.scene.solids.filter(s=>s.id.includes(':cmu-unit-')).reduce((sum,s)=>sum+s.weightLb,0)).toBe(expected.full*40+expected.half*22);
   expect(a.issues.some(i=>i.code==='masonry.engineering-hold'&&i.severity==='error')).toBe(true);
   expect(a.issues.some(i=>i.code==='masonry.opening-support'&&i.severity==='error')).toBe(true);
   const edited=applyOperations(p,[{op:'setParamsForType',type:'masonry.cmu',patch:{opening:false,courses:4}}]).project;
   const e=analyzeWithoutSearch(edited,stock,catalog),ep=planMasonry({...MASONRY_DEFAULTS,opening:false,courses:4}).plan!;
   expect(e.scene.solids.filter(s=>s.id.includes(':cmu-unit-'))).toHaveLength(ep.blocks.length);
   expect(e.issues.some(i=>i.code==='masonry.opening-support')).toBe(false);
   expect(e.issues.some(i=>i.code==='masonry.engineering-hold')).toBe(true);
 });
});
