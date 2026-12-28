import { describe, expect, it } from 'vitest';
import { createEmptyProject } from '../src/engine/templates';
import { buildDefaultCatalog } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { applyOperations, type Operation } from '../src/engine/operations';
import type { Project, PurchaseCatalogItem } from '../src/engine/types';
import { createRound6BenchExample } from '../src/engine/round6Examples';

const catalog = buildDefaultCatalog();
const run = (p: Project, cat = catalog) => analyzeWithoutSearch(p, [], cat);
const op = (p: Project, ...ops: Operation[]) => applyOperations(p, ops).project;
const make = () => op(createEmptyProject({ name: 'Measured access test' }),
  { op: 'setSpace', patch: { width: 200, depth: 200, height: 100 } },
  { op: 'addComponent', type: 'composed.assembly', name: 'Test cabinet', placement: { x: 100, y: 0, z: 100, rotY: 0 } });
const nodeId = (p: Project) => p.design.nodes.find(n => n.type === 'composed.assembly')!.id;
const add = (p: Project, ...primitives: Record<string, unknown>[]) => op(p, ...primitives.map(primitive => ({ op: 'addComposedPrimitive', nodeId: nodeId(p), primitive }) as Operation));
const change = (p: Project, primitiveId: string, patch: Record<string, unknown>) => op(p, { op: 'updateComposedPrimitive', nodeId: nodeId(p), primitiveId, patch });
const profile = { name: 'measured compact', reachIn: 4, bodyLengthIn: 4, bodyWidthIn: 2, bodyHeightIn: 2, bitDiameterIn: 0.25, chuckDiameterIn: 0.8, chuckLengthIn: 1, batteryPresent: false, handSizeIn: [0.5, 0.6, 0.5], handOffsetIn: [1.4, 0, 3], bothHandsRequired: false, withdrawalIn: 1 };
const profiles = (p: Project, ...values: unknown[]) => op(p, { op: 'addConstraint', constraint: { kind: 'hard', key: 'drillAccessProfiles', label: 'Measured tool profiles', value: values as any, source: 'user' } });
const backing = { id: 'backing', name: 'Exact substrate panel', kind: 'panel', lengthAxis: 'x', thicknessAxis: 'z', lengthIn: 6, widthIn: 6, thicknessIn: .75, centerIn: [0, 30, -.375], installOrder: 10 };
const mount = { id: 'mount', name: 'Actual mounting fastener', kind: 'bought', itemKey: 'utility-hinge-pair', qty: 1, group: 'mount', mountPointIn: [0, 30, 0], drillAxis: [0, 0, 1], mountTarget: 'backing', fastenerLengthIn: 1, fastenerHeadDiameterIn: .3, installOrder: 20 };
const block = (id: string, centerIn: number[], sizeIn: number[], installOrder = 15, rotY = 0) => ({ id, name: id, kind: 'reference', centerIn, sizeIn, group: 'mount', installOrder, rotY });
const drill = (p: Project) => run(p).issues.filter(i => /^composed\.drill/.test(i.code));
const issue = (p: Project, code: string) => run(p).issues.find(i => i.code === code);

