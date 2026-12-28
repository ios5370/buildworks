import { describe, expect, it } from 'vitest';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { applyOperations } from '../src/engine/operations';
import { defaultInventory, buildDefaultCatalog } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { buildFabricationManifest } from '../src/engine/fabricationManifest';
import { auditFabricationPacket } from '../src/audit/fabricationAudit';
import { verifyInstalledRoofContact } from '../src/engine/roofInstalled';
import { renderRafterTemplateHtml } from '../src/engine/roofDrawings';
import { computeRoofModel, roofDeckDepthFor, roofInputFromShedParams } from '../src/engine/roofGeometry';

const inv = defaultInventory(), cat = buildDefaultCatalog();
function setup(patch: Record<string,any> = {}) {
  const base = createProjectFromBlueprint({ blueprintId:'shed.gable', name:'Round 7 roof' });
  const nodeId = base.design.nodes[0].id;
  const p = applyOperations(base, Object.entries(patch).map(([key,value]) => ({op:'setNodeParam',nodeId,key,value})) as any).project;
  const a = analyzeWithoutSearch(p,inv,cat);
  return { p,a,nodeId, roof:a.roof!, manifest:buildFabricationManifest(p,a) };
}
const corrected = {ridgeNominal:'2x8',depth:143.875,roofSeamSupport:'align-seams'};
const clone = <T,>(x:T):T => structuredClone(x);
const audit = (c: ReturnType<typeof setup>, manifest=c.manifest) => auditFabricationPacket({manifest,projectJson:{project:c.p},shoppingCsv:''} as any);
describe('R7 physical roof fit, stock dimensions and independent evidence',() => {
  it('holds the default 5.500 over 5.669 in ridge without discarding planning',()=>{
    const d=setup(); expect(d.roof.ridge.contactDepthIn).toBeCloseTo(5.5,8);
    expect(d.roof.ridge.requiredFaceDepthIn).toBeCloseTo(5.6692702352,8);
    expect(d.roof.readiness.ready).toBe(false);
    expect(d.roof.readiness.blocks.some(x=>x.code==='roof.ridge-face-insufficient')).toBe(true);
    expect(d.roof.checks.find(x=>x.code==='roof.ridge-face-insufficient')?.data?.suggestedStockKey).toBe('lumber-2x8-96');
    expect(renderRafterTemplateHtml(d.p,d.a)).toContain('data-rafter-template-held');
    expect(audit(d).issues.filter(x=>x.severity==='error')).toEqual([]);
  });
  it('explicit 96×143.875 framing redesign supports actual full-width panels, preserves 1/8 gaps and does not modify base',()=>{
    const d=setup(), c=setup(corrected);
    expect(d.roof.ridge.depthIn).toBe(5.5);
    expect(c.roof.ridge.depthIn).toBe(7.25);
    expect(c.roof.readiness.ready).toBe(true);
    expect(c.roof.deck.actualRoofDepthIn).toBe(143.875);
    expect(c.roof.deck.panelWidthIn).toBe(47.875);
    expect(c.roof.deck.gapIn).toBe(.125);
    expect(c.roof.deck.seamBacking.every(s=>s.supportedByRafter)).toBe(true);
    expect(c.roof.rafter.positionsZIn.length*2).toBe(c.roof.metrics.rafterQty);
    expect(c.roof.metrics.rafterQty).toBe(20);
    expect(audit(c).issues.filter(x=>x.severity==='error')).toEqual([]);
    const html=renderRafterTemplateHtml(c.p,c.a);
    expect(html).toContain('Calibration bar = 6 in'); expect(html).toContain('Geometry-only template');
  });
  it('actual roof contact cannot use missing rafters, shifted ridge or a rotated profile',()=>{
    const c=setup(corrected), node=c.p.design.nodes[0];
    const check=(s:typeof c.a.scene.solids)=>verifyInstalledRoofContact(c.roof,s,node.placement,c.nodeId);
    expect(check(c.a.scene.solids).ok).toBe(true);
    expect(check(c.a.scene.solids.filter(s=>s.role!=='rafter')).ok).toBe(false);
    const s=clone(c.a.scene.solids), ri=s.findIndex(x=>x.role==='rafter');
    expect(check(s.filter((_,i)=>i!==ri)).ok).toBe(false);
    s[ri].rotY=(s[ri].rotY??0)+.0625;
    expect(check(s).ok).toBe(false);
    const q=clone(c.a.scene.solids), ridge=q.find(x=>/Ridge board/i.test(x.name))!;
    ridge.center[1]+=.0625;
    expect(check(q).ok).toBe(false);
  });
  it('forged occurrence evidence cannot conceal missing physical geometry or an unsupported release',()=>{
    const c=setup(corrected), m=clone(c.manifest), ev=m.roofEvidence!;
    const gone=ev.instances.pop()!;
    m.geometry=m.geometry.filter(g=>g.solidId!==gone.solidId);
    expect(audit(c,m).issues.some(x=>x.severity==='error' && x.code.startsWith('ROOF_'))).toBe(true);
    const d=setup(), h=clone(d.manifest); h.roofEvidence!.fabricationHold={held:false,codes:[]};
    expect(audit(d,h).issues.some(x=>x.code==='ROOF_FABRICATION_HOLD_EVIDENCE')).toBe(true);
  });
  it('rotated box still has physical local section dimensions',()=>{
    const c=setup(corrected), m=clone(c.manifest);
    const g=m.geometry.find(x=>x.shape==='box' && x.partIds.length===1 && m.demands.some(d=>d.expectedSolidId===x.solidId))!;
    g.axisAligned=false; g.rotY=30; g.size[0]+=.0625;
    expect(audit(c,m).issues.some(x=>x.code==='SECTION_GEOMETRY_MISMATCH')).toBe(true);
  });
});

