import { describe, expect, it } from 'vitest';
import { optimizeInventory, auditPlan, allocatedCutScene } from '../src/engine/inventory';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { buildDefaultCatalog } from '../src/engine/catalog';
import { linearStockCompatibility, sheetStockCompatibility } from '../src/engine/stockCompatibility';
import { appendPhysicalEvents, buildPhysicalLedger, planShortCutRecovery, validatePhysicalJournal, PhysicalJournalError } from '../src/engine/physical';
import { buildPortableChecklistHtml } from '../src/engine/portableChecklist';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import type { Analysis, InventoryItem, PartReq, Project, PurchaseCatalogItem, Scene, ItemReq } from '../src/engine/types';

const CAT = buildDefaultCatalog();
const project = (): Project => {
  const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
  p.preferences = { ...p.preferences, useInventory: true, kerfIn: 0.125, trimAllowanceIn: 0, substitutes: {}, contingencyPct: 0, taxRatePct: 0 };
  return p;
};
const part = (id: string, stock: PartReq['stock'], purchaseKey: string, extra: Partial<PartReq> = {}): PartReq =>
  ({ id, localId: id, componentId:'fixture', componentName:'Procurement fixture', rootNodeId:'fixture', description:id, qty:1, purchaseKey, stock, ...extra } as PartReq);
const scene = (parts: PartReq[], items: ItemReq[] = []): Scene =>
  ({ solids: [], motions: [], parts, items, steps: [], models: [], nodeSummaries: [], generatorChecks: [], existingSolids: [], bounds: null, errors: [] } as Scene);
const board = (id:string, length:number, purchaseKey='lumber-2x4-96', extra:Partial<PartReq> = {}) =>
  part(id, { kind:'linear', material:'lumber', nominal:'2x4', thickness:1.5, width:3.5, length }, purchaseKey, extra);
const panel = (id:string, width:number, length:number, purchaseKey='sheet-plywood-3-4', extra:Partial<PartReq>={}) =>
  part(id,{kind:'sheet',material:'plywood',thickness:0.75,width,length},purchaseKey,extra);
const catalog = (key:string, extra:Partial<PurchaseCatalogItem> = {}): PurchaseCatalogItem =>
  ({...CAT.find(c=>c.itemKey==='lumber-2x4-96')!, itemKey:key,...extra});
const invBoard = (id:string,length:number,extra:Partial<InventoryItem>={}): InventoryItem =>
  ({kind:'linear',id,name:id,itemKey:'lumber-2x4-96',material:'lumber',nominal:'2x4',thickness:1.5,width:3.5,length,qty:1,unitCost:5,...extra} as InventoryItem);
const invSheet = (id:string,w:number,l:number,extra:Partial<InventoryItem>={}): InventoryItem =>
  ({kind:'sheet',id,name:id,itemKey:'sheet-plywood-3-4',material:'plywood',thickness:0.75,actualWidth:w,actualLength:l,nominalWidth:w,nominalLength:l,qty:1,unitCost:30,...extra} as InventoryItem);
const req = (id:string,key:string,qty:number):ItemReq => ({id,componentId:'fixture',componentName:'Fixture',rootNodeId:'fixture',itemKey:key,description:id,qty} as ItemReq);

