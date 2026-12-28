import { expect, it } from 'vitest';
import {createEmptyProject} from '../src/engine/templates';
import {createRound6BenchExample} from '../src/engine/round6Examples';
import {applyOperations} from '../src/engine/operations';
import {analyzeWithoutSearch as analyze} from '../src/engine/analyzeCore';
import {buildDefaultCatalog} from '../src/engine/catalog';
const cat=buildDefaultCatalog();
const p=applyOperations(createEmptyProject({name:'probe'}),[{op:'addComponent',type:'composed.assembly',name:'join',placement:{x:60,y:0,z:60,rotY:0}}]).project;
function assemble(...parts:Record<string,unknown>[]) {
 return applyOperations(p,parts.map(x=>({op:'addComposedPrimitive' as const,nodeId:p.design.nodes[0].id,primitive:{name:x.id,...x}}))).project;
}
const base={id:'base',kind:'board',nominal:'2x4',lengthIn:30,centerIn:[0,5,0]};
it('flush attachment and depth-axis panel match stock',()=>{
 const a=analyze(assemble(base,{id:'cap',kind:'panel',lengthAxis:'z',thicknessIn:.75,lengthIn:24,widthIn:10,attach:{to:'base',face:'top'}}),[],cat);
 const [b,c]=a.scene.solids;
 expect(c.center[1]-c.size[1]/2).toBeCloseTo(b.center[1]+b.size[1]/2,8);
 const stock=a.scene.parts[1].stock;
 expect([stock.width,stock.length].sort((a,b)=>a-b)).toEqual([10,24]);
});
it('rejects ambiguous instances and unrecognized stock',()=>{
 expect(()=>assemble({...base,nominal:'not-a-board'})).toThrow(/nominal/);
 expect(()=>assemble({...base,pattern:{axis:'x',count:2,pitchIn:32}},{...base,id:'base-2'})).toThrow(/Duplicate/);
});
it('rejects suffix-only hardware associations and retains release hold',()=>{
 const b=createRound6BenchExample();
 const node=b.design.nodes.find(n=>n.type==='composed.assembly')!;
 const edited=applyOperations(b,[{op:'updateComposedPrimitive',nodeId:node.id,primitiveId:'runner-undermount',patch:{group:'rawer'}}]).project;
 const a=analyze(edited,[],cat);
 expect(a.issues.some(i=>i.code==='composed.motion-hardware-missing')).toBe(true);
 expect(a.readiness?.find(r=>r.label==='Assembly')?.state).toBe('blocked');
});
