import {describe,it,expect} from 'vitest';
import {createEmptyProject,createProjectFromBlueprint} from '../src/engine/templates';
import {applyOperations} from '../src/engine/operations';
import {analyzeWithoutSearch} from '../src/engine/analyzeCore';
import {buildDefaultCatalog,defaultInventory} from '../src/engine/catalog';
import {diffStates,formatDiff} from '../src/engine/diff';
import {generateAlternatives} from '../src/engine/alternatives';
import type {ValidationIssue,Project} from '../src/engine/types';
const inventory=defaultInventory(),catalog=buildDefaultCatalog();
const analysis=(p:Project)=>analyzeWithoutSearch(p,inventory,catalog);
describe('R8 decision summaries and novice alternatives',()=>{
 it('reports the exact changed composed part and derived cut need instead of [object Object], without meaningless unchanged counts',()=>{
  let p=applyOperations(createEmptyProject({name:'Guide decision'}),[{op:'addComponent',type:'composed.assembly',name:'Small rack',placement:{x:100,y:0,z:100,rotY:0}}]).project;
  const nodeId=p.design.nodes[0].id;
  p=applyOperations(p,[{op:'addComposedPrimitive',nodeId,primitive:{kind:'board',id:'rail-a',name:'Rail A',nominal:'2x4',lengthIn:24,centerIn:[0,6,0]}}]).project;
  const q=applyOperations(p,[{op:'updateComposedPrimitive',nodeId,primitiveId:'rail-a',patch:{lengthIn:31}}]).project;
  const a=analysis(p),b=analysis(q);
  const diff=formatDiff(diffStates({project:p,analysis:a},{project:q,analysis:b}),true);
  expect(diff).toMatch(/Rail A.*lengthIn: 24 → 31/);expect(diff).not.toContain('[object Object]');
  expect(diff).toContain('stock');expect(diff).not.toMatch(/Solid count: 1 → 1/);
  expect(formatDiff(diffStates({project:p,analysis:a},{project:p,analysis:a}),true)).toBe('No effective change.');
 });
 it('does not declare a warning resolved just because the generated issue ID moved',()=>{
  const p=createEmptyProject({name:'Stable warning test'}),a=analysis(p);
  const warn:ValidationIssue={id:'gen:2',code:'synthetic.width',severity:'warning',category:'geometry',title:'Check clearance',message:'Opening is not measured',nodeId:'component-a'};
  const old={...a,issues:[warn]},next={...a,issues:[{...warn,id:'gen:3'}]};
  const d=diffStates({project:p,analysis:old},{project:p,analysis:next});
  expect(d.checks).toHaveLength(0);
 });
 it('alternative clears survive JSON transport rather than disappearing as undefined patch fields',()=>{
  const p=createProjectFromBlueprint({blueprintId:'connection.joist-hanger'});
  const c=p.connections![0];
  c.fasteners={...c.fasteners,faceKey:'synthetic-old-fastener'} as any;
  const op={op:'setConnectionIntent',intentId:c.id,patch:{schedulePreference:'screws'},clearFasteners:true};
  const next=applyOperations(p,JSON.parse(JSON.stringify([op]))).project;
  expect(next.connections![0].fasteners).toBeUndefined();
  const floor=createProjectFromBlueprint({blueprintId:'detail.floor-buildup'}),layer=floor.buildUp!.layers[0];
  layer.productKey='old-product';
  const edited=applyOperations(floor,JSON.parse(JSON.stringify([{op:'setBuildUpLayer',layerId:layer.id,patch:{thicknessIn:0.5,source:'assumed',productKey:''}}]))).project;
  expect(edited.buildUp!.layers[0].productKey).toBeUndefined();
 });
 it('no claimed owned-caster option when no such inventory exists',()=>{
  const p=createProjectFromBlueprint({blueprintId:'workbench.modular'});const actualInventory=inventory.filter(i=>i.itemKey!=='caster-4.5in-owned');
  const a=analyzeWithoutSearch(p,actualInventory,catalog);
  const alts=generateAlternatives(p,a,actualInventory,catalog);
  expect(alts.some(x=>x.id==='bench-caster-4.5in-owned')).toBe(false);
 });
});
