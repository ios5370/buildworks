import { describe, it, expect } from 'vitest';
import { createEmptyProject } from '../src/engine/templates';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { applyOperations } from '../src/engine/operations';
import { buildDefaultCatalog,defaultInventory } from '../src/engine/catalog';
import { resolvePrimitiveGeometry } from '../src/engine/components/composedGeometry';
import { buildFabricationManifest } from '../src/engine/fabricationManifest';
import { createLibrarySnapshot } from '../src/engine/library';
import { auditFabricationPacket } from '../src/audit/fabricationAudit';
import { renderCutLabelsHtml } from '../src/engine/printables';
import { shoppingCsv,cutListCsv,cutMapCsv } from '../src/engine/reports';
import type { Project,Vec3 } from '../src/engine/types';
const CAT=buildDefaultCatalog();
function empty(rotY=0){
  return applyOperations(createEmptyProject({name:'R7 geometry regression'}),[
    {op:'addComponent',type:'composed.assembly',name:'Geometry',placement:{x:60,y:20,z:60,rotY}}
  ]).project;
}
const add=(p:Project,...parts:Record<string,unknown>[])=>applyOperations(p,parts.map(x=>({op:'addComposedPrimitive' as const,nodeId:p.design.nodes[0].id,primitive:{name:x.id,...x}}))).project;
const edit=(p:Project,id:string,patch:Record<string,unknown>,instance?:number)=>applyOperations(p,[{op:'updateComposedPrimitive',nodeId:p.design.nodes[0].id,primitiveId:id,patch,instance}]).project;
const analyze=(p:Project)=>analyzeWithoutSearch(p,defaultInventory(),CAT);
const geo=(p:Project)=>resolvePrimitiveGeometry(p.design.nodes[0].params.primitives as any);
const base={id:'base',kind:'board',nominal:'2x4',lengthIn:30,centerIn:[0,5,0]};
const cap={id:'cap',kind:'panel',thicknessIn:.75,lengthIn:24,widthIn:10,lengthAxis:'z'};
const rot=(p:Vec3,deg:number):Vec3=>{const a=deg*Math.PI/180;return [Math.cos(a)*p[0]+Math.sin(a)*p[2],p[1],-Math.sin(a)*p[0]+Math.cos(a)*p[2]]};
const diff=(a:Vec3,b:Vec3)=>a.map((x,i)=>x-b[i]) as Vec3;
const dot=(a:Vec3,b:Vec3)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
describe('stock/face identity contract',()=>{
 it('all six local target faces, offsets, inherited arbitrary yaw, and exact world placement',()=>{
   const sides=[['right',0,1],['left',0,-1],['top',1,1],['bottom',1,-1],['back',2,1],['front',2,-1]] as const;
   for(const [face,i,sign] of sides){
     const off=[1,2,3];off[i]=0;
     const p=add(empty(32),{...base,rotY:37},{...cap,attach:{to:'base',face,offsetIn:off}});
     const a=analyze(p);const [b,c]=a.scene.solids;
     expect(c.rotY).toBe(69);
     const delta=rot(diff(c.center,b.center),-69);
     expect(delta[i]).toBeCloseTo(sign*(b.size[i]+c.size[i])/2,9);
     for(let j=0;j<3;j++)if(j!==i)expect(delta[j]).toBeCloseTo(off[j],9);
     expect(a.scene.parts[1].stock).toMatchObject({kind:'sheet',length:24,width:10,thickness:.75});
   }
 });
 it('uses true oriented support extent for a child with an independent oblique yaw, not a false flush face',()=>{
   const p=add(empty(),{...base,rotY:25},{...cap,rotY:71,attach:{to:'base',face:'right'}});
   const [b,c]=analyze(p).scene.solids;
   const n=rot([1,0,0],25),normal=dot(diff(c.center,b.center),n);
   const extent=[[1,0,0],[0,1,0],[0,0,1]].reduce((sum,v,i)=>sum+Math.abs(dot(n,rot(v as Vec3,71)))*c.size[i]/2,0);
   expect(normal-b.size[0]/2-extent).toBeCloseTo(0,9);
   expect(geo(p)[1].contactNote).toMatch(/edge\/corner/);
   const away=add(empty(),base,{...cap,attach:{to:'base',face:'top',offsetIn:[100,0,0]}});
   expect(geo(away)[1].contactNote).toMatch(/no positive-area/);
 });
 it('chained parent/child and mirrored opposite offsets use the same local frame after thickness correction',()=>{
    const a=add(empty(),{...base,rotY:37},{...cap,attach:{to:'base',face:'top'}},
      {id:'left-end',kind:'reference',sizeIn:[1,1,1],attach:{to:'cap',face:'left'}},
      {id:'right-end',kind:'reference',sizeIn:[1,1,1],attach:{to:'cap',face:'right'}});
    const b=edit(a,'cap',{thicknessIn:1.25});const old=geo(a),next=geo(b);
    expect(old[1].baseCenter?.[1]).toBe(11.75);expect(next[1].baseCenter?.[1]).toBe(11.75);
    const dl=rot(diff(next[2].baseCenter!,next[1].baseCenter!),-37),dr=rot(diff(next[3].baseCenter!,next[1].baseCenter!),-37);
    expect(dl[0]).toBeCloseTo(-1.125);expect(dr[0]).toBeCloseTo(1.125);
    expect(geo(a)[1].size).toEqual([.75,10,24]);expect(geo(b)[1].size).toEqual([1.25,10,24]);
    const steps=analyze(b).scene.steps;
    expect(steps.find(x=>x.id.endsWith(':cmp-step-cap'))?.dependsOn.some(id=>id.endsWith(':cmp-step-base'))).toBe(true);
 });
 it('nested saved assembly and rotated opposite copy preserve gap, stock and unique unit identities',()=>{
    let p=add(empty(19),{...base,rotY:32},{...cap,attach:{to:'base',face:'top'}});
    const lib=createLibrarySnapshot(p,analyze(p),{name:'first',nodeIds:[p.design.nodes[0].id]});
    p=applyOperations(createEmptyProject({name:'nested'}),[{op:'insertAssembly',libraryItem:lib,x:60,z:60,y:20,rotY:47}]).project;
    const second=createLibrarySnapshot(p,analyze(p),{name:'second',nodeIds:[p.design.nodes[0].id]});
    p=applyOperations(createEmptyProject({name:'nested copies'}),[{op:'insertAssembly',libraryItem:second,x:40,z:40,y:5,rotY:12},{op:'insertAssembly',libraryItem:second,x:90,z:90,y:5,rotY:192}]).project;
    const a=analyze(p);
    for(const root of p.design.nodes){
      const [base,cap]=a.scene.solids.filter(s=>s.rootNodeId===root.id);
      expect(cap.center[1]-cap.size[1]/2).toBeCloseTo(base.center[1]+base.size[1]/2,9);
    }
    expect(new Set(a.scene.parts.map(x=>x.id)).size).toBe(4);
 });
 it('all length axes, flat/edge boards, explicit grain, and strips narrower than thickness',()=>{
   const expected={x:[24,.75,10],y:[.75,24,10],z:[.75,10,24]};
   for(const axis of ['x','y','z'] as const){
     const p=add(empty(),{...cap,lengthAxis:axis,grain:'length'});
     const a=analyze(p);
     expect(a.scene.solids[0].size).toEqual(expected[axis]);
     expect(a.scene.parts[0]).toMatchObject({stock:{width:10,length:24,thickness:.75},grain:'length',canRotate:false});
     const edge=geo(add(empty(),{...base,lengthAxis:axis,orientation:'edge'}))[0].size;
     const flat=geo(add(empty(),{...base,lengthAxis:axis,orientation:'flat'}))[0].size;
     expect(edge).not.toEqual(flat);
     const i=['x','y','z'].indexOf(axis);
     expect(edge?.[i]).toBe(30);expect(flat?.[i]).toBe(30);
   }
   const p=add(empty(),{...cap,lengthAxis:'x',lengthIn:10,widthIn:.25,thicknessIn:.75});
   expect(analyze(p).scene.parts[0].stock).toMatchObject({width:.25,length:10,thickness:.75});
   const explicit=add(empty(),{id:'strip',kind:'panel',sizeIn:[10,.75,.75],lengthAxis:'x',thicknessAxis:'y',thicknessIn:.75});
   expect(analyze(explicit).scene.parts[0].stock).toMatchObject({width:.75,length:10,thickness:.75});
   expect(()=>add(empty(),{id:'ambig',kind:'panel',sizeIn:[10,.75,.75],thicknessIn:.75})).toThrow(/ambiguous/);
 });
 it('stock, cut map labels and independent packet reconcile true rectangular demand',()=>{
   const p=add(empty(),base,{...cap,attach:{to:'base',face:'top'}});
   const a=analyze(p);const manifest=buildFabricationManifest(p,a);
   expect(a.scene.parts[1].stock).toMatchObject({width:10,length:24,thickness:.75});
   expect(cutListCsv(a)).toContain('cap');expect(cutMapCsv(a)).toContain('cap');
   const audit=auditFabricationPacket({manifest,projectJson:{project:p},shoppingCsv:shoppingCsv(p,a)} as any);
   expect(audit.ok).toBe(true);
   const demand=manifest.demands.find(d=>d.description==='cap')!;
   expect(demand.stock).toMatchObject({width:10,length:24,thickness:.75});
   expect(manifest.cuts.find(c=>c.unitId===demand.unitId)?.dimensions).toMatchObject({widthIn:10,lengthIn:24,thicknessIn:.75});
   expect(renderCutLabelsHtml(p,a)).toContain(demand.unitId);
   const tampered=structuredClone(manifest);
   tampered.geometry.find(g=>g.solidId===demand.expectedSolidId)!.size[1]=24;
   const rejected=auditFabricationPacket({manifest:tampered,projectJson:{project:p},shoppingCsv:shoppingCsv(p,a)} as any);
   expect(rejected.ok).toBe(false);
 });
 it('typed operations and direct imports reject malformed dimensions, identities and omitted stock',()=>{
   for(const x of [{...base,nominal:'phantom-2x4'},{...base,material:'bad'},
      {...base,material:'plywood'},{...base,sizeIn:[30,3.5,3.5]},
      {...base,pattern:{axis:'x',count:1.5,pitchIn:2}},{...base,pattern:{axis:'x',count:2,pitchIn:0}},
      {...base,drillAxis:[0,0,0]},{...base,centerIn:[NaN,0,0]},
      {...cap,lengthAxis:'x',sizeIn:[24,.75,12]},{...cap,grain:'width',canRotate:true}]){
      expect(()=>add(empty(),x)).toThrow();
      const direct=empty();direct.design.nodes[0].params.primitives=[{name:x.id,...x}];
      expect(analyze(direct).issues.some(i=>i.severity==='error'&&i.code.startsWith('composed.'))).toBe(true);
   }
   const alias=add(empty(),{...base,nominal:'stock-2x4-96-flat'});
   expect(analyze(alias).scene.parts[0].stock).toMatchObject({nominal:'2x4'});
   expect(()=>add(empty(),{...base,nominal:'lumber'})).toThrow(/nominal/);
   const omitted=add(empty(),{...base,part:false});
   expect(analyze(omitted).issues.some(i=>i.code==='composed.untracked'&&i.severity==='error')).toBe(true);
   expect(()=>add(empty(),{...base,pattern:{axis:'x',count:2,pitchIn:32}},{...base,id:'base-2'})).toThrow(/Duplicate/);
   const corrupt=empty();
   corrupt.design.nodes[0].params.primitives=[{...base,name:'base',attach:{to:'cap',face:'top'}},{...cap,name:'cap',attach:{to:'base',face:'top'}}];
   expect(analyze(corrupt).scene.parts).toHaveLength(0);
   expect(analyze(corrupt).issues.some(i=>i.code==='composed.invalid-primitive'&&/cycle/i.test(i.message))).toBe(true);
 });
 it('explicit occurrence attachments, cycles, parent removal and one-instance edits preserve sibling identities',()=>{
   let p=add(empty(),{...base,lengthIn:4,pattern:{axis:'x',count:3,pitchIn:20}});
   expect(()=>add(p,{...cap,attach:{to:'base',face:'top'}})).toThrow(/ambiguous/);
   p=add(p,{id:'child',kind:'reference',sizeIn:[1,1,1],attach:{to:'base-2',face:'right'}},
      {id:'first-child',kind:'reference',sizeIn:[1,1,1],attach:{to:'base',instance:1,face:'left'}});
   const before=analyze(p);
   expect(()=>edit(p,'base',{attach:{to:'child',face:'top'}})).toThrow(/cycle/i);
   expect(()=>applyOperations(p,[{op:'removeComposedPrimitive',nodeId:p.design.nodes[0].id,primitiveId:'base'}])).toThrow(/child/);
   const q=edit(p,'base-2',{lengthIn:8});const after=analyze(q);
   const get=(a:ReturnType<typeof analyze>,suffix:string)=>a.scene.solids.find(s=>s.id.endsWith(':cmp-s-'+suffix))!;
   for(const id of ['base','base-3','first-child']){
     expect(get(after,id).center).toEqual(get(before,id).center);expect(get(after,id).size).toEqual(get(before,id).size);
   }
   expect(get(after,'base-2').size[0]).toBe(8);
   expect(get(after,'child').center[0]-get(before,'child').center[0]).toBe(2);
   const first=edit(p,'base',{lengthIn:6},1);
   expect(get(analyze(first),'base-2').size[0]).toBe(4);
   expect(get(analyze(first),'base').size[0]).toBe(6);
   expect(get(analyze(p),'base-2').size[0]).toBe(4);
 });
});
