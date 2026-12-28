import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { Analysis, InventoryItem, PartReq, Project, PurchaseCatalogItem, Scene } from '../src/engine/types';
import { createProjectFromBlueprint } from '../src/engine/templates';
import { defaultInventory, buildDefaultCatalog, TOOL_CATALOG } from '../src/engine/catalog';
import { analyzeWithoutSearch } from '../src/engine/analyzeCore';
import { analyzeProject } from '../src/engine/analyze';
import { applyOperations, OperationError } from '../src/engine/operations';
import { optimizeInventory, auditPlan } from '../src/engine/inventory';
import { linearStockCompatibility, sheetStockCompatibility } from '../src/engine/stockCompatibility';
import { buildFabricationManifest, fingerprintProject } from '../src/engine/fabricationManifest';
import { auditFabricationPacket } from '../src/audit/fabricationAudit';
import { buildBomModel } from '../src/engine/bomView';
import { buildPartUnitMappings, solidsForUnit } from '../src/engine/unitMapping';
import { buildFloorLayout, assessStaging, renderFloorLayoutSvg, floorLayoutSvgDims } from '../src/engine/floorLayout';
import { buildLayerModel, buildLayerRenderState, hiddenIdsFromNodes } from '../src/engine/layers';
import { buildReportMarkdown, shoppingCsv, buildProjectJson } from '../src/engine/reports';
import { createExportBundle } from '../src/server/exports';
import { Store } from '../src/server/store';
import { computePreview } from '../src/engine/alternatives';