// Through the public typed edit + authoritative analysis path; these are
// geometry and order screens, not actual tool/manufacturer approvals.
describe('Round 7 segmented drill boxes and exact installation order', () => {
  it('clears a narrow bit through a slot while the legacy body-width reach falsely blocks', () => {
    const base = add(make(), backing, mount, block('narrow-slot-side', [.8,30,2], [.5,1,.75]));
    const explicit = profiles(base, profile);
    expect(drill(explicit).some(i => i.code === 'composed.drill-access-clear' && i.severity === 'pass')).toBe(true);
    expect(drill(explicit).some(i => i.code === 'composed.drill-access-blocked')).toBe(false);
    const legacy = profiles(base, { name: 'legacy', reachIn: 4, bodyWidthIn: 2, bodyHeightIn: 2, bodyLengthIn: 4 });
    expect(issue(legacy,'composed.drill-access-blocked')?.message).toMatch(/narrow-slot-side.*legacy conservative/);
    expect(issue(legacy,'composed.drill-unknown')?.message).toMatch(/measured bit\/chuck/);
  });

  it('distinguishes drivers of equal reach by actual body width and retains both hand results', () => {
    const p = profiles(add(make(), backing, mount, block('wide-driver-blocker',[1.7,30,7],[.5,.6,.5])), profile, { ...profile, name:'measured large', bodyWidthIn:4 });
    const finding = issue(p, 'composed.drill-access-tool-dependent');
    expect(finding?.message).toMatch(/measured large blocked by wide-driver-blocker.*body/);
    expect(finding?.message).toMatch(/measured compact/);
    const result = JSON.parse(String(finding?.data?.resultDetails));
    expect(result[0].clearHands).toEqual(['left','right']);
    expect(result[0].blocked).toBe(false);
  });

  it('recognizes same-group equal-order obstructions, and applies a substrate-dependent earlier order in the real step list', () => {
    // Distinct physical part, not a hidden reference or same-group exemption.
    const enclosure = { id:'late-panel', name:'Installed enclosure', kind:'panel', lengthAxis:'x', thicknessAxis:'z', lengthIn:2, widthIn:2, thicknessIn:.75, centerIn:[0,30,2], group:'mount', installOrder:20 };
    const initial = profiles(add(make(),backing,mount,enclosure),profile);
    const blocked = issue(initial,'composed.drill-access-blocked');
    expect(blocked?.message).toMatch(/Installed enclosure.*bit/);
    expect(blocked?.data?.suggestedInstallOrder).toBe(19);
    const preview = JSON.parse(String(blocked?.data?.previewOperation)) as Operation;
    const repaired = op(initial, preview);
    const final = run(repaired);
    expect(final.issues.some(i => i.code==='composed.drill-access-blocked')).toBe(false);
    expect(final.issues.some(i => i.code==='composed.drill-access-clear' && i.severity==='pass')).toBe(true);
    const mountStep = final.scene.steps.findIndex(s=>s.id.endsWith(':cmp-step-mount'));
    const backingStep = final.scene.steps.findIndex(s=>s.id.endsWith(':cmp-step-backing'));
    const lateStep = final.scene.steps.findIndex(s=>s.id.endsWith(':cmp-step-late-panel'));
    expect(backingStep).toBeLessThan(mountStep); expect(mountStep).toBeLessThan(lateStep);
    expect(final.scene.steps[mountStep].dependsOn.some(id=>id.endsWith(':cmp-step-backing'))).toBe(true);
    // Later installed member truly omitted until that explicit step, not from final geometry.
    expect(final.scene.solids.some(s=>s.id.endsWith(':cmp-s-late-panel'))).toBe(true);
  });

  it('keeps a blocking member that the substrate itself depends on', () => {
    const p=profiles(add(make(), {...backing,installOrder:5}, {...mount,installOrder:20}, block('fixed-blocker',[0,30,2],[1,1,1],0)),profile);
    expect(issue(p,'composed.drill-access-blocked')?.data?.suggestedInstallOrder).toBeUndefined();
  });

  it('checks diagonal approaches against rotated obstacles and the declared mounted face', () => {
    const a=Math.SQRT1_2;
    const p=profiles(add(make(), {...backing,centerIn:[-.375*a,30,-.375*a],rotY:45}, {...mount,drillAxis:[a,0,a]}, block('diagonal-obstacle',[2*a,30,2*a],[.7,.7,.7],15,33)),profile);
    expect(issue(p,'composed.drill-access-blocked')?.message).toMatch(/diagonal-obstacle.*bit/);
    const free=change(p,'diagonal-obstacle',{centerIn:[5,30,0]});
    expect(issue(free,'composed.drill-access-clear')?.severity).toBe('pass');
    const invalid=change(free,'mount',{mountPointIn:[.1,30,.1]});
    expect(issue(invalid,'composed.drill-unknown')?.message).toMatch(/mount point on declared substrate face/);
    expect(issue(invalid,'composed.drill-access-clear')?.severity).not.toBe('pass');
  });

  it('does not ignore parked vehicles, other assemblies, visual references or physical bounds', () => {
    const p=profiles(add(make(),backing,mount),profile);
    const existing = op(p, { op:'addExistingObject', object:{name:'Parked vehicle',category:'Vehicle',x:100,y:29.5,z:102,width:.8,height:1,depth:1,rotY:35,referenceOnly:true,clearance:{front:0,back:0,left:0,right:0,top:0}} });
    expect(issue(existing,'composed.drill-access-blocked')?.message).toMatch(/Parked vehicle/);
    const visual=add(p,{...block('visual-only-obstacle',[0,30,2],[.8,1,1]),visualOnly:true});
    expect(issue(visual,'composed.drill-access-blocked')?.message).toMatch(/visual-only-obstacle/);
    let another=op(p,{op:'addComponent',type:'composed.assembly',name:'Other cabinet',placement:{x:100,y:0,z:100,rotY:0}});
    const second=another.design.nodes[another.design.nodes.length-1].id;
    another=op(another,{op:'addComposedPrimitive',nodeId:second,primitive:block('other-node-obstacle',[0,30,2],[.8,1,1],99)});
    expect(issue(another,'composed.drill-access-blocked')?.message).toMatch(/other-node-obstacle/);
    const edge=op(p,{op:'setNodePlacement',nodeId:nodeId(p),patch:{z:197}});
    expect(issue(edge,'composed.drill-access-blocked')?.message).toMatch(/back wall/);
  });

  it('checks insertion, measured extension, both hands and the straight withdrawal path', () => {
    const p=add(make(),backing,mount);
    const screw=profiles(add(p,block('fastener-head-block',[.26,30,.5],[.1,.5,.2])),{...profile,bitDiameterIn:.1});
    const grown=change(screw,'mount',{fastenerHeadDiameterIn:.5});
    expect(issue(grown,'composed.drill-access-blocked')?.message).toMatch(/fastener insertion/);
    const extension=profiles(add(p,block('extension-block',[.25,30,4.6],[.2,.5,.2])),{...profile,bitDiameterIn:.1,extensionLengthIn:1,extensionDiameterIn:.5});
    expect(issue(extension,'composed.drill-access-blocked')?.message).toMatch(/bit extension/);
    const one=profiles(add(p,block('left-hand-only',[-1.4,30,8],[.4,.4,.4])),profile);
    expect(issue(one,'composed.drill-access-clear')?.message).toMatch(/right hand/);
    const both=profiles(add(p,block('left-hand-required',[-1.4,30,8],[.4,.4,.4])),{...profile,bothHandsRequired:true});
    expect(issue(both,'composed.drill-access-blocked')?.message).toMatch(/left hand/);
    const withdrawn=profiles(add(p,block('withdrawal-obstacle',[0,30,9.7],[.5,.5,.3])),profile);
    expect(issue(withdrawn,'composed.drill-access-blocked')?.message).toMatch(/withdrawal\/approach/);
  });

  it('keeps unknown or unpositioned obstacle geometry unresolved and cannot infer tool clearance', () => {
    const base=profiles(add(make(),backing,mount),profile);
    const raw = structuredClone(base) as any;
    raw.design.nodes[0].params.primitives.push({id:'bad-obstacle',kind:'reference',name:'Unknown obstacle',sizeIn:[NaN,1,1],centerIn:[0,30,2]});
    expect(issue(raw,'composed.drill-unknown')?.message).toMatch(/unresolved obstacle or scene geometry/);
    expect(issue(raw,'composed.drill-access-clear')?.severity).not.toBe('pass');
  });
});

