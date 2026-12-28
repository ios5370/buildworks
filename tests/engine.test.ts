import { describe, expect, it } from 'vitest';
import {
  analyzeProject, analyzeWithoutSearch, applyOperations, auditPlan, buildDefaultCatalog, createLibrarySnapshot, createProjectFromBlueprint,
  defaultInventory, evaluateScene, optimizeInventory, parseLength, formatFtIn, slopeLength, validateModels, defaultSheetOps,
  type Analysis, type InventoryItem, type PartReq, type Project, type Scene, type PanelCoverageModel,
} from '../src/engine/index';
import { instantiateLibraryItem } from '../src/engine/library';
import { OperationError } from '../src/engine/operations';

const catalog = buildDefaultCatalog();
const inv = () => defaultInventory();

function fakeScene(parts: PartReq[]): Scene {
  return { solids: [], motions: [], parts, items: [], steps: [], models: [], nodeSummaries: [], generatorChecks: [], existingSolids: [], bounds: null, errors: [] } as unknown as Scene;
}
function linPart(id: string, length: number, qty = 1): PartReq {
  return { id, localId: id, componentId: 'c', componentName: 'Fixture', rootNodeId: 'c', description: `part ${id} ${length} in`, qty, stock: { kind: 'linear', material: 'lumber', nominal: '2x4', thickness: 1.5, width: 3.5, length }, purchaseKey: 'lumber-2x4-96', cutOps: ['crosscut'] };
}
function invBoard(id: string, length: number, qty: number): InventoryItem {
  return { id, kind: 'linear', itemKey: `lumber-2x4-${length}`, name: `2x4 x ${length / 12} ft`, material: 'lumber', nominal: '2x4', thickness: 1.5, width: 3.5, length, qty, unitCost: 5 };
}

describe('units and dimension parsing', () => {
  it('parses feet/inches/fractions and metric, formats architectural values', () => {
    expect(parseLength(`5' 6 1/2"`).inches).toBeCloseTo(66.5, 9);
    expect(parseLength('33 1/2').inches).toBeCloseTo(33.5, 9);
    expect(parseLength('900mm').inches).toBeCloseTo(35.4330709, 5);
    expect(parseLength('120 cm').inches).toBeCloseTo(47.2440945, 5);
    expect(parseLength(`3 ft`).inches).toBe(36);
    expect(formatFtIn(92.625)).toBe(`7 ft 8 5/8 in`);
    expect(formatFtIn(96)).toBe('8 ft');
  });
  it('eight-foot horizontal run at 3:12 gives about 98.95 in of slope before overhangs', () => {
    expect(slopeLength(96, 0.25)).toBeCloseTo(98.9546, 3);
  });
});

describe('fixture 1 — linear stock allocation with kerf and no trim allowance', () => {
  const project = createProjectFromBlueprint({ blueprintId: 'custom.blank' });
  project.preferences.trimAllowanceIn = 0; project.preferences.kerfIn = 0.125;
  const parts = [linPart('rail-a', 96), linPart('rail-b', 96), linPart('cross-1', 33, 6)];
  const inventory = [invBoard('b96a', 96, 2), invBoard('b120a', 120, 2)];

  it('allocates two 96 rails and six 33 crosspieces from two 96 and two 120 boards; each long board leaves 20 5/8 in', () => {
    const plan = optimizeInventory(fakeScene(parts), project, inventory, catalog);
    expect(plan.unmakeable).toHaveLength(0);
    expect(plan.purchases).toHaveLength(0);
    const bins96 = plan.linearBins.filter((b) => b.length === 96);
    const bins120 = plan.linearBins.filter((b) => b.length === 120);
    expect(bins96).toHaveLength(2);
    expect(bins120).toHaveLength(2);
    expect(bins96.every((b) => b.cuts.length === 1 && b.cuts[0].length === 96)).toBe(true);
    expect(bins96.every((b) => b.yieldPct === 100)).toBe(true); // no extra cut on exact-length rails
    for (const b of bins120) {
      expect(b.cuts.map((c) => c.length)).toEqual([33, 33, 33]);
      expect(b.leftoverLength).toBeCloseTo(20.625, 9);
    }
    expect(auditPlan(plan).ok).toBe(true);
    // every required cut unit appears exactly once across regions
    const placed = [...plan.linearBins.flatMap((b) => b.cuts.map((c) => c.itemId))].sort();
    expect(placed).toHaveLength(8);
    expect(new Set(placed).size).toBe(8);
  });

  it('two 48 in pieces cannot be sawn from one exact 96 in board with positive kerf', () => {
    const plan = optimizeInventory(fakeScene([linPart('a48', 48), linPart('b48', 48)]), project, [invBoard('b96', 96, 1)], catalog);
    expect(plan.linearBins.filter((b) => b.source === 'inventory')).toHaveLength(1);
    expect(plan.linearBins.find((b) => b.source === 'inventory')!.cuts).toHaveLength(1);
    expect(plan.purchases).toHaveLength(1); // second 48 needs another board
    expect(plan.purchases[0].packsToBuy).toBe(1);
    expect(auditPlan(plan).ok).toBe(true);
    // with zero kerf two 48s do fit exactly
    const zero = structuredClone(project); zero.preferences.kerfIn = 0;
    const plan0 = optimizeInventory(fakeScene([linPart('a48', 48), linPart('b48', 48)]), zero, [invBoard('b96', 96, 1)], catalog);
    expect(plan0.purchases).toHaveLength(0);
    expect(plan0.linearBins[0].leftoverLength).toBe(0);
  });
});