describe('R7 exact-panel and profile boundary matrix',()=>{
  it('does not stretch actual sheet width at projection/1/16 boundaries',()=>{
    for (const [projection,expected] of [[0,95.875],[1,143.875],[6,143.875],[12,143.875]]) {
      const c=setup({ridgeNominal:'2x8',roofOverhangEnd:projection});
      expect(c.roof.deck.actualRoofDepthIn).toBe(expected);
      expect(c.roof.deck.achievedPerEndIn).toBe((expected-96)/2);
      expect(c.roof.readiness.ready).toBe(false);
      expect(c.roof.deck.nStrips*47.875 + (c.roof.deck.nStrips-1)*.125).toBe(expected);
    }
    // The exact physical span stays intact at the former 1/16-inch forgiveness threshold.
    for(const d of [95.8125,95.875,95.9375]) {
      const b=computeRoofModel(roofInputFromShedParams({depth:d, width:96,ridgeNominal:'2x8',roofSeamSupport:'align-seams'}, {}, 9.75,105.75,95.125,d-.875));
      expect(b.deck.actualRoofDepthIn).toBe(95.875);
      expect(b.readiness.ready).toBe(d===95.875);
    }
    const base=setup(corrected);
    const p=applyOperations(base.p,[{op:'setMaterialOverride',override:{id:'alternate-width',target:'shed.sheathing', name:'Field measured panel 47.75', material:'osb', source:'field', thicknessIn:.5, actualWidthIn:47.75,actualLengthIn:95.875}}] as any).project;
    const a=analyzeWithoutSearch(p,inv,cat);
    expect(a.roof!.deck.panelWidthIn).toBe(47.75);
    expect(a.roof!.deck.actualRoofDepthIn).toBe(143.5);
    expect(a.roof!.readiness.ready).toBe(false);
    const alternate=applyOperations(base.p,[{op:'setMaterialOverride',override:{id:'catalog15-32',target:'shed.sheathing',name:'Catalog 15/32 OSB',material:'osb',source:'catalog',productKey:'sheet-osb-15-32',thicknessIn:.46875,actualWidthIn:47.875,actualLengthIn:95.875}}] as any).project;
    const aa=analyzeWithoutSearch(alternate,inv,cat);
    expect(aa.roof!.deck.actualRoofDepthIn).toBe(143.875);
    expect(aa.roof!.sheathing.thicknessIn).toBe(.46875);
    expect(aa.roof!.readiness.ready).toBe(true);
  });
  it('holds both plies independently; real ridge plies remain separately traceable',()=>{
    const d=setup({...corrected,ridgeThickness:3});
    const plies=d.manifest.roofEvidence!.ridgeSolids!;
    expect(plies).toHaveLength(2); expect(new Set(plies.map(x=>x.unitId)).size).toBe(2);
    expect(d.roof.readiness.ready).toBe(false); // engineered connection not provided
    const s=clone(d.a.scene.solids), ply=s.find(g=>g.id===plies[0].solidId)!;
    ply.center[1]+=.0625;
    expect(verifyInstalledRoofContact(d.roof,s,d.p.design.nodes[0].placement,d.nodeId).ok).toBe(false);
  });
  it('sweeps 4,800 roof geometries; crossed profiles never released and valid stock reconstruction retained',()=>{
    let n=0, crossed=0, acceptedBad=0, reconstructed=0;
    for(const W of [72,96,120,144,168]) for(const D of [72,96,120,144,168])
    for(const pitch of [.5,2,3,4.5,8,12]) for(const roofOverhangSide of [0,1,6,12])
    for(const tailCut of ['plumb','square']) for(const rafterNominal of ['2x4','2x6','2x8','2x10']) {
      const m=computeRoofModel(roofInputFromShedParams({W,D,width:W,depth:D,pitch,roofOverhangSide,tailCut,rafterNominal,ridgeNominal:'2x12'}, {},9.75,105.75,W-.875,D-.875));
      n++;
      const invalid = m.checks.some(c=>c.severity==='error');
      const independentCrossed = tailCut === 'square' && W/2 + roofOverhangSide - m.rafter.depthIn * Math.sin(Math.atan(pitch/12)) <= (W-.875)/2 + 1e-8;
      if(independentCrossed && (!invalid || m.readiness.ready))acceptedBad++;
      if(invalid) { crossed++; if(m.readiness.ready)acceptedBad++; }
      else { if(m.rafterFabrication.right.reconstruction.matches && m.rafterFabrication.left.reconstruction.matches)reconstructed++; }
    }
    expect(n).toBe(4800);expect(crossed).toBeGreaterThan(0);expect(acceptedBad).toBe(0);expect(reconstructed+crossed).toBe(n);
  },60000);
});