describe('Round 7 typed motion hardware identity and accessories', () => {
  const drawer = { id:'drawer-part', name:'Drawer motion', kind:'panel', role:'drawer', lengthIn:8, widthIn:8, thicknessIn:.75, centerIn:[0,20,0], group:'drawer', motion:{kind:'drawer',direction:[0,0,1],travelIn:4} };
  const runner = { id:'runner', name:'Runner', kind:'bought', itemKey:'drawer-slide-18', group:'drawer', qty:1 };
  const check = (p:Project,cat=catalog) => run(p,cat).issues;
  it('accepts exact family/group pairing, rejects suffix, renamed item, unit and substitution', () => {
    const base=add(make(),drawer,runner);
    expect(check(base).some(i=>i.code==='composed.motion-hardware-missing')).toBe(false);
    expect(check(change(base,'runner',{group:'rawer'})).some(i=>i.code==='composed.motion-hardware-missing')).toBe(true);
    expect(check(change(base,'runner',{itemKey:'drawer-pull',name:'Runner hinge pair'})).some(i=>i.code==='composed.motion-hardware-missing')).toBe(true);
    expect(check(change(base,'runner',{unit:'each'})).some(i=>i.code==='composed.hardware-quantity-invalid')).toBe(true);
    const substitution=op(base,{op:'substituteCatalogItem',requestedKey:'drawer-slide-18',substituteKey:'drawer-slide-20'});
    expect(check(substitution).some(i=>i.code==='composed.hardware-substitute-incompatible')).toBe(true);
    const missing=op(base,{op:'substituteCatalogItem',requestedKey:'drawer-slide-18',substituteKey:'unknown-runner'});
    expect(check(missing).some(i=>i.code==='composed.hardware-identity-invalid')).toBe(true);
  });
  it('requires left and right matching family and nominal length, not two left items', () => {
    const sample=catalog.find(x=>x.itemKey==='drawer-slide-18')!;
    const makeSide=(handedness:'left'|'right',length=18):PurchaseCatalogItem=>({...sample,itemKey:`side-${handedness}-${length}`,unit:'each',packQty:1,motionHardware:{role:'runner',family:'test-pair',sellUnit:'each',handedness,nominalLengthIn:length,evidence:'planning-reference'}});
    const cat=[...catalog,makeSide('left'),makeSide('right'),makeSide('right',20)];
    const base=add(make(),drawer,{...runner,itemKey:'side-left-18',qty:2});
    expect(check(base,cat).some(i=>i.code==='composed.motion-hardware-missing')).toBe(true);
    const paired=add(change(base,'runner',{qty:1}),{...runner,id:'runner-right',itemKey:'side-right-18'});
    expect(check(paired,cat).some(i=>i.code==='composed.motion-hardware-missing')).toBe(false);
    expect(check(change(paired,'runner-right',{itemKey:'side-right-20'}),cat).some(i=>i.code==='composed.motion-hardware-missing')).toBe(true);
  });
  it('requires documented left/right locking devices and per-pair plate quantity in exact groups', () => {
    const b=createRound6BenchExample();
    const needs=check(b).filter(i=>i.code==='composed.hardware-dependency-unresolved');
    expect(needs.some(i=>/locking-device \(left\): 0\/1 each/.test(i.message))).toBe(true);
    expect(needs.some(i=>/mounting-plate \(universal\): 0\/4 each/.test(i.message))).toBe(true);
    const added=add(b,
      {id:'lock-left',name:'Left locking device',kind:'bought',itemKey:'blum-tandem-lock-left',qty:1,group:'drawer'},
      {id:'lock-right',name:'Right locking device',kind:'bought',itemKey:'blum-tandem-lock-right',qty:1,group:'rawer'},
      {id:'plates',name:'Hinge plates',kind:'bought',itemKey:'blum-clip-plate-173h7100',qty:2,group:'door'});
    expect(check(added).filter(i=>i.code==='composed.hardware-dependency-unresolved')).toHaveLength(2);
    const fixed=change(change(added,'lock-right',{group:'drawer'}),'plates',{qty:4});
    expect(check(fixed).some(i=>i.code==='composed.hardware-dependency-unresolved')).toBe(false);
    expect(check(fixed).some(i=>i.code==='composed.hardware-planning-reference')).toBe(true);
    expect(run(fixed).inventory.purchases.some(x=>x.itemKey==='blum-tandem-lock-right' && x.unitPrice===null)).toBe(true);
  });
});