describe('fixture 2 — panel coverage, actual undersizing and stack height', () => {
  it('flags a 96 in coverage assumption for 92-5/8 stud + three 1-1/2 plates (97-1/8 total)', () => {
    expect(92.625 + 3 * 1.5).toBeCloseTo(97.125, 9);
    const model: PanelCoverageModel = {
      kind: 'panel-coverage', id: 'cov', name: 'stud stack', layer: 'wall', requiredWidthIn: 97.125, requiredHeightIn: 96,
      panelWidthIn: 47.875, panelLengthIn: 95.875, panelCount: 2, fillerWidthIn: 0, seamGapIn: 0.125, cornerOverlapIn: 0.875,
      orientation: 'vertical', backedEdges: true, componentId: 'c', componentName: 'Fixture', rootNodeId: 'c', fullId: 'c:cov',
    } as PanelCoverageModel;
    const project = createProjectFromBlueprint({ blueprintId: 'custom.blank' });
    const issues = validateModels([model as never], project, { get: () => undefined });
    const issue = issues.find((i) => i.code === 'geometry.panel-coverage-shortfall');
    expect(issue?.severity).toBe('error');
    expect(issue?.message).toMatch(/Width shortfall 1\.250 in/);
    expect(issue?.message).toMatch(/Height shortfall 0\.125 in/); // within 0.25 top gap tolerance
  });

  it('classifies crosscuts vs rips correctly and detects OSB actual-size shortage', () => {
    expect(defaultSheetOps(48, 24, 'plywood', 0.75)).toEqual(['crosscut']);
    expect(defaultSheetOps(24, 48, 'plywood', 0.75)).toEqual(['crosscut']);
    expect(defaultSheetOps(30, 96, 'plywood', 0.75)).toEqual(['crosscut', 'rip']);
    expect(defaultSheetOps(48, 96, 'plywood', 0.75)).toEqual(['none']);
    expect(defaultSheetOps(47.875, 95.875, 'osb', 0.4375)).toEqual(['none']);
    // A 48 in wide part does not fit a 47.875 actual OSB sheet without trimming (rip class), and packer would call it unmakeable if forced.
    expect(defaultSheetOps(48, 60, 'osb', 0.4375)).toEqual(['crosscut', 'rip']);
    // Panel coverage: 2 full-width OSB panels with 1/8 seams cover 95.875 in; 1 filler needs a rip.
    const custom = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    custom.shed.noRips = false; custom.shed.sheetCutPolicy = 'allow';
    const node = custom.design.nodes[0]; node.params = { ...node.params, width: 120, depth: 96, wallHeight: 96, floorSystem: 'slab', rafterNominal: '2x4', joistNominal: '2x6' };
    custom.tools.owned = ['tape-measure', 'circular-saw', 'drill-driver', 'square', 'table-saw', 'jigsaw', 'clamps'];
    const a = analyzeWithoutSearch(custom, inv(), catalog);
    expect(a.cutExceptions.ripSheet).toBeGreaterThan(0);
    expect(a.cutExceptions.partsRequiringRip.some((p) => p.includes('front wall sheathing'))).toBe(true);
  });
});