describe('Round 8 procurement integrity', () => {
  it('uses globally unique sheet and board copy identifiers when two requests share a product',()=>{
    const p=project(); p.preferences.substitutes={'alias-a':'lumber-2x4-96','alias-b':'lumber-2x4-96','panel-a':'sheet-plywood-3-4','panel-b':'sheet-plywood-3-4'};
    const s = scene([board('A',80,'alias-a'),board('B',80,'alias-b'),panel('C',46,94,'panel-a'),panel('D',46,94,'panel-b')]);
    const a=optimizeInventory(s,p,[],CAT);
    const bins=[...a.sheetBins,...a.linearBins];
    expect(bins).toHaveLength(4);
    expect(new Set(bins.map(b=>b.id)).size).toBe(4);
    expect(new Set(bins.map(b=>b.stockId)).size).toBe(4);
    expect(auditPlan(a).ok).toBe(true);
  });
  it('uses exact compliant purchase instead of a wider owned blank when no-rip is enforced, and discloses actual extra cuts',()=>{
    const p=project(); p.shed.noRips=true;
    const d=panel('exact',46,96,'example-panel',{cutOps:['none'],canRotate:false});
    const c={...CAT.find(c=>c.itemKey==='sheet-plywood-3-4')!,itemKey:'example-panel',actualWidth:46,width:46,actualLength:96,length:96};
    const plan=optimizeInventory(scene([d]),p,[invSheet('wider',48,96)], [...CAT,c]);
    expect(plan.sheetBins.map(b=>b.source)).toEqual(['purchase']);
    expect(allocatedCutScene(scene([d]),plan).parts[0].cutOps).toEqual(['none']);
    const unavoid=optimizeInventory(scene([d]),p,[invSheet('wider',48,96)],CAT);
    expect(unavoid.sheetBins[0].placements[0].cutOps).toContain('rip');
    expect(unavoid.cutList[0].cutOps).toContain('rip');
    expect(allocatedCutScene(scene([d]),unavoid).parts[0].cutOps).toContain('rip');
  });
  it('does not invent purchasable stock dimensions or kinds from a requested part or a broken substitution',()=>{
    const p=project();
    p.preferences.substitutes={'lumber-2x4-96':'bad'};
    for(const row of [catalog('bad',{kind:'item',material:undefined,width:undefined,thickness:undefined,length:undefined}),catalog('bad',{width:undefined,thickness:undefined,length:undefined}),catalog('bad',{width:NaN})]){
      const a=optimizeInventory(scene([board('test',36)]),p,[],[...CAT,row]);
      expect(a.linearBins).toHaveLength(0);
      expect(a.unmakeable).toHaveLength(1);
    }
    p.preferences.substitutes={'lumber-2x4-96':'absent'};
    expect(optimizeInventory(scene([board('test',36)]),p,[],CAT).unmakeable).toHaveLength(1);
  });
  it('honors a measured inventory-only stock part, without making the hypothetical all-new basket a blocking error',()=>{
    const p=project();
    const a=optimizeInventory(scene([board('special',55,'custom-local-only')]),p,[invBoard('owned',72)],CAT);
    expect(a.linearBins).toHaveLength(1);
    expect(a.purchases).toHaveLength(0);
    expect(a.unmakeable).toEqual([]);
    expect(auditPlan(a).ok).toBe(true);
  });
  it('never retroactively labels an already allocated full-section cut as resawn',()=>{
    const p=project();
    const large=part('large',{kind:'linear',material:'lumber',nominal:'2x6',thickness:1.5,width:5.5,length:40},'lumber-2x6-96');
    const small=board('small',30,'lumber-2x4-96',{allowResaw:{tool:'table-saw',kerfIn:0.125}});
    const a=optimizeInventory(scene([large,small]),p,[invBoard('wide',96,{nominal:'2x6',width:5.5})],CAT);
    expect(a.linearBins).toHaveLength(2);
    expect(a.linearBins.find(b=>b.cuts.some(c=>c.partId==='large'))?.resaw).toBeUndefined();
  });
  it('supports a known directional measured sheet, preserving explicit stock axes and never rotating an incompatible axis',()=>{
    const p=project();
    const grain=panel('grain',70,24,'sheet-plywood-3-4',{grain:'width',canRotate:false,stock:{kind:'sheet',material:'plywood',thickness:0.75,width:70,length:24,strengthAxis:'width'}});
    const a=optimizeInventory(scene([grain]),p,[invSheet('grain',80,30,{strengthAxis:'width'})],CAT);
    expect(a.sheetBins[0]?.inventoryId).toBe('grain');
    expect(a.sheetBins[0]?.width).toBe(80);
    expect(a.sheetBins[0]?.length).toBe(30);
    expect(a.unmakeable).toEqual([]);
    const wrong=optimizeInventory(scene([grain]),p,[invSheet('wrong',80,30,{strengthAxis:'length'})],CAT);
    expect(wrong.sheetBins.some(b=>b.inventoryId==='wrong')).toBe(false);
  });
  it('does not apply one owned quantity twice across different requests using the same substitute',()=>{
    const p=project(); p.preferences.substitutes={'one':'hardware','two':'hardware'};
    p.progress.shopping.hardware={ownedQty:1};
    const a=optimizeInventory(scene([], [req('one','one',1),req('two','two',1)]),p,[],[catalog('hardware',{kind:'item',unit:'each',packQty:1,price:4})]);
    expect(a.itemRequirements.reduce((s,x)=>s+(x.ownedApplied??0),0)).toBe(1);
    expect(a.purchases.reduce((s,x)=>s+x.packsToBuy,0)).toBe(1);
    expect(a.totals.purchaseSubtotal).toBe(4);
    expect(a.totals.allNewCost).toBe(8);
  });
  it('rejects nonfinite and uncertified negative stock qualifications',()=>{
    expect(linearStockCompatibility({material:'lumber',thickness:1.5,width:3.5,length:30},{material:'lumber',thickness:1.5,width:NaN,length:96}).ok).toBe(false);
    expect(linearStockCompatibility({material:'lumber',thickness:1.5,width:3.5,length:30,grade:'#2'},{material:'lumber',thickness:1.5,width:3.5,length:96,grade:'not #2'}).ok).toBe(false);
    expect(sheetStockCompatibility({material:'osb',thickness:0.4375,width:30,length:30,exposure:'exterior'},{material:'osb',thickness:0.4375,binWidth:48,binLength:96,exposure:'not exterior'},true).ok).toBe(false);
  });
});