describe('Round 7 composed placement and measured slope', () => {
  it('checks actual world transform for nested reusable assembly copies', async () => {
    const { createLibrarySnapshot } = await import('../src/engine/library');
    const source=profiles(add(make(),backing,mount,block('nested-obstacle',[0,30,2],[1,1,1])),profile);
    const lib=createLibrarySnapshot(source,run(source),{nodeIds:[nodeId(source)],name:'Saved drilled assembly'});
    let destination=profiles(op(createEmptyProject({name:'Nested test'}),{op:'setSpace',patch:{width:200,depth:200,height:120}}),profile);
    destination=op(destination,{op:'insertAssembly',libraryItem:lib,x:80,y:10,z:90,rotY:45,name:'Nested copy'});
    const first=run(destination).issues.find(i=>i.code==='composed.drill-access-blocked');
    expect(first?.message).toMatch(/nested-obstacle/);
    expect(first?.componentId).not.toBe(first?.rootNodeId);
    expect(first?.rootNodeId).toBe(destination.design.nodes[0].id);
  });
  it('computes two-axis slope range and refuses a screw renamed as a leveling foot', () => {
    const top = { id:'top',name:'Top footprint',kind:'panel',role:'top',lengthIn:10,widthIn:20,thicknessIn:.75,centerIn:[0,30,0] };
    let p=add(make(),top,{id:'foot',name:'Leveling foot set',kind:'bought',itemKey:'leveling-foot-set4',qty:1});
    p=op(p,
      {op:'addConstraint',constraint:{kind:'hard',key:'floorSlopeXPct',label:'Measured X slope',value:-2,source:'user'}},
      {op:'addConstraint',constraint:{kind:'hard',key:'floorSlopeZPct',label:'Measured Z slope',value:1,source:'user'}},
      {op:'addConstraint',constraint:{kind:'hard',key:'levelingRangeIn',label:'Declared adjustment',value:.3,source:'user'}});
    expect(issue(p,'composed.slope-leveling-range')?.data?.requiredAdjustmentIn).toBeCloseTo(.4,6);
    expect(issue(change(p,'foot',{itemKey:'drawer-pull'}),'composed.slope-missing-leveling')).toBeTruthy();
  });
});

