import {it,expect} from 'vitest';
import {createEmptyProject} from '../src/engine/templates';
import {applyOperations} from '../src/engine/operations';
import {analyzeWithoutSearch} from '../src/engine/analyzeCore';
import {buildDefaultCatalog} from '../src/engine/catalog';
it('actual hinged fold changes a measured doorway envelope without changing stock',()=>{
 let p=applyOperations(createEmptyProject({name:'transport'}),[{op:'addComponent',type:'composed.assembly',name:'small wing',placement:{x:60,y:0,z:60,rotY:0}}]).project;
 const n=p.design.nodes[0];
 p=applyOperations(p,[{op:'addComposedPrimitive',nodeId:n.id,primitive:{id:'leaf',name:'leaf',kind:'panel',lengthIn:24,widthIn:20,thicknessIn:.75,centerIn:[12,36,0],motion:{kind:'door',pivotOffsetIn:[-12,0,0],pivotAxisIn:[0,0,1],hingeSign:-1,angleDeg:90}}}]).project;
 const a=analyzeWithoutSearch(p,[],buildDefaultCatalog()); const id=a.scene.motions[0].id;
 p=applyOperations(p,[{op:'addConstraint',constraint:{kind:'hard',key:'transportOpeningCases',label:'synthetic measured door',source:'system',value:[
 {nodeId:n.id,label:'open',widthIn:12,heightIn:30,clearanceIn:.5,openingYawDeg:0,poses:[{motionId:id,t:0}]},
 {nodeId:n.id,label:'folded',widthIn:12,heightIn:30,clearanceIn:.5,openingYawDeg:0,poses:[{motionId:id,t:1}]}
 ]}}]).project;
 const b=analyzeWithoutSearch(p,[],buildDefaultCatalog()); expect(b.issues.find(x=>x.data?.caseLabel==='open')?.code).toBe('transport.blocked');expect(b.issues.find(x=>x.data?.caseLabel==='folded')?.code).toBe('transport.screened');expect(b.scene.parts.map(x=>x.stock)).toEqual(a.scene.parts.map(x=>x.stock));
});