describe('acceptance family — planter, deck box, modular workbench', () => {
  it('planter and deck box build cleanly with load/clearance calculations', () => {
    for (const bp of ['planter.box', 'deckbox.outdoor']) {
      const p = createProjectFromBlueprint({ blueprintId: bp });
      const a = analyzeProject(p, inv(), catalog);
      expect(a.counts.errors, bp).toBe(0);
      expect(a.scene.steps.length).toBeGreaterThan(2);
      expect(a.inventory.totals.partsCount).toBeGreaterThan(10);
      expect(a.issues.some((i) => i.severity === 'pass' && i.category === 'structural')).toBe(true);
    }
    const box = analyzeProject(createProjectFromBlueprint({ blueprintId: 'deckbox.outdoor' }), inv(), catalog);
    expect(box.scene.motions.some((m) => m.kind === 'lid')).toBe(true);
    const lidCheck = box.issues.find((i) => i.title.includes('Lid seat deflection'));
    expect(lidCheck?.severity).toBe('pass');
    const planter = analyzeProject(createProjectFromBlueprint({ blueprintId: 'planter.box' }), inv(), catalog);
    expect(planter.issues.some((i) => i.code === 'planter.fill' && /cu ft of growing medium/.test(i.message))).toBe(true);
  });

  it('modular workbench has drawers, door swing, open bay, cut parts and passing checks', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const a = analyzeProject(p, inv(), catalog);
    expect(a.counts.errors).toBe(0);
    expect(a.scene.motions.filter((m) => m.kind === 'drawer').length).toBe(3);
    expect(a.scene.motions.filter((m) => m.kind === 'door').length).toBe(1);
    expect(a.scene.motions.some((m) => m.kind === 'access')).toBe(true);
    expect(a.scene.parts.some((p) => p.description.includes('worktop layer') && p.qty === 2)).toBe(true);
    expect(a.scene.parts.some((p) => p.description.includes('drawer front'))).toBe(true);
    expect(a.scene.parts.some((p) => p.description.includes('adjustable shelf'))).toBe(true);
    expect(a.issues.some((i) => i.title.includes('Work surface deflection') && i.severity === 'pass')).toBe(true);
    expect(a.issues.some((i) => i.title.includes('Ergonomics — Worktop height') && i.severity === 'pass')).toBe(true);
    expect(a.issues.some((i) => i.title.includes('Drawer slide load') && i.severity === 'pass')).toBe(true);
    expect(auditPlan(a.inventory).ok).toBe(true);
    expect(a.inventory.sheetBins.length + a.inventory.linearBins.length).toBeGreaterThan(10);
  });

  it('removable bins and casters get separate clearance envelopes and capacity checks', () => {
    let p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    let r = applyOperations(p, [{ op: 'setNodeParam', nodeId: p.design.nodes[0].id, key: 'bayLayout', value: 'DBO' }, { op: 'setNodeParam', nodeId: p.design.nodes[0].id, key: 'casterType', value: '3in' }, { op: 'setNodeParam', nodeId: p.design.nodes[0].id, key: 'binsPerBay', value: 3 }]);
    let a = analyzeWithoutSearch(r.project, inv(), catalog);
    expect(a.scene.motions.filter((m) => m.kind === 'container').length).toBe(3);
    expect(a.scene.motions.filter((m) => m.kind === 'caster').length).toBe(4);
    expect(a.issues.some((i) => i.code === 'clearance.caster-blocked' || i.code === 'clearance.motion-boundary')).toBe(true); // casters flush with back wall leave no swivel clearance
    // Move away from wall and load top to 500 lb: 3 in casters overload; heavy substitute fixes it via re-evaluation
    r = applyOperations(r.project, [{ op: 'setNodePlacement', nodeId: p.design.nodes[0].id, patch: { z: 102, x: 84 } }, { op: 'setLoads', patch: { topLoadLb: 500 } }]);
    a = analyzeWithoutSearch(r.project, inv(), catalog);
    expect(a.scene.motions.filter((m) => m.kind === 'container')).toHaveLength(3);
    const overload = a.issues.find((i) => i.code === 'structural.caster-overload');
    expect(overload?.severity).toBe('error');
    r = applyOperations(r.project, [{ op: 'substituteCatalogItem', requestedKey: 'caster-3in-swivel-lock', substituteKey: 'caster-5in-heavy' }]);
    a = analyzeWithoutSearch(r.project, inv(), catalog);
    expect(a.issues.some((i) => i.code === 'structural.caster-overload')).toBe(false);
    expect(a.issues.some((i) => i.code === 'structural.caster-capacity' && i.severity === 'pass')).toBe(true);
    expect(a.inventory.purchases.some((p) => p.substitution?.catalogKey === 'caster-5in-heavy' || p.catalogKey === 'caster-5in-heavy')).toBe(true);
  });

  it('object-driven checks: existing object blocks drawer/access; required clearance zone flags intrusion', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const obj = { name: 'Tool cart', category: 'Other', width: 8, depth: 8, height: 24, x: 59, z: 82, y: 0, rotY: 0, clearance: { front: 0, back: 0, left: 0, right: 0, top: 0 } };
    const r = applyOperations(p, [{ op: 'addExistingObject', object: obj }]);
    const a = analyzeWithoutSearch(r.project, inv(), catalog);
    expect(a.issues.some((i) => i.code === 'clearance.drawer-blocked' && /Tool cart/.test(i.message))).toBe(true);
    expect(a.issues.some((i) => i.code === 'clearance.access-blocked')).toBe(true);
    // Required clearance zone on existing object blocks a shelving unit
    const p2 = createProjectFromBlueprint({ blueprintId: 'custom.blank' });
    p2.space = { width: 144, depth: 140, height: 108 };
    const r2 = applyOperations(p2, [{ op: 'addComponent', type: 'shelving.unit', placement: { x: 72, z: 60 } }, { op: 'addExistingObject', object: { name: 'Wall oven', category: 'Appliance', width: 12, depth: 4, height: 60, x: 72, z: 83, y: 0, rotY: 0, clearance: { front: 20, back: 0, left: 0, right: 0, top: 0 } } }]);
    const a2 = analyzeWithoutSearch(r2.project, inv(), catalog);
    expect(a2.issues.some((i) => i.code === 'clearance.object-zone' && /Wall oven/.test(i.title) && /front/.test(i.message))).toBe(true);
  });

  it('ergonomics, shelf loads, tip-over, wall-mount and table span rules catch bad inputs', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    let r = applyOperations(p, [{ op: 'setErgonomics', patch: { userHeightIn: 76, primaryTask: 'precision' } }]);
    let a = analyzeWithoutSearch(r.project, inv(), catalog);
    expect(a.issues.some((i) => i.code === 'ergonomic.height-mismatch' && i.severity === 'warning')).toBe(true);
    // seated task without an open bay
    r = applyOperations(p, [{ op: 'setErgonomics', patch: { primaryTask: 'seated' } }, { op: 'setNodeParam', nodeId: p.design.nodes[0].id, key: 'bayLayout', value: 'DDC' }, { op: 'setNodeParam', nodeId: p.design.nodes[0].id, key: 'height', value: 30 }]);
    a = analyzeWithoutSearch(r.project, inv(), catalog);
    expect(a.issues.some((i) => i.code === 'ergonomic.knee-clearance-missing')).toBe(true);
    // long table fails the 3/4 in top deflection check
    const tp = createProjectFromBlueprint({ blueprintId: 'table.simple' });
    const tr = applyOperations(tp, [{ op: 'setNodeParam', nodeId: tp.design.nodes[0].id, key: 'width', value: 72 }]);
    const ta = analyzeWithoutSearch(tr.project, inv(), catalog);
    expect(ta.issues.some((i) => i.code === 'structural.work-surface-deflection' && i.severity === 'error')).toBe(true);
    // tall shelving without wall anchor fails tip-over
    const sp = createProjectFromBlueprint({ blueprintId: 'shelving.unit' });
    const sr = applyOperations(sp, [{ op: 'setNodeParam', nodeId: sp.design.nodes[0].id, key: 'wallAnchor', value: false }]);
    const sa = analyzeWithoutSearch(sr.project, inv(), catalog);
    expect(sa.issues.some((i) => i.code === 'safety.tip-over' && i.severity === 'error')).toBe(true);
    // wall cabinet without anchor fails wall-mount; unanchored toolwall fails
    const cp = createProjectFromBlueprint({ blueprintId: 'cabinet.wall' });
    const cr = applyOperations(cp, [{ op: 'setNodeParam', nodeId: cp.design.nodes[0].id, key: 'wallAnchor', value: false }]);
    const ca = analyzeWithoutSearch(cr.project, inv(), catalog);
    expect(ca.issues.some((i) => i.code === 'safety.wall-anchor-required')).toBe(true);
    // shallow shelf overloaded beyond L/200
    const sp2 = createProjectFromBlueprint({ blueprintId: 'shelving.unit' });
    const sr3 = applyOperations(sp2, [{ op: 'setLoads', patch: { shelfLoadLb: 1200 } }, { op: 'setNodeParam', nodeId: sp2.design.nodes[0].id, key: 'shelfCount', value: 2 }]);
    const s3 = analyzeWithoutSearch(sr3.project, inv(), catalog);
    expect(s3.issues.some((i) => i.code === 'structural.shelf-deflection' && i.severity === 'error')).toBe(true);
  });
});