describe('Round 8 physical journal recovery', () => {
  const syntheticAnalysis=(parts:PartReq[]):Analysis => ({scene:scene(parts)} as Analysis);
  it('recovers a short after an earlier successful cut rather than treating the earlier event as a replacement',()=>{
    const p=project(), part=board('test',40);
    const events=appendPhysicalEvents([],[
      {kind:'cut',projectId:p.id,partId:part.id,unitId:'test#1',actualLengthIn:40},
      {kind:'short',projectId:p.id,partId:part.id,unitId:'test#1',actualLengthIn:39},
    ],{projectId:p.id}).events;
    const recovery=planShortCutRecovery(p,syntheticAnalysis([part]),events,events[1].id,[],CAT);
    expect(recovery.alreadyRecovered).toBe(false);
    expect(recovery.recommendedOptionId).toBeTruthy();
  });
  it('does not propose incompatible stock, swap directional grain, or invent a fit from missing sheet thickness',()=>{
    const p=project();
    const part=panel('test',40,20,'sheet-plywood-3-4',{grain:'width',canRotate:false,stock:{kind:'sheet',material:'plywood',thickness:0.75,width:40,length:20,strengthAxis:'width'}});
    const events=appendPhysicalEvents([],[
      {kind:'short',projectId:p.id,partId:part.id,unitId:'test#1',actualWidthIn:39},
      {kind:'salvage',projectId:p.id,assetId:'unmeasured',actualWidthIn:50,actualLengthIn:30,payload:{material:'plywood',kind:'sheet'}},
    ],{projectId:p.id}).events;
    const rec=planShortCutRecovery(p,syntheticAnalysis([part]),events,events[0].id,[invSheet('wrong-axis',25,50,{strengthAxis:'width'})],[...CAT]);
    expect(rec.options.some(o=>o.kind==='salvaged-offcut'&&o.feasible)).toBe(false);
    expect(rec.options.some(o=>o.kind==='shop-stock'&&o.feasible)).toBe(false);
  });
  it('uses current actual cross-section, length and compatible catalog, including price per package and unavailability',()=>{
    const p=project(), part=board('test',91,'wrong');
    const events=appendPhysicalEvents([],[{kind:'short',projectId:p.id,partId:part.id,unitId:'test#1',actualLengthIn:90}],{projectId:p.id}).events;
    const bad=planShortCutRecovery(p,syntheticAnalysis([part]),events,events[0].id,[invBoard('wrong-cross-section',96,{width:1.5})],[catalog('wrong',{length:72,price:12,packQty:3})]);
    expect(bad.options.some(o=>o.feasible)).toBe(false);
    const pack=planShortCutRecovery(p,syntheticAnalysis([part]),events,events[0].id,[],[catalog('wrong',{length:96,price:12,packQty:3})]);
    expect(pack.options[0]).toMatchObject({feasible:true,qtyToBuy:1,cost:12});
    const unavailable=planShortCutRecovery(p,syntheticAnalysis([part]),events,events[0].id,[],[catalog('wrong',{length:96,price:12,packQty:3,availability:'unavailable'})]);
    expect(unavailable.options[0].feasible).toBe(false);
  });
  it('validates prospective inventory allocations without prohibiting legitimate repeated physical observations',()=>{
    const p=project(), q={...project(),id:'another-project'}, stock=[invBoard('stock',96)];
    const first=appendPhysicalEvents([],[{projectId:p.id,kind:'cut',partId:'test',unitId:'test#1',inventoryId:'stock',actualLengthIn:40}],{projectId:p.id});
    expect(()=>validatePhysicalJournal(first.events,stock)).not.toThrow();
    const second=appendPhysicalEvents(first.events,[{projectId:p.id,kind:'short',partId:'test',unitId:'test#1',inventoryId:'stock',actualLengthIn:39}],{projectId:p.id});
    expect(()=>validatePhysicalJournal(second.events,stock,second.appended.map(e=>e.id))).not.toThrow();
    const duplicate=appendPhysicalEvents(second.events,[{projectId:q.id,kind:'cut',partId:'test',unitId:'test#1',inventoryId:'stock',actualLengthIn:30}],{projectId:q.id});
    expect(()=>validatePhysicalJournal(duplicate.events,stock,duplicate.appended.map(e=>e.id))).toThrow(PhysicalJournalError);
    const unrelated=appendPhysicalEvents(second.events,[{projectId:p.id,kind:'measure',partId:'test',actualLengthIn:39},{projectId:p.id,kind:'measure',partId:'test',actualLengthIn:39}],{projectId:p.id});
    expect(()=>validatePhysicalJournal(unrelated.events,stock,unrelated.appended.map(e=>e.id))).not.toThrow();
  });
  it('refuses repeat global salvage or use of the same physical inventory or offcut id before persistence',()=>{
    const a=project(), b={...project(),id:'project-b'};
    const p=board('test',30);
    let events=appendPhysicalEvents([],[{projectId:a.id,kind:'salvage',assetId:'off-1',actualLengthIn:55,payload:{material:'lumber',nominal:'2x4'}}],{projectId:a.id}).events;
    expect(()=>appendPhysicalEvents(events,[{projectId:b.id,kind:'salvage',assetId:'off-1',actualLengthIn:55,payload:{material:'lumber',nominal:'2x4'}}],{projectId:b.id})).toThrow(PhysicalJournalError);
    events=appendPhysicalEvents(events,[{projectId:a.id,kind:'cut',partId:p.id,unitId:'test#1',assetId:'off-1',actualLengthIn:30}],{projectId:a.id}).events;
    expect(()=>appendPhysicalEvents(events,[{projectId:b.id,kind:'cut',partId:p.id,unitId:'test#1',assetId:'off-1',actualLengthIn:30}],{projectId:b.id})).toThrow(PhysicalJournalError);
    events=appendPhysicalEvents(events,[{projectId:a.id,kind:'cut',partId:p.id,unitId:'test#2',assetId:'inv:stock#1',actualLengthIn:30}],{projectId:a.id}).events;
    expect(buildPhysicalLedger(b,null,[invBoard('stock',96)],[],events).assets.find(x=>x.assetId==='inv:stock#1')?.remainingQty).toBe(0);
  });
});