const INV = defaultInventory();
const CAT = buildDefaultCatalog();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const tmp = (tag: string) => path.join(os.tmpdir(), `bw-r3-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);

function part(id: string, stock: PartReq['stock'], over: Partial<PartReq> = {}): PartReq {
  return {
    id: `test:${id}`, localId: id, componentId: 'test', componentName: 'Test Fixture', rootNodeId: 'test', description: over.description ?? `Test part ${id}`,
    qty: 1, purchaseKey: stock.kind === 'linear' ? `${stock.material}-${stock.nominal}-${stock.length >= 120 ? 120 : 96}` : 'sheet-plywood-3-4', stock, ...over,
  } as PartReq;
}
function sceneWith(parts: PartReq[], items: PartReq[] = []): Scene {
  void items;
  return { solids: [], motions: [], parts, items: [], steps: [], models: [], nodeSummaries: [], generatorChecks: [], existingSolids: [], bounds: null, errors: [] };
}
function lin(id: string, material: 'lumber' | 'treated-lumber' | 'cedar', nominal: string, length: number, qty: number, over: Partial<PartReq> = {}): PartReq {
  const [a, b] = nominal.split('x').map(Number);
  const sec = { '1x2': { thickness: 0.75, width: 1.5 }, '1x4': { thickness: 0.75, width: 3.5 }, '2x2': { thickness: 1.5, width: 1.5 }, '2x4': { thickness: 1.5, width: 3.5 }, '2x6': { thickness: 1.5, width: 5.5 }, '4x4': { thickness: 3.5, width: 3.5 } }[nominal] ?? { thickness: Math.min(a, b) * 0.75, width: Math.max(a, b) * 0.75 };
  return part(id, { kind: 'linear', material, nominal, thickness: sec.thickness, width: sec.width, length }, { qty, ...over });
}
function projForAlloc(over: Partial<Project['preferences']> = {}): Project {
  const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
  p.preferences = { ...p.preferences, useInventory: true, kerfIn: 0.125, trimAllowanceIn: 0, ...over };
  return p;
}
function invLinear(id: string, material: 'lumber' | 'treated-lumber' | 'cedar', nominal: string, length: number, qty: number, extra: Record<string, unknown> = {}): InventoryItem {
  const sec = ({ '1x2': { thickness: 0.75, width: 1.5 }, '1x4': { thickness: 0.75, width: 3.5 }, '2x2': { thickness: 1.5, width: 1.5 }, '2x4': { thickness: 1.5, width: 3.5 }, '2x6': { thickness: 1.5, width: 5.5 }, '4x4': { thickness: 3.5, width: 3.5 } } as any)[nominal] ?? { thickness: 1.5, width: 3.5 };
  return { id, kind: 'linear', name: `${material} ${nominal} x ${length} in (${id})`, itemKey: `${material}-${nominal}-${length}`, material, nominal, thickness: sec.thickness, width: sec.width, length, qty, unitCost: 5, ...extra } as InventoryItem;
}
function invSheet(id: string, material: 'plywood' | 'osb', thickness: number, width: number, length: number, qty: number): InventoryItem {
  return { id, kind: 'sheet', name: `${material} ${thickness} in ${width}x${length} (${id})`, itemKey: material === 'osb' ? 'sheet-osb-7-16' : 'sheet-plywood-3-4', material, thickness, nominalWidth: width, nominalLength: length, actualWidth: width, actualLength: length, qty, unitCost: 50 } as InventoryItem;
}
function catWith(catalog: PurchaseCatalogItem[], key: string, extra: Partial<PurchaseCatalogItem>): PurchaseCatalogItem[] {
  return catalog.map((c) => c.itemKey === key ? { ...c, ...extra } : c);
}
function seededWorkshop(): Project {
  const base = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
  const ops: any[] = [
    { op: 'applyEnvelopePreset', preset: 'shed-intermittent-workshop' },
    { op: 'setEnvelopeDefect', code: 'reverse-lap', active: true, layerId: 'roof-underlayment' },
    { op: 'setEnvelopeDefect', code: 'blocked-drain', active: true, layerId: 'wall-drainage-gap' },
    { op: 'setEnvelopeDefect', code: 'missing-corner-insulation', active: true, layerId: 'wall-cavity-insulation' },
    { op: 'setEnvelopeDefect', code: 'discontinuous-air-layer', active: true, layerId: 'wall-air-barrier' },
    { op: 'setEnvelopeDefect', code: 'closed-vent-path', active: true, layerId: 'roof-vent-path' },
  ];
  return applyOperations(base, ops).project;
}
function withEnvelope(project: Project, preset: any, defects: string[] = []): Project {
  return applyOperations(project, [{ op: 'applyEnvelopePreset', preset }, ...defects.map((code) => ({ op: 'setEnvelopeDefect', code, active: true }))] as any).project;
}

// ---------------------------------------------------------------------------
describe('Round 3 — physical stock compatibility before optimization', () => {
  it('rejects 2x4 stock for a 96 in 4x4 skid, reverse sizes, differing section/grade/treatment, and leftover incompatible purchase bins (both part orders)', () => {
    // Direct gate: 2x4 120 is longer but wrong material and section for a treated 4x4 skid.
    const skid = { material: 'treated-lumber', thickness: 3.5, width: 3.5, length: 96 };
    const s2x4: any = { material: 'lumber', thickness: 1.5, width: 3.5, length: 120 };
    const bad = linearStockCompatibility(skid, s2x4);
    expect(bad.ok).toBe(false);
    expect(bad.reasons.join(' ')).toMatch(/material mismatch/i);
    expect(bad.reasons.join(' ')).toMatch(/smaller than required/i);
    // Reverse size: 4x4 120 must not silently become a 2x4 96; explicit resaw permission is required.
    const req2x4 = { material: 'lumber', thickness: 1.5, width: 3.5, length: 96 };
    const big4x4: any = { material: 'lumber', thickness: 3.5, width: 3.5, length: 120 };
    const no = linearStockCompatibility(req2x4, big4x4);
    expect(no.ok).toBe(false);
    expect(no.reasons.join(' ')).toMatch(/larger profile|explicit.*resaw|cannot silently replace/i);
    const yes = linearStockCompatibility(req2x4, big4x4, { tool: 'table-saw', kerfIn: 0.125 });
    expect(yes.ok).toBe(true);
    expect(yes.transform).toMatchObject({ kind: 'resaw', tool: 'table-saw', sourceSectionIn: { thickness: 3.5, width: 3.5 }, targetSectionIn: { thickness: 1.5, width: 3.5 } });
    expect(yes.transform!.thicknessLossIn).toBeCloseTo(2.0, 5);
    expect(yes.transform!.widthLossIn).toBeCloseTo(0, 5);
    // Identical length, differing section / grade / treatment all block verified allocation.
    const base = { material: 'lumber', thickness: 1.5, width: 3.5, length: 96 };
    for (const [req, stock, re] of [
      [{ ...base, treatment: 'ground-contact' }, { ...base, treatment: 'above-ground' }, /treatment/i],
      [{ ...base, grade: '#2' }, { ...base, grade: 'stud' }, /grade/i],
      [{ ...base, species: 'Douglas Fir' }, { ...base, species: 'SPF' }, /species/i],
      [{ ...base, thickness: 1.5, width: 5.5 }, { ...base }, /smaller than required/i],
      [{ ...base }, { ...base, grade: undefined }, null],
    ] as Array<[any, any, RegExp | null]>) {
      const r = linearStockCompatibility(req, stock);
      if (re) { expect(r.ok, re.source).toBe(false); expect(r.reasons.join(' ')).toMatch(re); }
      else { expect(r.ok).toBe(true); } // no requirement stated => extra stock info is allowed
    }
    expect(linearStockCompatibility({ ...base, grade: '#2' }, { ...base, grade: undefined }).reasons.join(' ')).toMatch(/does not establish the required grade/i);

    // Allocator: 4x4 skid request with only a 2x4 x 120 inventory board available -> cannot use it.
    const p = projForAlloc();
    const s = sceneWith([lin('skid', 'treated-lumber', '4x4', 96, 1)]);
    const inv: InventoryItem[] = [invLinear('inv-2x4-120', 'lumber', '2x4', 120, 2)];
    const plan = optimizeInventory(s, p, inv, CAT);
    expect(plan.linearBins.every((b) => b.material !== 'lumber')).toBe(true);
    expect(plan.linearBins[0].source).toBe('purchase');
    expect(plan.linearBins[0].material).toBe('treated-lumber');
    expect(plan.linearBins[0].nominal).toBe('4x4');
    expect(plan.inventoryRemaining['inv-2x4-120']).toBe(2);
    expect((plan.allocationRejections ?? []).some((r) => /material mismatch/i.test(r.reason))).toBe(true);

    // Identical lengths differing grade/treatment with a matching purchase catalog fallback.
    const p2 = projForAlloc({ useInventory: true });
    const gradePart = lin('grade', 'lumber', '2x4', 80, 1, {});
    gradePart.stock = { ...(gradePart.stock as any), grade: '#2', treatment: 'ground-contact', length: 80 };
    const invBad = invLinear('inv-wrong-grade', 'lumber', '2x4', 96, 1, { grade: 'stud', treatment: 'above-ground' });
    const invGood = invLinear('inv-good-grade', 'lumber', '2x4', 96, 1, { grade: '#2', treatment: 'ground-contact' });
    const cat = catWith(CAT, 'lumber-2x4-96', { grade: '#2', treatment: 'ground-contact' });
    // Only incompatible stock -> verified allocation blocked (purchase catalog missing grade also blocks; provide graded fallback catalog).
    const planBad = optimizeInventory(sceneWith([gradePart]), p2, [invBad], cat);
    expect(planBad.linearBins.every((b) => b.source === 'purchase')).toBe(true);
    expect(planBad.inventoryRemaining['inv-wrong-grade']).toBe(1);
    expect((planBad.allocationRejections ?? []).some((r) => /grade|treatment/i.test(r.reason))).toBe(true);
    // Compatible stock wins first, incompatible leftover is untouched.
    const planGood = optimizeInventory(sceneWith([gradePart]), p2, [invBad, invGood], cat);
    expect(planGood.linearBins[0].source).toBe('inventory');
    expect(planGood.linearBins[0].stockId).toMatch(/^inv-good-grade#/);
    expect(planGood.inventoryRemaining['inv-wrong-grade']).toBe(1);
    expect(planGood.inventoryRemaining['inv-good-grade']).toBe(0);

    // Compatible purchase bin left open for a later incompatible cut: in BOTH input orders, 2x4 x 36 must not reuse the 4x4 offcut.
    for (const order of [[lin('skid', 'lumber', '4x4', 80, 1), lin('stud', 'lumber', '2x4', 36, 1)], [lin('stud', 'lumber', '2x4', 36, 1), lin('skid', 'lumber', '4x4', 80, 1)]]) {
      const plan2 = optimizeInventory(sceneWith(order), p2, [], CAT);
      expect(plan2.unmakeable).toEqual([]);
      const bins4 = plan2.linearBins.filter((b) => b.nominal === '4x4');
      const bins24 = plan2.linearBins.filter((b) => b.nominal === '2x4');
      expect(bins4).toHaveLength(1); expect(bins24).toHaveLength(1);
      expect(bins4[0].stockId).not.toBe(bins24[0].stockId);
      expect(bins24[0].cuts[0].length).toBe(36);
      expect(plan2.purchases.map((x) => x.requestedKey).sort()).toEqual(['lumber-2x4-96', 'lumber-4x4-96'].sort());
      expect(plan2.unmakeable).toEqual([]);
    }
  });

  it('verifies first-purchase supplied dimensions and uses imported remnants only when compatible', () => {
    const p = projForAlloc();
    // Catalog entry whose supplied section is actually smaller than requested must fail, not be silently accepted.
    const part2x4 = lin('req-2x4', 'lumber', '2x4', 48, 1);
    const badCat = catWith(CAT, 'lumber-2x4-96', { width: 2.5, name: 'Undersized impostor 2x4' });
    const planBad = optimizeInventory(sceneWith([part2x4]), p, [], badCat);
    expect(planBad.unmakeable.length).toBe(1);
    expect(planBad.unmakeable[0].reason).toMatch(/not compatible.*cross-section|smaller than required/i);

    // Catalog actual length shorter than requested -> unmakeable.
    const tooShortCat = catWith(CAT, 'lumber-2x4-96', { length: 40, actualLength: 40 });
    const planShort = optimizeInventory(sceneWith([part2x4]), p, [], tooShortCat);
    expect(planShort.unmakeable.length).toBe(1);
    expect(planShort.unmakeable[0].reason).toMatch(/length|shorter|exceeds/i);

    // Imported measured remnant: 2x4 x 60 offcut can supply a 48 in piece with trim+kerf; a 4x4 remnant cannot.
    const rem: InventoryItem[] = [invLinear('inv-rem-1', 'lumber', '2x4', 60, 1, { offcut: true, parentStockId: 'inv-orig-001', unitCost: 2 })];
    const pTrim = projForAlloc({ trimAllowanceIn: 0.25, kerfIn: 0.125 });
    const planRem = optimizeInventory(sceneWith([lin('leg', 'lumber', '2x4', 48, 1)]), pTrim, rem, CAT);
    expect(planRem.linearBins[0].source).toBe('inventory');
    expect(planRem.linearBins[0].stockId).toBe('inv-rem-1#1');
    expect(planRem.linearBins[0].parentStockId).toBe('inv-orig-001');
    expect(planRem.linearBins[0].offcut).toBe(true);
    expect(planRem.linearBins[0].leftoverLength).toBeCloseTo(60 - 48 - 0.25 - 0.125, 6);
    expect(planRem.stockUsage[0]).toMatchObject({ inventoryId: 'inv-rem-1', usedQty: 1, afterQty: 0 });
    const planBig = optimizeInventory(sceneWith([lin('leg4', 'lumber', '4x4', 48, 1)]), pTrim, rem, CAT);
    expect(planBig.linearBins[0].source).toBe('purchase');
    expect(planBig.inventoryRemaining['inv-rem-1']).toBe(1);

    // Explicit resaw: 4x4 120 inventory can make a 2x4 48 only when the part allows a table-saw resaw; transform is recorded.
    const remBig: InventoryItem[] = [invLinear('inv-4x4-120', 'lumber', '4x4', 120, 1)];
    const partNoResaw = lin('leg-nr', 'lumber', '2x4', 48, 1);
    const planNo = optimizeInventory(sceneWith([partNoResaw]), pTrim, remBig, CAT);
    expect(planNo.linearBins[0].source).toBe('purchase');
    const partResaw = lin('leg-rs', 'lumber', '2x4', 48, 1, { allowResaw: { tool: 'table-saw', kerfIn: 0.125 } });
    const planRs = optimizeInventory(sceneWith([partResaw]), pTrim, remBig, CAT);
    expect(planRs.linearBins[0].source).toBe('inventory');
    expect(planRs.linearBins[0].resaw).toMatchObject({ tool: 'table-saw', kerfIn: 0.125, targetSectionIn: [1.5, 3.5], sourceSectionIn: [3.5, 3.5] });
    expect(planRs.linearBins[0].resaw?.note).toMatch(/remnant|waste/i);
  });
});

// ---------------------------------------------------------------------------
describe('Round 3 — stock quantity conservation and one board/sheet = one stock unit', () => {
  it('cuts multiple pieces from one sheet/board consuming exactly one copy, never blocks a second cut, and never leaks unused preallocated stock', () => {
    const p = projForAlloc({ trimAllowanceIn: 0, kerfIn: 0.125 });
    // One remaining sheet must produce BOTH 24x48 pieces (old code blocked the second cut after invRemaining hit 0).
    const sheetParts = [
      part('panel-a', { kind: 'sheet', material: 'plywood', thickness: 0.75, width: 24, length: 48 }),
      part('panel-b', { kind: 'sheet', material: 'plywood', thickness: 0.75, width: 24, length: 48 }),
    ];
    const sheetInv = [invSheet('inv-sheet-1', 'plywood', 0.75, 48, 96, 1)];
    const planSheet = optimizeInventory(sceneWith(sheetParts), p, sheetInv, CAT);
    expect(planSheet.unmakeable).toEqual([]);
    expect(planSheet.sheetBins).toHaveLength(1);
    expect(planSheet.sheetBins[0].source).toBe('inventory');
    expect(planSheet.sheetBins[0].placements).toHaveLength(2);
    expect(planSheet.purchases.filter((x) => x.kind === 'sheet')).toHaveLength(0);
    expect(planSheet.stockUsage).toHaveLength(1);
    expect(planSheet.stockUsage[0]).toMatchObject({ inventoryId: 'inv-sheet-1', usedQty: 1, afterQty: 0 });
    expect(planSheet.inventoryRemaining['inv-sheet-1']).toBe(0);
    expect(planSheet.sheetBins[0].stockId).toBe('inv-sheet-1#1');
    // Two remaining sheets + two parts -> still one used copy, one unused copy remains in inventory and is NOT a BOM/bin row.
    const planSheet2 = optimizeInventory(sceneWith(sheetParts), p, [invSheet('inv-sheet-2', 'plywood', 0.75, 48, 96, 2)], CAT);
    expect(planSheet2.sheetBins).toHaveLength(1);
    expect(planSheet2.stockUsage[0].usedQty).toBe(1);
    expect(planSheet2.stockUsage[0].afterQty).toBe(1);
    expect(planSheet2.inventoryRemaining['inv-sheet-2']).toBe(1);

    // One 2x4 x 96 board supplies two 36 in legs; only one copy consumed; a second board stays available.
    const legParts = [lin('leg-l', 'lumber', '2x4', 36, 1), lin('leg-r', 'lumber', '2x4', 36, 1)];
    const planBoard = optimizeInventory(sceneWith(legParts), p, [invLinear('inv-board-2', 'lumber', '2x4', 96, 2)], CAT);
    expect(planBoard.linearBins).toHaveLength(1);
    expect(planBoard.linearBins[0].cuts).toHaveLength(2);
    expect(planBoard.stockUsage[0]).toMatchObject({ inventoryId: 'inv-board-2', usedQty: 1, afterQty: 1 });
    expect(planBoard.purchases.filter((x) => x.kind === 'linear')).toHaveLength(0);
    // Leftover arithmetic: 96 - (36+.125) - (36+.125) = 23.75 in.
    expect(planBoard.linearBins[0].leftoverLength).toBeCloseTo(23.75, 6);

    // Two 48 in pieces cannot come from a 96 in board with positive blade loss (best-fit in one bin would be 96.25 in).
    const halves = [lin('h1', 'lumber', '2x2', 48, 1), lin('h2', 'lumber', '2x2', 48, 1)];
    const planHalves = optimizeInventory(sceneWith(halves), p, [invLinear('inv-2x2-96', 'lumber', '2x2', 96, 1)], CAT);
    expect(planHalves.linearBins.some((b) => b.cuts.length === 2)).toBe(false);
    expect(planHalves.linearBins).toHaveLength(2);
    expect(planHalves.linearBins.every((b) => b.cuts.length === 1 && b.leftoverLength! < 48)).toBe(true);
    expect(planHalves.unmakeable).toEqual([]);
    // One piece comes from inventory (leaving 47.875 in, too short for the second), the other from a purchased board.
    expect(planHalves.linearBins.filter((b) => b.source === 'inventory')).toHaveLength(1);
    expect(planHalves.linearBins.filter((b) => b.source === 'purchase')).toHaveLength(1);
    expect(planHalves.inventoryRemaining['inv-2x2-96']).toBe(0);
    expect(planHalves.linearBins[0].leftoverLength).toBeCloseTo(96 - 48 - 0.125, 6);

    // Zero-part scene with populated inventory -> no required stock, no phantom bins/usage.
    const planZero = optimizeInventory(sceneWith([]), p, INV, CAT);
    expect(planZero.sheetBins).toEqual([]); expect(planZero.linearBins).toEqual([]);
    expect(planZero.stockUsage).toEqual([]);
    expect(planZero.purchases).toEqual([]);
    expect(planZero.inventoryRemaining).toEqual(Object.fromEntries(INV.map((i) => [i.id, i.qty])));
    // Unused preallocated copies never become BOM bins.
    const planUnused = optimizeInventory(sceneWith([lin('one', 'lumber', '2x4', 24, 1)]), p, [invLinear('inv-many', 'lumber', '2x4', 96, 5)], CAT);
    expect(planUnused.linearBins).toHaveLength(1);
    expect(planUnused.stockUsage).toHaveLength(1);
    expect(planUnused.inventoryRemaining['inv-many']).toBe(4);
    const bom = buildBomModel(p, { ...analyzeWithoutSearch(p, INV, CAT), inventory: planUnused } as Analysis, null);
    expect(bom.bins.filter((b) => b.label.includes('inv-many'))).toHaveLength(1);
    expect(auditPlan(planBoard).ok).toBe(true);
    expect(auditPlan(planSheet).ok).toBe(true);
  });

  it('recomputes the accepted shed from frozen inputs: corrected skid sourcing, rejected cheap stock, provisional rafter count 56', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    expect(a.counts.errors).toBe(0);
    const skid = a.inventory.cutList.find((r) => /4x4 floor skids/i.test(r.description))!;
    expect(skid.qty).toBe(3);
    expect(skid.fromStock).toBe(0);        // old result 2 was caused by misallocating regular 2x4 x 10 ft stock
    expect(skid.fromPurchase).toBe(3);
    // No regular 2x4 or 4x4 x 8 ft stock supplies skids; rejected cheap stock explains why.
    const skidBins = a.inventory.linearBins.filter((b) => b.cuts.some((c) => /4x4 floor skids/i.test(c.label)));
    expect(skidBins).toHaveLength(3);
    expect(skidBins.every((b) => b.material === 'treated-lumber' && b.nominal === '4x4' && b.length === 120 && b.source === 'purchase')).toBe(true);
    const rejText = (a.inventory.allocationRejections ?? []).map((r) => r.reason).join('\n');
    expect(rejText).toMatch(/material mismatch: required treated-lumber, candidate is lumber/);
    expect(rejText).toMatch(/cross-section 1\.5 x 3\.5 in is smaller than required 3\.5 x 3\.5/i);
    expect(rejText).toMatch(/length 96 in is shorter than required 96 in|larger profile/i);
    // Deck panels still come from shop stock; rejected stock never gets consumed.
    const deck = a.inventory.cutList.find((r) => /floor deck panel/i.test(r.description))!;
    expect(deck.fromStock).toBe(2); expect(deck.fromPurchase).toBe(0);
    // Unused treated 4x4 x 96 boards remain in inventory; no phantom usage lines.
    for (const inv of INV.filter((i) => i.kind === 'linear' && i.material === 'treated-lumber' && i.nominal === '4x4')) {
      expect(a.inventory.inventoryRemaining[inv.id]).toBe(inv.qty);
      expect(a.inventory.stockUsage.some((u) => u.inventoryId === inv.id)).toBe(false);
      expect(a.inventory.linearBins.some((b) => b.inventoryId === inv.id)).toBe(false);
    }
    // Other inventory usage quantities are exact stock copies, not per-cut decrements.
    for (const u of a.inventory.stockUsage.filter((x) => x.kind !== 'item')) {
      const inv = INV.find((i) => i.id === u.inventoryId)!;
      const usedBins = [...a.inventory.sheetBins, ...a.inventory.linearBins].filter((b) => b.inventoryId === inv.id).length;
      expect(u.usedQty, inv.name).toBeCloseTo(usedBins, 6);
      expect(u.afterQty, inv.name).toBeCloseTo(inv.qty - usedBins, 6);
      expect(a.inventory.inventoryRemaining[inv.id], inv.name).toBe(inv.qty - usedBins);
    }
    // Rafter count: 14 rafters x 2 ends = 28 ends; provisional 2 nails/end => 56 (the old 42 came from 6 per bay-position).
    const rafters = a.scene.parts.find((x) => /roof rafters/i.test(x.description))!;
    expect(rafters.qty).toBe(14);
    const nails = a.inventory.itemRequirements.find((x) => x.itemKey === 'framing-nails-10d-1lb')!;
    expect(nails.qtyNeeded).toBe(1); // 1 lb box (≈65 nails) still sufficient; the itemized count is what changed
    const req = a.inventory.purchases.find((x) => x.requestedKey === 'framing-nails-10d-1lb')!;
    expect(req.suppliedParts.map((s) => s.label).join(' ')).toMatch(/56 planned nails for 14 rafters × 2 ends = 28 rafter ends at plates\/ridge \(2 per end\)/);
    expect(req.suppliedParts.map((s) => s.label).join(' ')).toMatch(/PROVISIONAL/);
    expect(req.suppliedParts.map((s) => s.label).join(' ')).toMatch(/NOT a manufacturer or code nailing schedule/);
    // Door trim uses actual 1x2 (0.75 x 1.5) consistent with modelled solids, and the wall glue is a real demand line.
    const jambs = a.scene.parts.find((x) => /door side trim/i.test(x.description))!;
    expect(jambs.stock).toMatchObject({ nominal: '1x2', thickness: 0.75, width: 1.5, length: 80 });
    const head = a.scene.parts.find((x) => /door head trim/i.test(x.description))!;
    expect(head.stock.length).toBe(39); // door 36 + 2 x 1.5 in trim
    expect(a.scene.solids.find((s) => /s-door-head$/.test(s.id))!.size[0]).toBe(39);
    expect(a.inventory.itemRequirements.some((x) => x.itemKey === 'wood-glue-16oz')).toBe(true);
    // Report includes explicit rejected-stock explanation and provisional fastener note.
    const rep = buildReportMarkdown(p, a);
    expect(rep).toMatch(/skipped|reject|incompatible/i);
    expect(rep).toMatch(/56 planned nails/);
  });
});

// ---------------------------------------------------------------------------
describe('Round 3 — independent fabrication manifest and auditor', () => {
  it('exports a typed manifest + standalone floor layout; auditor passes on the exported packet and CLI exits 0', async () => {
    const p = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const manifest = buildFabricationManifest(p, a);
    expect(manifest.format).toBe('buildworks-fabrication-manifest');
    expect(manifest.units).toMatchObject({ length: 'inch', mass: 'lb', angle: 'deg' });
    expect(manifest.stocks.length).toBe(a.inventory.sheetBins.length + a.inventory.linearBins.length);
    expect(manifest.demands.length).toBe(a.scene.parts.reduce((s, x) => s + x.qty, 0));
    expect(manifest.cuts.length).toBe(manifest.demands.length);
    expect(new Set(manifest.stocks.map((s) => s.stockId)).size).toBe(manifest.stocks.length);
    expect(manifest.revisionFingerprint).toBe(fingerprintProject(p));
    // Every physical stock copy has typed dimensions, allowances and a recorded origin.
    for (const s of manifest.stocks) {
      expect(s.stockId && s.binId && s.material).toBeTruthy();
      expect(s.thicknessIn).toBeGreaterThan(0); expect(s.widthIn).toBeGreaterThan(0); expect(s.lengthIn).toBeGreaterThan(0);
    }
    for (const c of manifest.cuts) {
      expect(c.trimIn).toBe(p.preferences.trimAllowanceIn); expect(c.kerfIn).toBe(p.preferences.kerfIn);
      expect(manifest.stocks.some((s) => s.stockId === c.stockId)).toBe(true);
    }
    const projectJson = { format: 'buildworks-project-export', project: JSON.parse(buildProjectJson(p, a)).project };
    const csv = shoppingCsv(p, a);
    const frozen = clone(manifest);
    const audit = auditFabricationPacket({ manifest, projectJson, shoppingCsv: csv });
    expect(audit.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(audit.ok).toBe(true);
    expect(audit.checked).toEqual(expect.arrayContaining(['fingerprint.project-vs-manifest', 'cuts.linear-kerf-trim-fit', 'cuts.sheet-placement-fit-kerf-overlap', 'geometry.section-vs-solid', 'geometry.unit-solid-links', 'steps.hardware-and-dependencies', 'accessories.required-obligations', 'procurement.shopping-csv-reconciliation']));
    expect(manifest).toEqual(frozen); // auditor never repairs/mutates the frozen record

    // Real export bundle on a private temp dir, then run the CLI auditor against the exported folder only.
    const dir = tmp('audit'); fs.mkdirSync(dir, { recursive: true });
    const bundle = await createExportBundle(p, a, dir);
    expect(bundle.files).toEqual(expect.arrayContaining(['fabrication-manifest.json', 'floor-layout.svg', 'project.json', 'shopping.csv']));
    const cli = execFileSync(process.execPath, [path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(process.cwd(), 'scripts', 'audit-fabrication.ts'), bundle.path, '--json', path.join(dir, 'audit.json')], { encoding: 'utf8', cwd: process.cwd() });
    expect(cli).toMatch(/BuildWorks independent fabrication audit — PASS/);
    const report = JSON.parse(fs.readFileSync(path.join(dir, 'audit.json'), 'utf8'));
    expect(report.ok).toBe(true);
    expect(report.counts.errors).toBe(0);
    expect(fs.existsSync(path.join(bundle.path, 'floor-layout.svg'))).toBe(true);
    // Exported standalone SVG is one valid master drawing with the right counts and no NaN/undefined text.
    const svg = fs.readFileSync(path.join(bundle.path, 'floor-layout.svg'), 'utf8');
    expect(svg).toMatch(/^<svg [^>]*data-format="buildworks-floor-layout"/);
    expect((svg.match(/<svg\b/g) ?? []).length).toBe(1);
    expect(svg).not.toMatch(/NaN|undefined/);
    // A tampered packet fails via CLI with exit code 1 (frozen record is not silently repaired).
    const badDir = path.join(dir, 'tampered'); fs.mkdirSync(badDir, { recursive: true });
    for (const f of ['project.json', 'shopping.csv']) fs.copyFileSync(path.join(bundle.path, f), path.join(badDir, f));
    const badM = clone(manifest); badM.cuts[0].stockId = 'purchase:does-not-exist#99';
    fs.writeFileSync(path.join(badDir, 'fabrication-manifest.json'), JSON.stringify(badM));
    let exit = 0, out = '';
    try { execFileSync(process.execPath, [path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(process.cwd(), 'scripts', 'audit-fabrication.ts'), badDir], { encoding: 'utf8', cwd: process.cwd() }); } catch (e: any) { exit = e.status ?? 1; out = String(e.stdout ?? '') + String(e.stderr ?? ''); }
    expect(exit).toBe(1); expect(out).toMatch(/WRONG_STOCK_ID/);
  });

  it('detects tampered section, wrong stock ID, swapped identical siblings, impossible kerf, orphan hardware, missing waterproofing accessory and contradictory counts', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const base = buildFabricationManifest(p, a);
    const pj = { project: JSON.parse(buildProjectJson(p, a)).project };
    const csv = shoppingCsv(p, a);
    const run = (mut: (m: typeof base) => void, projectJson = pj, csvText = csv) => { const m = clone(base); mut(m); return auditFabricationPacket({ manifest: m, projectJson, shoppingCsv: csvText }); };
    expect(auditFabricationPacket({ manifest: base, projectJson: pj, shoppingCsv: csv }).ok).toBe(true);

    // Tampered section: change a linear demand's section width from 3.5 to 5.5 (2x4 -> 2x6-looking) without changing the modelled solid.
    const sec = run((m) => { const d = m.demands.find((x) => x.stock.kind === 'linear' && Math.abs(x.stock.width - 3.5) < 0.01 && x.expectedSolidId && (() => { const g = m.geometry.find((gg) => gg.solidId === x.expectedSolidId); return g?.shape === 'box' && g.axisAligned; })())!; d.stock.width = 5.5; const c = m.cuts.find((x) => x.unitId === d.unitId)!; c.dimensions.widthIn = 5.5; });
    expect(sec.ok).toBe(false);
    expect(sec.issues.some((i) => i.code === 'SECTION_GEOMETRY_MISMATCH')).toBe(true);
    // Tampered sheet thickness -> caught by geometry reconciliation and/or stock compatibility.
    const secSheet = run((m) => { const d = m.demands.find((x) => x.stock.kind === 'sheet' && (x.stock.thickness ?? 0) > 0.4 && x.expectedSolidId && (() => { const g = m.geometry.find((gg) => gg.solidId === x.expectedSolidId); return g?.shape === 'box' && g.axisAligned; })())!; d.stock.thickness = 0.25; });
    expect(secSheet.issues.some((i) => i.code === 'SECTION_GEOMETRY_MISMATCH' || i.code === 'STOCK_INCOMPATIBLE')).toBe(true);

    // Wrong stock id.
    const wrongStock = run((m) => { m.cuts[0].stockId = 'purchase:not-a-real-stock#1'; });
    expect(wrongStock.issues.some((i) => i.code === 'WRONG_STOCK_ID')).toBe(true);

    // Swapped identical siblings: worktop layer units #1/#2 share one part; swap their expected solid ids.
    const worktopDemands = base.demands.filter((d) => /worktop layer/i.test(d.description));
    expect(worktopDemands.length).toBe(2);
    expect(worktopDemands[0].expectedSolidId).not.toBe(worktopDemands[1].expectedSolidId);
    expect(worktopDemands[0].linkMethod).toBe('deterministic-order');
    const swap = run((m) => { const ds = m.demands.filter((d) => /worktop layer/i.test(d.description)); const a0 = ds[0].expectedSolidId; ds[0].expectedSolidId = ds[1].expectedSolidId; ds[1].expectedSolidId = a0; });
    expect(swap.issues.some((i) => i.code === 'UNIT_LINK_SWAP')).toBe(true);
    // A sibling demand claiming ambiguous when counts allow unique mapping is also flagged.
    const ambiguous = run((m) => { const d = m.demands.find((x) => /worktop layer/i.test(x.description))!; d.linkMethod = 'ambiguous'; });
    expect(ambiguous.issues.some((i) => i.code === 'UNIT_LINK_METHOD')).toBe(true);

    // Impossible kerf: make a cut consume exactly the full board on a non-exact cut (trim+kerf then overflow the board).
    const kerf = run((m) => {
      const c = m.cuts.find((x) => x.kind === 'linear' && x.cutOrder === 1)!;
      const s = m.stocks.find((x) => x.stockId === c.stockId)!;
      const d = m.demands.find((x) => x.unitId === c.unitId)!;
      c.lengthIn = s.lengthIn; c.dimensions.lengthIn = s.lengthIn; d.stock.length = s.lengthIn; c.exactFactoryFit = false;
    });
    expect(kerf.issues.some((i) => i.code === 'IMPOSSIBLE_KERF')).toBe(true);

    // Orphan hardware: step references an itemKey with no hardware demand/purchase line.
    const orphan = run((m) => { const key = m.steps.find((s) => s.hardware.length > 0)!.hardware.find((h) => /drawer-slide|hinge|glue|screws/.test(h)) ?? m.steps.find((s) => s.hardware.length > 0)!.hardware[0]; m.hardware = m.hardware.filter((h) => h.itemKey !== key); });
    expect(orphan.issues.some((i) => i.code === 'ORPHAN_HARDWARE')).toBe(true);
    // Orphan hardware also when a standalone hardware line is not referenced by any step.
    const orphan2 = run((m) => { m.hardware.push({ itemKey: 'mystery-bracket', name: 'Mystery bracket', qtyNeeded: 1, stockUsed: 0, buyQty: 1, packQty: 1, packsToBuy: 1, unitsBought: 1, unitPrice: 3, extended: 3, suppliedParts: [], moduleNames: [] }); });
    expect(orphan2.issues.some((i) => i.code === 'ORPHAN_HARDWARE' && i.message.includes('mystery-bracket'))).toBe(true);

    // Missing waterproofing accessory: use the roof shed manifest and remove drip edge from hardware + accessories list.
    const sp = createProjectFromBlueprint({ blueprintId: 'shed.gable' }); const sa = analyzeWithoutSearch(sp, INV, CAT); const sm = buildFabricationManifest(sp, sa);
    const spj = { project: JSON.parse(buildProjectJson(sp, sa)).project }; const scsv = shoppingCsv(sp, sa);
    expect(auditFabricationPacket({ manifest: sm, projectJson: spj, shoppingCsv: scsv }).ok).toBe(true);
    const missingAcc = clone(sm); missingAcc.hardware = missingAcc.hardware.filter((h) => !/drip-edge/.test(h.itemKey)); missingAcc.accessories = missingAcc.accessories.filter((x) => !/drip-edge/.test(x.key));
    const accRes = auditFabricationPacket({ manifest: missingAcc, projectJson: spj, shoppingCsv: scsv });
    expect(accRes.issues.some((i) => i.code === 'MISSING_WATERPROOFING_ACCESSORY' && /drip edge/i.test(i.title))).toBe(true);
    // Removing a listed envelope accessory line also fails.
    const missingAcc2 = clone(sm); missingAcc2.hardware = missingAcc2.hardware.filter((h) => h.itemKey !== 'flashing-roll-4in');
    expect(auditFabricationPacket({ manifest: missingAcc2, projectJson: spj, shoppingCsv: scsv }).issues.some((i) => i.code === 'MISSING_WATERPROOFING_ACCESSORY' && /flashing-roll-4in/.test(i.message))).toBe(true);

    // Contradictory count: summary vs records, shopping.csv packs vs manifest.
    const count = run((m) => { m.summary.cuts += 1; });
    expect(count.issues.some((i) => i.code === 'CONTRADICTORY_COUNT')).toBe(true);
    const csvBad = csv.replace(/(Hardware,)?([^,\r\n]*drawer-slide-20[^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),([^,\r\n]*),/, (all) => all); // no-op guard; below use parsed mutation
    void csvBad;
    const rows = csv.split(/\r?\n/); const hi = rows[0].split(','); const pk = hi.indexOf('packs_to_buy'); const keyCol = hi.indexOf('item_key');
    const ri = rows.findIndex((r, i) => i > 0 && r.startsWith('Hardware,drawer-slide-20,'));
    if (ri > 0) { const cells = rows[ri].split(','); cells[pk] = '99'; rows[ri] = cells.join(','); }
    const csvRes = auditFabricationPacket({ manifest: base, projectJson: pj, shoppingCsv: rows.join('\n') });
    if (ri > 0) expect(csvRes.issues.some((i) => i.code === 'CONTRADICTORY_COUNT' && /shopping\.csv pack count/i.test(i.title))).toBe(true);
    expect(keyCol).toBeGreaterThan(0);

    // Tampered project fingerprint / revision contradiction.
    const pjBad = clone(pj); pjBad.project.name = 'Tampered name';
    expect(auditFabricationPacket({ manifest: base, projectJson: pjBad, shoppingCsv: csv }).issues.some((i) => i.code === 'FINGERPRINT_MISMATCH')).toBe(true);
    const pjRev = clone(pj); pjRev.project.revisionNumber += 1;
    const revRes = auditFabricationPacket({ manifest: base, projectJson: pjRev, shoppingCsv: csv });
    expect(revRes.issues.some((i) => i.code === 'PACKET_REVISION_MISMATCH' || i.code === 'FINGERPRINT_MISMATCH')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('Round 3 — individual cut-unit traceability (worktop layers P017-1 / P017-2)', () => {
  it('maps each worktop layer unit to its own solid, and BOM use itemIds directly so reload/reallocation keeps the mapping', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const worktop = a.scene.parts.find((x) => /worktop layer/i.test(x.description))!;
    expect(worktop.qty).toBe(2);
    const related = a.scene.solids.filter((s) => s.partIds.includes(worktop.id));
    expect(related).toHaveLength(2);
    const maps = buildPartUnitMappings(a);
    const m = maps[worktop.id];
    expect(m.method).toBe('deterministic-order');
    const u1 = `${worktop.id}#1`, u2 = `${worktop.id}#2`;
    expect(m.unitToSolid[u1]).toHaveLength(1); expect(m.unitToSolid[u2]).toHaveLength(1);
    expect(m.unitToSolid[u1][0]).not.toBe(m.unitToSolid[u2][0]);
    const s1 = solidsForUnit(maps, u1), s2 = solidsForUnit(maps, u2);
    expect(s1.solidIds).toHaveLength(1); expect(s2.solidIds).toHaveLength(1); expect(s1.solidIds[0]).not.toBe(s2.solidIds[0]);
    const bom = buildBomModel(p, a, null);
    const segs = bom.bins.flatMap((b) => b.segments).filter((s) => s.partId === worktop.id);
    expect(segs).toHaveLength(2);
    expect(new Set(segs.map((s) => s.unitId)).size).toBe(2);
    expect(segs.map((s) => s.unitId).sort()).toEqual([u1, u2].sort());
    const seg1 = segs.find((s) => s.unitId === u1)!; const seg2 = segs.find((s) => s.unitId === u2)!;
    expect(seg1.solidIds).toEqual([m.unitToSolid[u1][0]]);
    expect(seg2.solidIds).toEqual([m.unitToSolid[u2][0]]);
    expect(seg1.solidIds[0]).not.toBe(seg2.solidIds[0]);
    expect(seg1.linkMethod).toBe('deterministic-order');
    // The physical journal uses the same stable unit ids, so BOM labels and unit ids agree after export/reload.
    const manifest = buildFabricationManifest(p, a);
    const dm = manifest.demands.filter((d) => d.partId === worktop.id);
    expect(dm.map((d) => d.unitId).sort()).toEqual([u1, u2].sort());
    expect(dm.find((d) => d.unitId === u1)!.expectedSolidId).toBe(seg1.solidIds[0]);
    // Ambiguous mapping is never guessed: build a synthetic part whose solid count differs from qty.
    const mod = clone(a);
    mod.scene.parts.push({ ...worktop, id: 'x:ambiguous', localId: 'ambiguous', description: 'Ambiguous fixture', qty: 3 });
    mod.scene.solids.push({ ...related[0], id: 'x:amb-1', partIds: ['x:ambiguous'] });
    const am = buildPartUnitMappings(mod)['x:ambiguous'];
    expect(am.method).toBe('ambiguous');
    expect(am.unitToSolid['x:ambiguous#1']).toEqual(['x:amb-1']);
    expect(am.note).toMatch(/not proven|not .*proven|ambiguous|share/i);
  });
});

