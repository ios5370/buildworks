import {describe,it,expect} from 'vitest';
import {poseSolid,poseOf,rotateAroundAxis,findMaxVerifiedPose} from '../src/engine/mechanisms';
import {solidCorners,rotateYXZ} from '../src/engine/geometry';
import {createEmptyProject} from '../src/engine/templates';
import {applyOperations} from '../src/engine/operations';
import {analyzeWithoutSearch} from '../src/engine/analyzeCore';
import {buildDefaultCatalog} from '../src/engine/catalog';
import type {Solid,Motion,Vec3} from '../src/engine/types';
const base={id:'leaf',center:[12,0,0],size:[24,.75,20],rotX:0,rotY:0,rotZ:0} as Solid;
const hinge={id:'fold',poseKind:'rotateAxis',pivotWorld:[0,0,0],pivotAxisWorld:[0,0,1],maxAngleDeg:90,hingeSign:-1,movingSolidIds:['leaf']} as Motion;
describe('Round 7 fixed-axis pose',()=>{
 it('folds a horizontal leaf down about a Z edge rather than turning it like a door',()=>{
  const folded=poseSolid(base,hinge,1);
  expect(folded.center[0]).toBeCloseTo(0,8); expect(folded.center[1]).toBeCloseTo(-12,8);
  expect(folded.rotZ).toBeCloseTo(-90,8); expect(poseOf(hinge,1).kind).toBe('rotateAxis');
  const expected=solidCorners(base).map(v=>rotateAroundAxis(v,[0,0,1],-90));
  const actual=solidCorners(folded); expected.forEach((v,i)=>v.forEach((c,j)=>expect(actual[i][j]).toBeCloseTo(c,8)));
 });
 it('composes rotation on an arbitrary angled solid and transformed hinge',()=>{
  const s={...base,center:[6,10,-2] as Vec3,rotX:27,rotY:41,rotZ:19};
  const m={...hinge,pivotWorld:[2,4,5] as Vec3,pivotAxisWorld:[1,2,3] as Vec3,hingeSign:1 as const,maxAngleDeg:53};
  const p=poseSolid(s,m,1); const expected=solidCorners(s).map(c=>{
   const rel:Vec3=[c[0]-2,c[1]-4,c[2]-5];const r=rotateAroundAxis(rel,[1,2,3],53);return [r[0]+2,r[1]+4,r[2]+5];
  });
  solidCorners(p).forEach((c,i)=>c.forEach((v,j)=>expect(v).toBeCloseTo(expected[i][j],7)));
  expect(()=>poseSolid(s,{...m,pivotAxisWorld:[0,0,0]},1)).toThrow(/pivot\/axis/);
 });
 it('uses the fixed-axis geometry through actual composed operations and assembly yaw',()=>{
  let p=applyOperations(createEmptyProject({name:'fold axis'}),[{op:'addComponent',type:'composed.assembly',name:'leaf',placement:{x:60,y:0,z:60,rotY:90}}]).project;
  const n=p.design.nodes[0];
  p=applyOperations(p,[{op:'addComposedPrimitive',nodeId:n.id,primitive:{id:'leaf',name:'Folding leaf',kind:'panel',lengthIn:24,widthIn:20,thicknessIn:.75,centerIn:[12,36,0],motion:{kind:'door',pivotOffsetIn:[-12,0,0],pivotAxisIn:[0,0,1],hingeSign:-1,angleDeg:90}}}]).project;
  const a=analyzeWithoutSearch(p,[],buildDefaultCatalog()); const motion=a.scene.motions[0];const leaf=a.scene.solids.find(s=>motion?.movingSolidIds.includes(s.id))!;
  expect(motion?.poseKind).toBe('rotateAxis'); expect(motion?.pivotAxisWorld?.[0]).toBeCloseTo(1,8);
  expect(poseSolid(leaf,motion,1).center[1]).toBeCloseTo(24,8);
 });
});

it('door-first access rejects a mid-travel obstruction even if endpoints are clear',async()=>{
 const {evaluateSequencedAccess,evaluateMotionPose}=await import('../src/engine/mechanisms');
 let p=applyOperations(createEmptyProject({name:'midpath'}),[{op:'addComponent',type:'composed.assembly',name:'fixture',placement:{x:60,y:0,z:60,rotY:0}}]).project;
 const n=p.design.nodes[0];
 p=applyOperations(p,[
  {op:'addComposedPrimitive',nodeId:n.id,primitive:{id:'door',name:'door control',kind:'reference',sizeIn:[2,2,2],centerIn:[-20,10,0],motion:{kind:'door',pivotOffsetIn:[1,0,0],angleDeg:90}}},
  {op:'addComposedPrimitive',nodeId:n.id,primitive:{id:'tray',name:'tray',kind:'reference',sizeIn:[2,2,2],centerIn:[0,10,0],motion:{kind:'container',direction:[1,0,0],travelIn:20}}},
  {op:'addComposedPrimitive',nodeId:n.id,primitive:{id:'obstacle',name:'midpoint obstacle',kind:'reference',sizeIn:[2,2,2],centerIn:[10,10,0]}}
 ]).project;
 const a=analyzeWithoutSearch(p,[],buildDefaultCatalog()),door=a.scene.motions.find(x=>x.kind==='door')!,tray=a.scene.motions.find(x=>x.kind==='container')!;
 expect(evaluateMotionPose(p,a.scene,tray.id,1,{otherMotionId:door.id,otherT:1}).clear).toBe(true);
 const sequence=evaluateSequencedAccess(p,a.scene,tray.id,door.id);
 expect(sequence.sequenceExists).toBe(false);expect(sequence.stages[1].t).toBeGreaterThan(0);expect(sequence.stages[1].t).toBeLessThan(1);
});