describe('reusable assemblies — workbench, shelving and shed composition', () => {
  it('saves a workbench as a self-contained assembly and inserts it into a garage, a residential room and inside a shed', () => {
    const wb = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const wbA = analyzeProject(wb, inv(), catalog);
    const lib = createLibrarySnapshot(wb, wbA, { name: 'Workbench 72 in assembly', description: 'acceptance snapshot', nodeIds: [wb.design.nodes[0].id] });
    expect(lib.dims.width).toBeCloseTo(72, 1);
    expect(lib.dims.depth).toBeCloseTo(24, 1);
    expect(lib.dims.height).toBeCloseTo(36.5, 1);
    expect(lib.nodes).toHaveLength(1);
    expect(lib.weightLb).toBeGreaterThan(50);

    const garage = createProjectFromBlueprint({ blueprintId: 'garage.blank' });
    const g = applyOperations(garage, [{ op: 'insertAssemblyById', libraryItemId: lib.id, x: 72, z: 148, rotY: 0 }], { library: [lib], catalog, inventory: inv() });
    expect(g.project.design.nodes[0].kind).toBe('assembly');
    expect(g.project.design.nodes[0].assembly!.nodes).toHaveLength(1);
    const ga = analyzeProject(g.project, inv(), catalog);
    expect(ga.counts.errors).toBe(0);
    expect(ga.scene.parts.length).toBeGreaterThan(wbA.scene.parts.length - 1);
    expect(ga.inventory.purchases.length).toBeGreaterThan(0);
    expect(ga.inventory.unmakeable).toHaveLength(0);

    const room = createProjectFromBlueprint({ blueprintId: 'residential.room' });
    const rr = applyOperations(room, [{ op: 'insertAssemblyById', libraryItemId: lib.id, x: 60, z: 98, rotY: 0 }], { library: [lib], catalog, inventory: inv() });
    const ra = analyzeProject(rr.project, inv(), catalog);
    expect(ra.counts.errors).toBe(0);

    // Workbench placed inside an 8x8 shed on its deck (floor top 9.75 in), against the inside back wall.
    const shed = createProjectFromBlueprint({ blueprintId: 'shed.gable' });
    // The workbench uses sheet rips for its case parts, so this reuse scenario explicitly allows counted rips for the combined build.
    const sr = applyOperations(shed, [{ op: 'setShedConstraints', patch: { noRips: false, sheetCutPolicy: 'allow' } }, { op: 'insertAssemblyById', libraryItemId: lib.id, x: 120, y: 9.75, z: 224.0, rotY: 0 }], { library: [lib], catalog, inventory: inv() });
    const sa = analyzeWithoutSearch(sr.project, inv(), catalog);
    const errs = sa.issues.filter((i) => i.severity === 'error');
    expect(errs, JSON.stringify(errs.map((e) => e.title + ': ' + e.message.slice(0, 140)))).toHaveLength(0);
    expect(sa.scene.parts.some((p) => p.componentName.includes('Workbench 72 in assembly') && p.description.includes('drawer front'))).toBe(true);
    expect(sa.scene.motions.some((m) => m.componentName.includes('Workbench 72 in assembly') && m.kind === 'drawer')).toBe(true);
  });

  it('rejects duplicate/missing node ids, bad operations and malformed assemblies with specific errors', () => {
    const wb = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    expect(() => applyOperations(wb, [{ op: 'setNodeParam', nodeId: wb.design.nodes[0].id, key: 'width', value: -5 }])).toThrow(OperationError);
    expect(() => applyOperations(wb, [{ op: 'setNodeParam', nodeId: 'missing', key: 'width', value: 50 }])).toThrowError(/not found/);
    expect(() => applyOperations(wb, [{ op: 'rename', name: 'ok' }, { op: 'setNodeParam', nodeId: wb.design.nodes[0].id, key: 'bogus', value: 1 }])).toThrowError(/Unknown parameter/);
    expect(wb.name).not.toBe('ok'); // atomic — original untouched
    const bad = structuredClone(wb);
    bad.design.nodes.push(structuredClone(bad.design.nodes[0]));
    const scene = evaluateScene(bad);
    expect(scene.errors.some((e) => /Duplicate design node id/.test(e.message))).toBe(true);
    const badAsm = createProjectFromBlueprint({ blueprintId: 'garage.blank' });
    badAsm.design.nodes.push({ id: 'n_bad', kind: 'assembly', type: 'lib_missing', name: 'Broken assembly', placement: { x: 100, y: 0, z: 100, rotY: 0 }, params: {} });
    const a = analyzeWithoutSearch(badAsm, inv(), catalog);
    expect(a.issues.some((i) => i.code === 'model.generator-error' && /no embedded snapshot/.test(i.message))).toBe(true);
  });
});