describe('Round 8 portable shopping checklist',()=>{
  it('never emits active non-web links and never claims an unpriced basket is fully priced',()=>{
    const p=project();
    const a=analyzeWithoutSearch(p,[],CAT);
    const one=a.inventory.purchases[0];
    one.sourceUrl='javascript:alert(1)'; one.unitPrice=null; one.extended=null;
    const html=buildPortableChecklistHtml(p,a);
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).toMatch(/priced only|known prices only|unpriced lines excluded/i);
  });
});

describe('Round 8 candidate costs and owned-only fixtures',()=>{
  it('a real incomplete basket cannot win cheapest checkout even when its known lines cost less',async()=>{
    const {searchShedCandidates,compareCandidateCost,lowestPricedCandidate}=await import('../src/engine/shedSearch');
    const p=createProjectFromBlueprint({blueprintId:'shed.gable'});
    p.shed={...p.shed,footprints:[{width:96,depth:96}],wallHeightsIn:[96],roofStyles:['gable'],minFloorAreaSqFt:0,maxFloorAreaSqFt:1000,noRips:false,sheetCutPolicy:'allow',requireOwnedTools:false};
    const prices=CAT.map(c=>({...c,price:c.price??50}));
    const complete=searchShedCandidates(p,[],prices);
    expect(complete.candidates.length).toBeGreaterThan(0);
    const known=complete.candidates.find(c=>c.score.costComplete)!;
    expect(known).toBeTruthy();
    // Actual price-less catalog produces a feasible geometry and no cost winner.
    const withoutPrices=searchShedCandidates(p,[],CAT.map(c=>({...c,price:null})));
    expect(withoutPrices.candidates.length).toBeGreaterThan(0);
    const incomplete=withoutPrices.candidates.find(c=>c.id===known.id)!;
    expect(incomplete).toBeTruthy();
    expect(incomplete.score.unknownPriceLines).toBeGreaterThan(0);
    expect(incomplete.score.purchaseCost).toBeLessThan(known.score.purchaseCost);
    expect(incomplete.score.costComplete).toBe(false);
    expect(compareCandidateCost(known,incomplete)).toBeLessThan(0);
    expect(lowestPricedCandidate([incomplete,known])).toBe(known);
    expect(lowestPricedCandidate([incomplete])).toBeUndefined();
    expect(withoutPrices.feasibleRankings.lowestPurchaseCost).toBeUndefined();
    expect(withoutPrices.message).toMatch(/no lowest-cost winner/i);
  });
  it('owned-only caster fixture never becomes a fictitious free store purchase',()=>{
    const p=project(), key='caster-4.5in-owned', demand=scene([], [req('owned',key,1)]);
    const absent=optimizeInventory(demand,p,[],CAT);
    expect(absent.purchases).toHaveLength(0);
    expect(absent.unmakeable[0].reason).toMatch(/not purchasable/i);
    const explicit=optimizeInventory(demand,p,[{kind:'item',id:'owned-set',itemKey:key,name:'Owned caster set',unit:'set',qty:1,unitCost:0}],CAT);
    expect(explicit.unmakeable).toEqual([]);
    expect(explicit.purchases).toHaveLength(0);
    expect(explicit.purchaseComparison?.complete).toBe(false);
  });
});