// Fixture bytes were emitted from the untouched private Round 6 review source
// buildDefaultCatalog before this development change. Keep those actual rows,
// not synthetic current rows with metadata removed.
describe('Round 7 catalog migration of earlier workspaces',()=> {
  it('enriches actual old sample rows, preserves edits, initializes new accessory keys and survives reopen', async()=>{
    const fs=await import('node:fs'); const os=await import('node:os'); const path=await import('node:path');
    const { Store }=await import('../src/server/store');
    const original=JSON.parse(fs.readFileSync(new URL('./fixtures/round6-hardware-catalog.json',import.meta.url),'utf8')) as PurchaseCatalogItem[];
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bw-round7-catalog-'));
    const oldExports=process.env.BUILDWORKS_EXPORTS_DIR;
    process.env.BUILDWORKS_EXPORTS_DIR=path.join(dir,'exports');
    try {
      const store=new Store(dir,{dataDir:path.join(dir,'data')});
      const edited={...original.find(i=>i.itemKey==='drawer-slide-18')!,source:'edited' as const,price:88.12};
      const changedSample={...original.find(i=>i.itemKey==='side-mount-runner-18')!,packQty:3};
      const custom = {...original[0],itemKey:'custom-private-row',name:'User source',source:'imported' as const};
      store.state.catalog=[...original.filter(i=>i.itemKey!==edited.itemKey&&i.itemKey!==changedSample.itemKey),edited,changedSample,custom];
      const bench=createRound6BenchExample();store.state.projects.push(bench);
      store.save();
      const reopened=new Store(dir,{dataDir:path.join(dir,'data')});
      const originalRow=original.find(i=>i.itemKey==='blum-clip-top-155-71b7550')!;
      const migrated=reopened.state.catalog.find(i=>i.itemKey===originalRow.itemKey)!;
      expect(migrated.motionHardware?.family).toBe('blum-clip-top-155');
      expect(migrated.productNumber).toBe('71B7550');
      expect(migrated.price).toBe(originalRow.price);
      expect(reopened.state.catalog.find(i=>i.itemKey===edited.itemKey)).toEqual(edited);
      expect(reopened.state.catalog.find(i=>i.itemKey===changedSample.itemKey)).toEqual(changedSample);
      expect(reopened.state.catalog.find(i=>i.itemKey===custom.itemKey)).toEqual(custom);
      expect(reopened.state.catalog.find(i=>i.itemKey==='blum-tandem-lock-left')?.price).toBeNull();
      reopened.save();
      const restored=new Store(dir,{dataDir:path.join(dir,'data')});
      expect(restored.state.catalog).toEqual(reopened.state.catalog);
      expect(restored.state.projects.find(p=>p.id===bench.id)?.design).toEqual(bench.design);
    } finally { if(oldExports===undefined)delete process.env.BUILDWORKS_EXPORTS_DIR;else process.env.BUILDWORKS_EXPORTS_DIR=oldExports;fs.rmSync(dir,{recursive:true,force:true}); }
  });
});

it('does not defer a physical reference that has only a numerical install order and no real install step',()=>{
 const p=profiles(add(make(),backing,mount,block('permanent-obstacle',[0,30,2],[.5,1,1],99)),profile);
 const blocked=issue(p,'composed.drill-access-blocked');
 expect(blocked?.message).toMatch(/permanent-obstacle/);
 expect(blocked?.data?.suggestedInstallOrder).toBeUndefined();
 expect(issue(p,'composed.drill-access-clear')).toBeUndefined();
});
