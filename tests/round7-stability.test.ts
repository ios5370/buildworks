import {it,expect} from 'vitest';
import {supportHull,supportMargin,evaluateSupportStability} from '../src/engine/stabilityScreen';
import {createEmptyProject} from '../src/engine/templates';
import {applyOperations} from '../src/engine/operations';
import {analyzeWithoutSearch} from '../src/engine/analyzeCore';
import {buildDefaultCatalog} from '../src/engine/catalog';
it('computes signed distance to convex support polygon, not bounding box',()=>{
 const h=supportHull([[0,0],[10,0],[0,10],[1,1],[0,0]]);
 expect(h.length).toBe(3);expect(supportMargin(h,[2,2])).toBeCloseTo(2);
 expect(supportMargin(h,[8,8])).toBeLessThan(0);
 expect(supportHull([[0,0],[1,1],[2,2]])).toEqual([]);
});
it('screens declared loaded extension and both slope axes through actual scene, no release',()=>{
 let p=applyOperations(createEmptyProject({name:'stability'}),[{op:'addComponent',type:'composed.assembly',name:'test bench',placement:{x:60,y:0,z:60,rotY:90}}]).project;
 const node=p.design.nodes[0];
 p=applyOperations(p,[{op:'addComposedPrimitive',nodeId:node.id,primitive:{id:'body',name:'body',kind:'board',nominal:'2x4',lengthIn:20,centerIn:[0,20,0],weightLb:20}},{op:'addConstraint',constraint:{kind:'hard',key:'supportStabilityCases',label:'synthetic cases',source:'system',value:[
 {nodeId:node.id,label:'level parked',supportPointsIn:[[-10,-10],[10,-10],[10,10],[-10,10]],floorSlopePct:[0,0],payloads:[],minimumMarginIn:1},
 {nodeId:node.id,label:'loaded projection',supportPointsIn:[[-10,-10],[10,-10],[10,10],[-10,10]],floorSlopePct:[2,-1],payloads:[{label:'synthetic extension load',weightLb:100,pointIn:[25,30,0]}],minimumMarginIn:1}
 ]}}]).project;
 const a=analyzeWithoutSearch(p,[],buildDefaultCatalog()); const results=a.issues.filter(x=>x.code.startsWith('stability.'));
 expect(results.map(x=>x.code)).toContain('stability.screened');
 expect(results.find(x=>x.code==='stability.outside-margin')?.data?.marginIn).toBeLessThan(0);expect(a.deliverables.canConstruct).toBe(false);
 const bad=structuredClone(p);(bad.constraints.find(c=>c.key==='supportStabilityCases')!.value as any[])[0].supportPointsIn=[[0,0],[1,1],[2,2]];
 expect(evaluateSupportStability(bad,a.scene).some(x=>x.code==='stability.unverified')).toBe(true);
});
