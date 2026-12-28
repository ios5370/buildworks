import {it,expect} from 'vitest';
import {createEmptyProject} from '../src/engine/templates';
import {applyOperations} from '../src/engine/operations';
import {defaultsFor} from '../src/engine/components';
it('multiple empty composed assemblies own independent nested defaults and repeated local IDs',()=>{
 let p=applyOperations(createEmptyProject({name:'two assemblies'}),[{op:'addComponent',type:'composed.assembly',name:'Left'},{op:'addComponent',type:'composed.assembly',name:'Right'}]).project;
 const [a,b]=p.design.nodes;expect(a.params.primitives).not.toBe(b.params.primitives);
 const leg={id:'leg',name:'Leg',kind:'board',nominal:'2x4',lengthIn:20};
 p=applyOperations(p,[{op:'addComposedPrimitive',nodeId:a.id,primitive:leg},{op:'addComposedPrimitive',nodeId:b.id,primitive:{...leg,lengthIn:30}}]).project;
 expect((p.design.nodes[0].params.primitives as any[])[0].lengthIn).toBe(20);
 expect((p.design.nodes[1].params.primitives as any[])[0].lengthIn).toBe(30);
 expect(defaultsFor('composed.assembly').primitives).toEqual([]);
 const q=applyOperations(createEmptyProject({name:'other project'}),[{op:'addComponent',type:'composed.assembly'}]).project;
 expect(q.design.nodes[0].params.primitives).toEqual([]);
});