describe('robustness — stale/invalid inventory, duplicates and missing catalog rows', () => {
  it('rejects negative inventory, invalid sheet dimensions and missing catalog items', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const badInv = inv();
    (badInv[0] as any).qty = -3;
    (badInv[1] as any).actualWidth = 0;
    const a = analyzeWithoutSearch(p, badInv, catalog);
    expect(a.issues.some((i) => i.code === 'inventory.invalid-quantity')).toBe(true);
    expect(a.issues.some((i) => i.code === 'inventory.invalid-dimensions')).toBe(true);
    const noSlide = catalog.filter((c) => c.itemKey !== 'drawer-slide-20');
    const a2 = analyzeWithoutSearch(p, inv(), noSlide);
    expect(a2.issues.some((i) => i.code === 'inventory.unmakeable' && /Catalog item "drawer-slide-20" is missing/.test(i.message))).toBe(true);
  });

  it('changed product thickness triggers real reallocation and purchase (3/4 plywood unavailable)', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const before = analyzeWithoutSearch(p, inv(), catalog);
    const thinnerInv = inv().filter((i) => !(i.kind === 'sheet' && i.material === 'plywood' && i.thickness === 0.75));
    const after = analyzeWithoutSearch(p, thinnerInv, catalog);
    const beforeLine = before.inventory.purchases.find((x) => x.catalogKey === 'sheet-plywood-3-4');
    const afterLine = after.inventory.purchases.find((x) => x.catalogKey === 'sheet-plywood-3-4');
    expect(afterLine).toBeTruthy();
    expect((afterLine?.packsToBuy ?? 0)).toBeGreaterThan(beforeLine?.packsToBuy ?? 0);
    expect(after.inventory.totals.purchaseSubtotal).toBeGreaterThan(before.inventory.totals.purchaseSubtotal);
    expect(after.inventory.sheetBins.filter((b) => b.source === 'purchase' && b.material === 'plywood').length).toBeGreaterThan(before.inventory.sheetBins.filter((b) => b.source === 'purchase' && b.material === 'plywood').length);
    expect(auditPlan(after.inventory).ok).toBe(true);
  });

  it('budget exceedance and missing prices are flagged separately', () => {
    const p = createProjectFromBlueprint({ blueprintId: 'workbench.modular' });
    const r = applyOperations(p, [{ op: 'setPreferences', patch: { budget: 10 } }, { op: 'substituteCatalogItem', requestedKey: 'drawer-slide-20', substituteKey: 'lumber-2x4-96-lowes-verified' }]);
    const invalid = analyzeWithoutSearch(r.project, inv(), catalog);
    expect(invalid.inventory.unmakeable.length).toBeGreaterThan(0); // lumber is not a drawer slide
    const budgetProject = applyOperations(p,[{op:'setPreferences',patch:{budget:10}}]).project;
    const a = analyzeWithoutSearch(budgetProject, inv(), catalog.map(c=>c.itemKey==='drawer-slide-20'?{...c,price:null}:c));
    expect(a.issues.some((i) => i.code === 'inventory.budget-exceeded')).toBe(true);
    expect(a.issues.some((i) => i.code === 'shopping.missing-price')).toBe(true);
    expect(a.issues.some(i=>i.code==='inventory.budget-incomplete')).toBe(true);
    // missing price makes shopping incomplete status warn/fail, not pass
    expect(a.statuses.find((s) => s.id === 'shopping')!.state).not.toBe('pass');
  });
});