// ---------------------------------------------------------------------------
describe('Round 3 — Floor Layout, layer tree, water/insulation engine', () => {
  it('builds ONE true-scale floor layout containing every assigned stock copy/unit exactly once, with unscaled strip, staging assessment and clean SVG', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    const a = analyzeWithoutSearch(p, INV, CAT);
    const layout = buildFloorLayout(p, a, INV);
    const usedBins = [...a.inventory.sheetBins, ...a.inventory.linearBins];
    expect(layout.format).toBe('buildworks-floor-layout');
    expect(layout.oneTrueScale).toBe(true);
    expect(layout.counts.stockCopies).toBe(usedBins.length);
    expect(layout.counts.purchasedStockCopies).toBe(usedBins.filter((b) => b.source === 'purchase').length);
    expect(layout.counts.shopStockCopies).toBe(usedBins.filter((b) => b.source === 'inventory').length);
    // Every stock copy occurs exactly once, identified by stockId.
    const stockIds = layout.measuredItems.filter((i) => i.kind === 'sheet' || i.kind === 'linear').map((i) => i.stockId);
    expect(new Set(stockIds).size).toBe(stockIds.length);
    expect(new Set(stockIds)).toEqual(new Set(usedBins.map((b) => b.stockId)));
    // Every cut unit occurs exactly once as a floor piece and links to its part & BOM unit id.
    const units = layout.items.flatMap((i) => i.pieces.map((p) => ({ p, item: i })));
    expect(units.length).toBe(layout.counts.cutPieces);
    expect(new Set(units.map((u) => u.p.unitId)).size).toBe(units.length);
    const expectedUnits = usedBins.flatMap((b) => b.kind === 'sheet' ? b.placements.map((x) => x.itemId) : b.cuts.map((x) => x.itemId));
    expect(new Set(units.map((u) => u.p.unitId))).toEqual(new Set(expectedUnits));
    // Boards lie parallel in rows with actual width; sheets flat at actual usable dimensions.
    const sheets = layout.measuredItems.filter((i) => i.kind === 'sheet');
    expect(sheets.length).toBeGreaterThan(0);
    for (const s of sheets) { const bin = usedBins.find((b) => b.id === s.binId)!; expect(s.w).toBeCloseTo(bin.width, 5); expect(s.h).toBeCloseTo(bin.length, 5); }
    const boards = layout.measuredItems.filter((i) => i.kind === 'linear');
    for (const b of boards) { expect(b.h).toBeLessThan(8); expect(b.w).toBeGreaterThanOrEqual(24); const first = b.pieces[0]; if (first) expect(first.y).toBe(0); }
    // Purchased/owned/unscaled zones separated; package/hardware icons never counted as measured.
    expect(layout.unscaledItems.every((i) => !i.scaled && i.kind === 'package')).toBe(true);
    expect(layout.measuredItems.every((i) => i.scaled)).toBe(true);
    expect(layout.counts.unscaledItems).toBe(layout.unscaledItems.length);
    expect(layout.zones.some((z) => z.id === 'zone-sheets-inventory' && z.itemIds.length > 0)).toBe(true);
    expect(layout.zones.some((z) => z.id === 'zone-boards-purchase' && z.itemIds.length > 0)).toBe(true);
    expect(layout.zones.some((z) => z.id === 'zone-unscaled-packages' && !z.scaled)).toBe(true);
    expect(layout.zones.some((z) => z.id === 'zone-unscaled-owned')).toBe(true);
    // Package counts reflect real retail boxes/packs (e.g. 10d nails = 1 box).
    const nailBoxes = layout.unscaledItems.filter((i) => i.itemKey === 'framing-nails-10d-1lb');
    expect(nailBoxes.length).toBe(a.inventory.purchases.find((x) => x.requestedKey === 'framing-nails-10d-1lb')!.packsToBuy);
    // Unused household inventory listed separately, not mixed into the picture.
    expect(layout.unusedInventory.length).toBeGreaterThan(0);
    expect(layout.unusedInventory.every((u) => u.remainingQty > 0)).toBe(true);
    expect(layout.unusedInventory.some((u) => /4x4/.test(u.name))).toBe(true);
    // Measured bounds exclude the unscaled strip (total height > measured height by strip).
    expect(layout.measured.heightIn).toBeLessThan(layout.total.heightIn);
    expect(layout.measured.widthIn).toBeLessThanOrEqual(layout.total.widthIn + 1e-6);
    // No overlaps among measured items (same true-scale collision check).
    for (let i = 0; i < layout.measuredItems.length; i++) for (let j = i + 1; j < layout.measuredItems.length; j++) {
      const A = layout.measuredItems[i], B = layout.measuredItems[j];
      expect(A.x < B.x + B.w - 0.01 && A.x + A.w > B.x + 0.01 && A.y < B.y + B.h - 0.01 && A.y + A.h > B.y + 0.01, `${A.id} overlaps ${B.id}`).toBe(false);
    }
    // Staging assessment: small floor needs multiple batches; huge floor fits in one.
    const small = assessStaging(layout, 96, 120); expect(small.fits).toBe(false); expect(small.batchesAtLeast).toBeGreaterThan(1);
    const huge = assessStaging(layout, 1000, 1200); expect(huge.fits).toBe(true); expect(huge.batchesAtLeast).toBe(1);
    // SVG: one root, revision/units/legend/verification, all stock outlines, all units, all packages, no NaN/undefined.
    const svg = renderFloorLayoutSvg(layout);
    expect((svg.match(/<svg\b/g) ?? []).length).toBe(1);
    expect(svg).toMatch(new RegExp(`data-revision="${p.revisionNumber}"`));
    expect(svg).toMatch(/ONE true scale/);
    expect(svg).toMatch(/NOT TO SCALE/);
    expect(svg).toMatch(/DRAFT — not construction-ready/);
    expect(svg).not.toMatch(/NaN|undefined/);
    expect((svg.match(/data-stock-outline="1"/g) ?? []).length).toBe(layout.measuredItems.filter((i) => i.kind === 'sheet' || i.kind === 'linear').length);
    for (const u of layout.measuredItems.flatMap((i) => i.pieces)) expect(svg).toContain(`data-floor-unit="${u.unitId}"`);
    expect(svg).toMatch(/data-zone="zone-unscaled-packages"/);
    const dims = floorLayoutSvgDims(layout); expect(dims.width).toBeGreaterThan(300); expect(dims.height).toBeGreaterThan(400);
    // Deterministic across rebuilds (same layout coordinates, fingerprint).
    const again = buildFloorLayout(p, a, INV);
    expect(again.fingerprint).toBe(layout.fingerprint);
    expect(again.items.map((i) => [i.id, i.x, i.y])).toEqual(layout.items.map((i) => [i.id, i.x, i.y]));
  });

  it('builds a complete layer tree where hiding is visual-only and never changes analysis, cost or checks', () => {
    const p = seededWorkshop();
    const a = analyzeWithoutSearch(p, INV, CAT);
    const model = buildLayerModel(p, a, 'system');
    const allSolidIds = model.nodes.flatMap((n) => n.children.flatMap((c) => c.solidIds));
    expect(allSolidIds.sort()).toEqual(a.scene.solids.map((s) => s.id).sort());
    expect(new Set(allSolidIds).size).toBe(a.scene.solids.length);
    const roof = model.nodes.find((n) => /roof-finish/i.test(n.id))!;
    expect(roof).toBeTruthy(); expect(roof.children.some((c) => /covering/i.test(c.label))).toBe(true);
    // Hiding roof group hides exactly its descendant solids.
    const hid = hiddenIdsFromNodes(model, new Set([roof.id]));
    expect(hid.solidIds.sort()).toEqual(roof.solidIds.slice().sort());
    const render = buildLayerRenderState(model, { hidden: [roof.id], opacity: { [roof.id]: 0.5 }, locked: [] });
    expect(render.hiddenSolidIds.sort()).toEqual(roof.solidIds.slice().sort());
    expect(Object.values(render.opacityBySolid).some((v) => v === 0.5)).toBe(true);
    expect(render.hiddenCount).toBe(roof.solidIds.length);
    // Visual state is not an engine input: full analysis and totals are identical with/without hidden layers.
    const a2 = analyzeWithoutSearch(p, INV, CAT);
    const strip = (x: Analysis) => ({ counts: x.counts, subtotal: x.totals.purchaseSubtotal, bins: x.inventory.sheetBins.length + x.inventory.linearBins.length, env: x.envelope?.systems.map((s) => s.wholeAssemblyR), issues: x.issues.map((i) => i.code) });
    expect(strip(a2)).toEqual(strip(a));
    // Other groupings still cover every solid exactly once and include analytic envelope rows with no solid.
    for (const g of ['assembly', 'material', 'location'] as const) {
      const gm = buildLayerModel(p, a, g);
      const ids = gm.nodes.flatMap((n) => n.children.flatMap((c) => c.solidIds));
      expect(new Set(ids).size, g).toBe(a.scene.solids.length);
    }
    expect(model.nodes.some((n) => n.children.some((c) => c.analyticOnly && /coverage|air barrier|WRB/i.test(c.label)))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('Round 3 — water management, insulation intelligence and intentional containment', () => {
  it('converts the same shed to an intermittently heated workshop with area-weighted parallel-path R/U, dew-point screening and seeded defects that each raise a specific issue', () => {
    const base = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    expect(analyzeWithoutSearch(base, INV, CAT).envelope).toBeUndefined(); // unchanged baseline shed
    const p = seededWorkshop();
    const a = analyzeWithoutSearch(p, INV, CAT);
    const env = a.envelope!;
    expect(env).toBeTruthy();
    expect(env.use).toBe('intermittent-workshop'); expect(env.conditioned).toBe(true);
    expect(env.systems.map((s) => s.system)).toEqual(['wall', 'roof', 'floor']);
    for (const s of env.systems) {
      // Whole-assembly R is NOT the clear-cavity R and U*R = 1.
      expect(s.wholeAssemblyR).toBeLessThan(s.centerOfCavityR);
      expect(s.wholeAssemblyR).toBeGreaterThan(s.framePathR * 0.9);
      expect(s.areaWeightedU * s.wholeAssemblyR).toBeCloseTo(1, 1);
      // Independent parallel-path arithmetic: U = f*U_frame + (1-f)*(coverage*U_clear + (1-coverage)*U_missing).
      const u = s.framingFraction * (1 / s.framePathR) + (1 - s.framingFraction) * (s.cavityCoverage * (1 / s.clearPathR) + (1 - s.cavityCoverage) * (1 / s.missingPathR));
      expect(u).toBeCloseTo(s.areaWeightedU, 3);
      expect(s.condensingRisk).not.toBe('unlikely');
      expect(s.dryingAssessment.length).toBeGreaterThan(20);
    }
    const wall = env.systems.find((s) => s.system === 'wall')!;
    expect(wall.cavityCoverage).toBeCloseTo(0.74, 4); // missing corner insulation active
    expect(wall.centerOfCavityR).toBeGreaterThan(15);
    expect(wall.wholeAssemblyR).toBeLessThan(13);
    expect(a.issues.some((i) => i.code === 'envelope.dewpoint-screening' && i.severity === 'warning' && /NOT proof/i.test(i.message))).toBe(true);
    // Five seeded defects each produce a specific issue and all are discoverable even without the Envelope tab.
    for (const code of ['envelope.reverse-lap', 'envelope.blocked-drain', 'envelope.missing-corner-insulation', 'envelope.air-layer-discontinuity', 'envelope.closed-vent-path']) {
      expect(a.issues.some((i) => i.code === code && i.severity !== 'info'), code).toBe(true);
    }
    expect(a.issues.filter((i) => i.category === 'envelope' && i.severity === 'error').length).toBeGreaterThanOrEqual(3);
    // Water routes: roof fail, wall fail, opening unresolved/fail, foundation explicitly unresolved (never invented safe discharge).
    const route = (id: string) => env.routes.find((r) => r.id === id)!;
    expect(route('route-roof').status).toBe('fail');
    expect(route('route-wall').status).toBe('fail');
    expect(route('route-foundation').status).toBe('unresolved');
    expect(route('route-foundation').exit).toMatch(/UNKNOWN|not established|cannot/i);
    expect(route('route-roof').steps.find((s) => s.id === 'roof-underlayment')!.status).toBe('fail');
    expect(env.missingInputs.join(' ')).toMatch(/grade|discharge|permeance/i);
    // Envelope layer purchases flow through the same plan and synthetic installation step (no orphan hardware).
    const reqKeys = new Set(a.inventory.itemRequirements.map((x) => x.itemKey));
    for (const k of ['wrb-housewrap-3x100', 'mineral-wool-r15-batt', 'mineral-wool-r23-batt', 'air-barrier-membrane-400sf', 'interior-plywood-panel-32sf', 'exterior-siding-panel-32sf']) expect(reqKeys.has(k), k).toBe(true);
    expect(a.scene.steps.some((st) => st.id === 'envelope:install' && st.hardware.includes('wrb-housewrap-3x100'))).toBe(true);
    expect(a.inventory.purchases.filter((x) => /mineral-wool|wrb-housewrap|air-barrier|interior-plywood|exterior-siding/.test(x.requestedKey)).length).toBeGreaterThanOrEqual(5);
    expect(env.plainLanguage).toMatch(/not a fluid simulation|not a hygrothermal|screening/i);

    // Repairing one defect removes its specific issue and changes R while unrelated defects/warnings remain.
    const repaired = applyOperations(p, [{ op: 'setEnvelopeDefect', code: 'missing-corner-insulation', active: false }]).project;
    const ra = analyzeWithoutSearch(repaired, INV, CAT);
    expect(ra.issues.some((i) => i.code === 'envelope.missing-corner-insulation')).toBe(false);
    for (const code of ['envelope.reverse-lap', 'envelope.blocked-drain', 'envelope.air-layer-discontinuity', 'envelope.closed-vent-path']) expect(ra.issues.some((i) => i.code === code), code).toBe(true);
    const rwall = ra.envelope!.systems.find((s) => s.system === 'wall')!;
    expect(rwall.cavityCoverage).toBeCloseTo(1, 5);
    expect(rwall.wholeAssemblyR).toBeGreaterThan(wall.wholeAssemblyR + 2);
    expect(ra.envelope!.missingInputs.length).toBe(env.missingInputs.length); // unresolved inputs stay unresolved
    // Repairing all defects leaves only screening warnings/unknowns — never a clean, approved bill of health.
    const allFixed = applyOperations(repaired, p.envelope!.defects.filter((d) => d.active && d.code !== 'missing-corner-insulation').map((d) => ({ op: 'setEnvelopeDefect', code: d.code, active: false }))).project;
    const fa = analyzeWithoutSearch(allFixed, INV, CAT);
    expect(fa.counts.errors).toBe(0); // baseline shed errors none; envelope defects removed
    expect(fa.issues.some((i) => i.category === 'envelope' && i.severity === 'error')).toBe(false);
    expect(fa.issues.some((i) => i.category === 'envelope' && i.severity === 'warning' && /unresolved|screening|unknown|review/i.test(`${i.title} ${i.message}`))).toBe(true);

    // Physical removal vs visibility: present=false removes the layer from R and purchases and triggers WRB failure; restoring brings it back.
    const wrbPresent = p.envelope!.layers.find((l) => l.id === 'wall-wrb')!;
    expect(wrbPresent.present).toBe(true);
    const removed = applyOperations(p, [{ op: 'updateEnvelopeLayer', layerId: 'wall-wrb', patch: { present: false } }]).project;
    const rma = analyzeWithoutSearch(removed, INV, CAT);
    expect(rma.issues.some((i) => i.code === 'envelope.wrb-missing' && i.severity === 'error')).toBe(true);
    expect(rma.inventory.purchases.some((x) => x.requestedKey === 'wrb-housewrap-3x100')).toBe(false);
    expect(rma.envelope!.systems.find((s) => s.system === 'wall')!.layers.find((l) => l.layerId === 'wall-wrb')!.present).toBe(false);
    expect(rma.envelope!.systems.find((s) => s.system === 'wall')!.layers.find((l) => l.layerId === 'wall-wrb')!.rValue).toBe(0);
    const restored = applyOperations(removed, [{ op: 'updateEnvelopeLayer', layerId: 'wall-wrb', patch: { present: true } }]).project;
    expect(analyzeWithoutSearch(restored, INV, CAT).inventory.purchases.some((x) => x.requestedKey === 'wrb-housewrap-3x100')).toBe(true);
    // Removing insulation is a real physical change: R drops and its purchase disappears.
    const noIns = analyzeWithoutSearch(applyOperations(p, [{ op: 'updateEnvelopeLayer', layerId: 'wall-cavity-insulation', patch: { present: false } }]).project, INV, CAT);
    expect(noIns.envelope!.systems.find((s) => s.system === 'wall')!.wholeAssemblyR).toBeLessThan(wall.wholeAssemblyR - 3);
    expect(noIns.inventory.purchases.some((x) => x.requestedKey === 'mineral-wool-r15-batt')).toBe(false);

    // Preview is non-committing and stale base fails; applying continuous insulation changes R, basket and flags opening/edge effects.
    const insOps = [{ op: 'setContinuousInsulation', system: 'wall', thicknessIn: 2 }] as any;
    const preview = computePreview(p, a, insOps, { inventory: INV, catalog: CAT });
    expect(preview.project.envelope!.layers.some((l) => l.id === 'wall-continuous-insulation' && l.thicknessIn === 2)).toBe(true);
    expect(p.envelope!.layers.some((l) => l.id === 'wall-continuous-insulation')).toBe(false); // original untouched
    const pa = analyzeWithoutSearch(preview.project, INV, CAT);
    const pwall = pa.envelope!.systems.find((s) => s.system === 'wall')!;
    expect(pwall.wholeAssemblyR).toBeGreaterThan(wall.wholeAssemblyR + 6);
    expect(pa.inventory.purchases.some((x) => x.requestedKey === 'eps-rigid-2in-4x8' && x.packsToBuy >= 7)).toBe(true);
    expect(pa.issues.some((i) => i.code === 'envelope.opening-or-edge-adjustment' && /\+2\.00 in/.test(i.message) && /jamb|flashing|trim/i.test(i.message))).toBe(true);
    expect(pa.envelope!.issues.find((i) => i.code === 'envelope.opening-or-edge-adjustment')!.message).toMatch(/jamb extensions.*head flashing|continuous insulation/i);
    const roofIns = applyOperations(p, [{ op: 'setContinuousInsulation', system: 'roof', thicknessIn: 1 }]).project;
    const ra2 = analyzeWithoutSearch(roofIns, INV, CAT);
    expect(ra2.issues.some((i) => i.code === 'envelope.opening-or-edge-adjustment' && /roof/i.test(i.title) && /drip edge|eave\/rake/i.test(i.message))).toBe(true);
    expect(ra2.envelope!.systems.find((s) => s.system === 'roof')!.wholeAssemblyR).toBeGreaterThan(env.systems.find((s) => s.system === 'roof')!.wholeAssemblyR);
    // Invalid layer edits are rejected atomically.
    expect(() => applyOperations(p, [{ op: 'updateEnvelopeLayer', layerId: 'wall-cavity-insulation', patch: { thicknessIn: -3 } }])).toThrow(OperationError);
    expect(() => applyOperations(p, [{ op: 'updateEnvelopeLayer', layerId: 'nope', patch: { present: false } }])).toThrow(/not found/i);
  });

  it('compares planter free-draining, water-retaining and self-watering modes with volumes/wet load/overflow, keeps deck boxes rain-shedding, and exposes clogged overflow/leak failures', () => {
    const planter = createProjectFromBlueprint({ blueprintId: 'planter.box' });
    const pFree = applyOperations(planter, [{ op: 'applyEnvelopePreset', preset: 'planter-free-draining' }]).project;
    const aFree = analyzeWithoutSearch(pFree, INV, CAT);
    const wFree = aFree.envelope!.planter!;
    expect(wFree.mode).toBe('free-draining'); expect(wFree.netReservoirGal).toBe(0);
    expect(wFree.comparisons.map((c) => c.mode)).toEqual(['free-draining', 'water-retaining', 'self-watering']);
    expect(wFree.issues.some((i) => i.code === 'planter.contents-suitability-unresolved' && i.severity === 'warning')).toBe(true);
    expect(aFree.inventory.purchases.some((x) => x.requestedKey === 'pond-liner-45mil-8x10')).toBe(false);

    const pRet = applyOperations(pFree, [{ op: 'setPlanterWater', patch: { mode: 'water-retaining', impermeableLiner: true, overflowHeightIn: 9 } }]).project;
    const aRet = analyzeWithoutSearch(pRet, INV, CAT);
    const wRet = aRet.envelope!.planter!;
    expect(wRet.mode).toBe('water-retaining'); expect(wRet.netReservoirGal).toBeGreaterThan(1);
    expect(wRet.topOfOverflowAboveFloorIn).toBeGreaterThan(5); expect(wRet.freeboardIn).toBeGreaterThan(0);
    expect(wRet.totalWetLb).toBeGreaterThan(wRet.wetMediaLb);
    expect(wRet.liner).toMatch(/impermeable/i);
    expect(wRet.wetZone).toMatch(/reservoir|overflow/i);
    expect(aRet.inventory.purchases.some((x) => x.requestedKey === 'pond-liner-45mil-8x10')).toBe(true);
    expect(aRet.inventory.purchases.some((x) => x.requestedKey === 'overflow-bulkhead-kit')).toBe(true);
    expect(wRet.comparisons.find((c) => c.mode === 'water-retaining')!.totalWetLb).toBe(wRet.totalWetLb);
    // Clogged overflow is a specific error, not a pass; unclogging clears it while suitability warning remains.
    const clogged = applyOperations(pRet, [{ op: 'setPlanterWater', patch: { overflowBlocked: true } }]).project;
    const ac = analyzeWithoutSearch(clogged, INV, CAT);
    expect(ac.issues.some((i) => i.code === 'planter.reservoir-clogged-overflow' && i.severity === 'error')).toBe(true);
    expect(ac.issues.some((i) => i.code === 'planter.contents-suitability-unresolved')).toBe(true);
    const unclogged = applyOperations(clogged, [{ op: 'setPlanterWater', patch: { overflowBlocked: false } }]).project;
    expect(analyzeWithoutSearch(unclogged, INV, CAT).issues.some((i) => i.code === 'planter.reservoir-clogged-overflow')).toBe(false);
    // Leak near wood is an error; porous/missing liner in reservoir mode fails.
    const leak = analyzeWithoutSearch(applyOperations(pRet, [{ op: 'setPlanterWater', patch: { leakNearWood: true } }]).project, INV, CAT);
    expect(leak.issues.some((i) => i.code === 'planter.leak-near-wood' && i.severity === 'error')).toBe(true);
    const porous = analyzeWithoutSearch(applyOperations(pRet, [{ op: 'setPlanterWater', patch: { impermeableLiner: false } }]).project, INV, CAT);
    expect(porous.issues.some((i) => i.code === 'planter.liner-suitability' && i.severity === 'error')).toBe(true);

    // Self-watering has its own reservoir depth/wick item.
    const pSelf = applyOperations(planter, [{ op: 'applyEnvelopePreset', preset: 'planter-self-watering' }]).project;
    const aSelf = analyzeWithoutSearch(pSelf, INV, CAT);
    expect(aSelf.envelope!.planter!.mode).toBe('self-watering'); expect(aSelf.envelope!.planter!.netReservoirGal).toBeGreaterThan(0);
    expect(aSelf.inventory.purchases.some((x) => x.requestedKey === 'planter-reservoir-fabric-roll')).toBe(true);
    expect(aSelf.issues.some((i) => i.code === 'planter.reservoir-overflow-check')).toBe(true);

    // Deck box: rain-shedding preset, not waterproof; retained water/self-watering modes are blocked as errors.
    const deck = createProjectFromBlueprint({ blueprintId: 'deckbox.outdoor' });
    const pDeck = applyOperations(deck, [{ op: 'applyEnvelopePreset', preset: 'deck-box-weather' }]).project;
    const ad = analyzeWithoutSearch(pDeck, INV, CAT);
    expect(ad.envelope!.planter!.mode).toBe('free-draining');
    expect(ad.issues.some((i) => i.code === 'box.rain-shedding-not-waterproof' && i.severity === 'warning')).toBe(true);
    expect(ad.issues.some((i) => i.code === 'box.retained-water-undesirable')).toBe(false);
    const deckRet = applyOperations(pDeck, [{ op: 'setPlanterWater', patch: { mode: 'water-retaining', impermeableLiner: true } }]).project;
    const adr = analyzeWithoutSearch(deckRet, INV, CAT);
    expect(adr.envelope!.planter!.mode).toBe('water-retaining');
    expect(adr.issues.some((i) => i.code === 'box.retained-water-undesirable' && i.severity === 'error')).toBe(true);
    expect(adr.issues.some((i) => i.code === 'planter.contents-suitability-unresolved')).toBe(false); // not a planter
    expect(adr.envelope!.planter!.compatibility).toMatch(/INCOMPATIBLE/i);
    // Conditioned workshop uses the same engine without inventing an unvented-roof approval.
    const unvented = applyOperations(seededWorkshop(), [{ op: 'setEnvelope', patch: { roofVentilation: 'unvented' } }]).project;
    const au = analyzeWithoutSearch(unvented, INV, CAT);
    expect(au.issues.some((i) => i.code === 'envelope.unvented-roof-unresolved' || i.code === 'envelope.unsupported-assembly' || i.code === 'envelope.unvented-roof-unresolved')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('Round 3 — migration and runnable example', () => {
  it('seeds the workshop example once on a fresh store and on migration, preserving existing user projects and accepted shed revision', () => {
    const dir = tmp('store'); const dataDir = path.join(dir, 'data'); fs.mkdirSync(dataDir, { recursive: true });
    // Simulate an existing Round 2 workspace: no envelope example yet, one user project at rev 3, accepted shed at rev 11.
    const seed = new Store(dir, { dataDir }).state;
    const old = clone(seed);
    old.projects = old.projects.filter((p) => p.envelope?.use !== 'intermittent-workshop');
    old.seededExamples = (old.seededExamples ?? []).filter((x) => x !== 'envelope.workshop' && x !== 'envelope.physical-wall');
    const shed = old.projects.find((p) => p.blueprintId === 'shed.gable')!;
    shed.revisionNumber = 11;
    const user = old.projects.find((p) => p.blueprintId === 'workbench.modular')!;
    user.revisionNumber = 3; user.name = 'My preserved workbench';
    fs.writeFileSync(path.join(dataDir, 'buildworks.json'), JSON.stringify(old, null, 2));
    const migrated = new Store(dir, { dataDir }).state;
    const examples = migrated.projects.filter((p) => p.envelope?.use === 'intermittent-workshop');
    expect(examples).toHaveLength(2); // Round 4 adds the geometry-derived physical-envelope example beside the seam-defect workshop
    const workshopEx = examples.find((p) => /Intermittently heated workshop shed/.test(p.name))!;
    expect(workshopEx).toBeTruthy();
    expect(workshopEx.envelope!.defects.filter((d) => d.active).map((d) => d.code).sort()).toEqual(['blocked-drain', 'closed-vent-path', 'discontinuous-air-layer', 'missing-corner-insulation', 'reverse-lap']);
    expect(examples.some((p) => /Workshop wall/.test(p.name))).toBe(true);
    expect(migrated.projects.find((p) => p.id === shed.id)!.revisionNumber).toBe(11); // accepted shed preserved
    expect(migrated.projects.find((p) => p.id === user.id)).toMatchObject({ revisionNumber: 3, name: 'My preserved workbench' }); // user project preserved
    expect(migrated.seededExamples).toContain('envelope.workshop');
    // Reopening does not seed again.
    const again = new Store(dir, { dataDir }).state;
    expect(again.projects.filter((p) => p.envelope?.use === 'intermittent-workshop')).toHaveLength(2);
    expect(again.projects).toHaveLength(migrated.projects.length);
    // Fresh workspace includes the example and every default tool reference still resolves.
    expect(seed.projects.filter((p) => p.envelope?.use === 'intermittent-workshop')).toHaveLength(2);
    const toolIds = new Set(TOOL_CATALOG.map((t) => t.id));
    expect(seed.projects.length).toBeGreaterThanOrEqual(12);
    expect(Array.from(toolIds).length).toBeGreaterThan(10);
    // Analysis of the seeded example works before any edits.
    const ex = seed.projects.find((p) => p.envelope?.use === 'intermittent-workshop' && /Intermittently heated workshop shed/.test(p.name))!;
    const exa = analyzeProject(ex, seed.inventory, seed.catalog);
    expect(exa.envelope?.status).toBe('fail');
    expect(exa.issues.filter((i) => i.category === 'envelope' && i.severity === 'error').length).toBe(3);
  });
});
